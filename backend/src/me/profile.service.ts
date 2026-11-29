import { BadRequestException, Injectable } from '@nestjs/common';
import { mkdir, unlink, writeFile } from 'fs/promises';
import { join } from 'path';
import { PrismaService } from '../prisma/prisma.service';

export const UPLOAD_ROOT = join(process.cwd(), 'uploads');
const MAX_BYTES = 200 * 1024;

@Injectable()
export class ProfileService {
  constructor(private readonly prisma: PrismaService) {}

  async update(userId: string, role: string, dto: { name?: string; locationText?: string }) {
    const name = dto.name?.trim();
    if (name !== undefined && (name.length < 2 || name.length > 80)) throw new BadRequestException('الاسم من حرفين إلى 80 حرفاً');
    await this.prisma.$transaction(async (tx) => {
      if (name) await tx.user.update({ where: { id: userId }, data: { name } });
      if (role === 'COMPANY' && dto.locationText !== undefined) {
        const t = dto.locationText.trim();
        if (t.length < 2 || t.length > 200) throw new BadRequestException('وصف الموقع من حرفين إلى 200 حرف');
        await tx.companyProfile.update({ where: { userId }, data: { locationText: t } });
      }
    });
    return { ok: true };
  }

  /** يستقبل صورة JPEG مصغّرة من المتصفح (data URL) ويحفظها كملف */
  async savePhoto(userId: string, dataUrl: string) {
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!m) throw new BadRequestException('الصورة غير صالحة');
    const buf = Buffer.from(m[1], 'base64');
    if (buf.length > MAX_BYTES) throw new BadRequestException('حجم الصورة كبير');
    // نتأكد أنها JPEG فعلاً من أول بايتات الملف، لا من الامتداد
    if (!(buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)) throw new BadRequestException('الصورة غير صالحة');

    await mkdir(join(UPLOAD_ROOT, 'avatars'), { recursive: true });
    await writeFile(join(UPLOAD_ROOT, 'avatars', `${userId}.jpg`), buf);
    const photoUrl = `/api/uploads/avatars/${userId}.jpg?v=${Date.now()}`;
    await this.prisma.user.update({ where: { id: userId }, data: { photoUrl } });
    return { photoUrl };
  }

  async removePhoto(userId: string) {
    await unlink(join(UPLOAD_ROOT, 'avatars', `${userId}.jpg`)).catch(() => undefined);
    await this.prisma.user.update({ where: { id: userId }, data: { photoUrl: null } });
    return { ok: true };
  }
}
