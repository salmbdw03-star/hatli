import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { ConfigService } from '@nestjs/config';
import { AuditService } from '../common/audit.service';
import { normalizePhone, toLocalPhone } from '../common/phone.util';
import { generateCode, hashSecret } from '../common/secret.util';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCompanyDto, CreateDriverDto, UpdateUserDto } from './admin.dto';

@Injectable()
export class AccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  // ---------- رسالة واتساب الجاهزة بالرمز ----------
  private whatsappLink(role: Role, name: string, phone: string, code: string) {
    const project = this.config.get('PROJECT_NAME') ?? 'هاتلي';
    const url = this.config.get('APP_URL') ?? '';
    const intro = role === 'DRIVER'
      ? `أهلاً ${name}، يسعدنا انضمامك لفريق مناديب ${project}.`
      : `أهلاً بكم في ${project}، تم تفعيل حساب ${name} بنجاح.`;
    const text = [
      intro,
      '',
      `رابط الدخول: ${url}`,
      `رقم الهاتف: ${toLocalPhone(phone)}`,
      `رمز الدخول: ${code}`,
      '',
      'نرجو تغيير الرمز بعد أول دخول، وعدم مشاركته مع أي شخص.',
    ].join('\n');
    return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  }

  private requirePhone(raw: string): string {
    const phone = normalizePhone(raw);
    if (!phone) throw new BadRequestException('رقم الهاتف غير صحيح');
    return phone;
  }

  private async assertPhoneFree(phone: string, exceptId?: string) {
    const found = await this.prisma.user.findUnique({ where: { phone } });
    if (found && found.id !== exceptId) throw new ConflictException('رقم الهاتف مسجل مسبقاً');
  }

  // ---------- إنشاء ----------
  async createDriver(adminId: string, dto: CreateDriverDto) {
    const phone = this.requirePhone(dto.phone);
    await this.assertPhoneFree(phone);
    const code = generateCode();
    const user = await this.prisma.user.create({
      data: {
        role: 'DRIVER', phone, name: dto.name.trim(), photoUrl: dto.photoUrl,
        secretHash: await hashSecret(code),
        driver: { create: { vehicleType: dto.vehicleType.trim(), plateNumber: dto.plateNumber.trim() } },
        wallet: { create: {} },
      },
    });
    await this.audit.log(adminId, 'DRIVER_CREATED', { type: 'User', id: user.id });
    return { id: user.id, code, whatsappUrl: this.whatsappLink('DRIVER', user.name, phone, code) };
  }

  async createCompany(adminId: string, dto: CreateCompanyDto) {
    const phone = this.requirePhone(dto.phone);
    await this.assertPhoneFree(phone);
    const code = generateCode();
    const user = await this.prisma.user.create({
      data: {
        role: 'COMPANY', phone, name: dto.name.trim(), photoUrl: dto.photoUrl,
        secretHash: await hashSecret(code),
        company: { create: { locationText: dto.locationText.trim(), lat: dto.lat, lng: dto.lng } },
        wallet: { create: {} },
      },
    });
    await this.audit.log(adminId, 'COMPANY_CREATED', { type: 'User', id: user.id });
    return { id: user.id, code, whatsappUrl: this.whatsappLink('COMPANY', user.name, phone, code) };
  }

  // ---------- قوائم وتفاصيل ----------
  async list(role: 'DRIVER' | 'COMPANY', q?: string, status?: string) {
    const where: Prisma.UserWhereInput = { role };
    if (status === 'ACTIVE' || status === 'SUSPENDED') where.status = status;
    if (q?.trim()) {
      const term = q.trim();
      const digits = normalizePhone(term);
      where.OR = [
        { name: { contains: term, mode: 'insensitive' } },
        { phone: { contains: digits ?? (term.replace(/\D/g, '') || '__none__') } },
      ];
    }
    const users = await this.prisma.user.findMany({
      where, orderBy: { createdAt: 'desc' }, take: 200,
      include: { wallet: true, driver: true, company: true },
    });
    const ratings = role === 'DRIVER'
      ? await this.prisma.rating.groupBy({ by: ['driverId'], _avg: { stars: true }, _count: true })
      : [];
    return users.map((u) => {
      const r = ratings.find((x) => x.driverId === u.id);
      return {
        id: u.id, name: u.name, phone: u.phone, photoUrl: u.photoUrl, status: u.status, createdAt: u.createdAt,
        balance: u.wallet?.balance.toString() ?? '0',
        driver: u.driver && { vehicleType: u.driver.vehicleType, plateNumber: u.driver.plateNumber, isAvailable: u.driver.isAvailable },
        company: u.company && { locationText: u.company.locationText },
        rating: r ? { avg: r._avg.stars, count: r._count } : null,
      };
    });
  }

  async detail(id: string, role: 'DRIVER' | 'COMPANY') {
    const u = await this.prisma.user.findFirst({
      where: { id, role }, include: { wallet: true, driver: true, company: true },
    });
    if (!u) throw new NotFoundException('الحساب غير موجود');
    const agg = role === 'DRIVER'
      ? await this.prisma.rating.aggregate({ where: { driverId: id }, _avg: { stars: true }, _count: true })
      : null;
    const recentRatings = role === 'DRIVER'
      ? await this.prisma.rating.findMany({ where: { driverId: id }, orderBy: { createdAt: 'desc' }, take: 20 })
      : [];
    return {
      id: u.id, role: u.role, name: u.name, phone: u.phone, photoUrl: u.photoUrl, status: u.status, createdAt: u.createdAt,
      wallet: u.wallet && { balance: u.wallet.balance.toString(), reserved: u.wallet.reserved.toString(), debt: u.wallet.debt.toString() },
      driver: u.driver, company: u.company,
      rating: agg ? { avg: agg._avg.stars, count: agg._count } : null,
      recentRatings,
    };
  }

  // ---------- تعديل وإيقاف وإعادة الرمز ----------
  async update(adminId: string, id: string, dto: UpdateUserDto) {
    const u = await this.prisma.user.findUnique({ where: { id } });
    if (!u || u.role === 'ADMIN') throw new NotFoundException('الحساب غير موجود');
    let phone: string | undefined;
    if (dto.phone) {
      phone = this.requirePhone(dto.phone);
      await this.assertPhoneFree(phone, id);
    }
    await this.prisma.user.update({
      where: { id },
      data: {
        name: dto.name?.trim(), phone, photoUrl: dto.photoUrl,
        ...(u.role === 'DRIVER' && (dto.vehicleType || dto.plateNumber)
          ? { driver: { update: { vehicleType: dto.vehicleType?.trim(), plateNumber: dto.plateNumber?.trim() } } } : {}),
        ...(u.role === 'COMPANY' && (dto.locationText || dto.lat !== undefined || dto.lng !== undefined)
          ? { company: { update: { locationText: dto.locationText?.trim(), lat: dto.lat, lng: dto.lng } } } : {}),
      },
    });
    await this.audit.log(adminId, 'USER_UPDATED', { type: 'User', id });
    return { ok: true };
  }

  async setStatus(adminId: string, id: string, status: 'ACTIVE' | 'SUSPENDED') {
    const u = await this.prisma.user.findUnique({ where: { id } });
    if (!u || u.role === 'ADMIN') throw new NotFoundException('الحساب غير موجود');
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        // رفع النسخة يقفل أي جلسة مفتوحة فوراً
        data: { status, ...(status === 'SUSPENDED' ? { tokenVersion: { increment: 1 } } : {}) },
      });
      if (status === 'SUSPENDED' && u.role === 'DRIVER') {
        await tx.driverProfile.update({ where: { userId: id }, data: { isAvailable: false } });
      }
      await this.audit.log(adminId, status === 'SUSPENDED' ? 'USER_SUSPENDED' : 'USER_RESTORED', { type: 'User', id }, undefined, tx);
    });
    return { ok: true };
  }

  async resetCode(adminId: string, id: string) {
    const u = await this.prisma.user.findUnique({ where: { id } });
    if (!u || u.role === 'ADMIN') throw new NotFoundException('الحساب غير موجود');
    const code = generateCode();
    await this.prisma.user.update({
      where: { id },
      data: {
        secretHash: await hashSecret(code), mustChangeSecret: true,
        failedAttempts: 0, lockedUntil: null, tokenVersion: { increment: 1 },
      },
    });
    await this.audit.log(adminId, 'CODE_RESET', { type: 'User', id });
    return { code, whatsappUrl: this.whatsappLink(u.role, u.name, u.phone, code) };
  }
}
