import { BadRequestException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role, User } from '@prisma/client';
import { AuditService } from '../common/audit.service';
import { JwtPayload } from '../common/auth.types';
import { normalizePhone } from '../common/phone.util';
import { DUMMY_HASH, hashSecret, verifySecret } from '../common/secret.util';
import { PrismaService } from '../prisma/prisma.service';

const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
const BAD_LOGIN = 'رقم الهاتف أو الرمز غير صحيح';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
  ) {}

  private sign(user: Pick<User, 'id' | 'role' | 'tokenVersion'>) {
    const payload: JwtPayload = { sub: user.id, role: user.role, tv: user.tokenVersion };
    // جلسة الأدمن قصيرة، والمندوب والشركة أطول لراحة الاستعمال على الجوال
    return this.jwt.signAsync(payload, { expiresIn: user.role === Role.ADMIN ? '8h' : '30d' });
  }

  private publicUser(u: User) {
    return { id: u.id, role: u.role, name: u.name, phone: u.phone, photoUrl: u.photoUrl, mustChangeSecret: u.mustChangeSecret };
  }

  async login(rawPhone: string, secret: string) {
    const phone = normalizePhone(rawPhone);
    const user = phone ? await this.prisma.user.findUnique({ where: { phone } }) : null;

    if (!user) {
      await verifySecret(secret, DUMMY_HASH); // نفس زمن الرد
      throw new UnauthorizedException(BAD_LOGIN);
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const mins = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
      throw new UnauthorizedException(`محاولات كثيرة خاطئة. حاول بعد ${mins} دقيقة`);
    }

    const ok = await verifySecret(secret, user.secretHash);
    if (!ok) {
      const attempts = user.failedAttempts + 1;
      const lock = attempts >= MAX_ATTEMPTS;
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedAttempts: lock ? 0 : attempts,
          lockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60000) : null,
        },
      });
      if (user.role === Role.ADMIN) await this.audit.log(user.id, 'ADMIN_LOGIN_FAILED', { type: 'User', id: user.id });
      throw new UnauthorizedException(BAD_LOGIN);
    }

    if (user.status !== 'ACTIVE') throw new ForbiddenException('الحساب موقوف مؤقتاً، تواصل مع الإدارة');

    const fresh = await this.prisma.user.update({
      where: { id: user.id },
      data: { failedAttempts: 0, lockedUntil: null },
    });
    if (user.role === Role.ADMIN) await this.audit.log(user.id, 'ADMIN_LOGIN', { type: 'User', id: user.id });
    return { token: await this.sign(fresh), user: this.publicUser(fresh) };
  }

  async me(userId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId } });
    return this.publicUser(u);
  }

  async changeSecret(userId: string, current: string, next: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!(await verifySecret(current, user.secretHash))) throw new BadRequestException('الرمز الحالي غير صحيح');
    if (user.role === Role.ADMIN && next.length < 12) {
      throw new BadRequestException('كلمة سر الأدمن يجب ألا تقل عن 12 حرفاً');
    }
    if (next === current) throw new BadRequestException('اختر رمزاً مختلفاً عن الحالي');
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { secretHash: await hashSecret(next), mustChangeSecret: false, tokenVersion: { increment: 1 } },
    });
    await this.audit.log(userId, 'SECRET_CHANGED', { type: 'User', id: userId });
    return { token: await this.sign(updated), user: this.publicUser(updated) };
  }

  /** تغيير رقم الدخول للأدمن (يتطلب كلمة السر الحالية) */
  async changePhone(userId: string, current: string, rawPhone: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (user.role !== Role.ADMIN) throw new ForbiddenException('هذا الخيار للأدمن فقط');
    if (!(await verifySecret(current, user.secretHash))) throw new BadRequestException('كلمة السر الحالية غير صحيحة');
    const phone = normalizePhone(rawPhone);
    if (!phone) throw new BadRequestException('رقم الهاتف غير صحيح');
    if (phone === user.phone) throw new BadRequestException('هذا هو رقمك الحالي');
    const taken = await this.prisma.user.findUnique({ where: { phone } });
    if (taken) throw new BadRequestException('هذا الرقم مستخدم لحساب آخر');
    const updated = await this.prisma.user.update({ where: { id: userId }, data: { phone, tokenVersion: { increment: 1 } } });
    await this.audit.log(userId, 'ADMIN_PHONE_CHANGED', { type: 'User', id: userId });
    return { token: await this.sign(updated), user: this.publicUser(updated) };
  }
}
