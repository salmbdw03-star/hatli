import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { IsIn, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import { AuditService } from '../common/audit.service';
import { PushService } from '../push/push.service';
import { AuthUser } from '../common/auth.types';
import { CurrentUser } from '../common/decorators';
import { JwtAuthGuard } from '../common/guards';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { WalletService } from '../wallet/wallet.service';
import { ProfileService } from './profile.service';

export class ProfileDto {
  @IsOptional() @IsString() @Length(2, 80) name?: string;
  @IsOptional() @IsString() @Length(2, 200) locationText?: string;
}

export class PhotoDto {
  @IsString() @MaxLength(300_000) image: string;
}

export class SupportMessageDto {
  @IsOptional() @IsString() @IsIn(['BREAKDOWN', 'ACCIDENT', 'CLIENT', 'ORDER', 'OTHER']) reason?: string;
  @IsString() @Length(2, 500) text: string;
  @IsOptional() @IsUUID() tripId?: string;
}

/** نقاط مشتركة لكل مستخدم مسجل: محفظتي، رسائلي، رقم الدعم */
const MAPS_HOSTS = /^(www\.)?(google\.[a-z.]+|goo\.gl|maps\.app\.goo\.gl|g\.co)$/i;
function coordsFromMapsUrl(u: string): { lat: number; lng: number } | null {
  let t = u;
  try { t = decodeURIComponent(u); } catch { /* نتركه كما هو */ }
  const m = t.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/) || t.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/)
    || t.match(/[?&](?:q|ll|query|destination|center)=(-?\d{1,2}\.\d+)[, ](-?\d{1,3}\.\d+)/);
  if (!m) return null;
  const lat = parseFloat(m[1]); const lng = parseFloat(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

@Controller('me')
@UseGuards(JwtAuthGuard)
export class MeController {
  constructor(
    private readonly wallet: WalletService,
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly profile: ProfileService,
    private readonly audit: AuditService,
    private readonly push: PushService,
  ) {}

  @Patch('profile')
  updateProfile(@CurrentUser() me: AuthUser, @Body() dto: ProfileDto) {
    return this.profile.update(me.id, me.role, dto);
  }

  @Post('photo')
  setPhoto(@CurrentUser() me: AuthUser, @Body() dto: PhotoDto) {
    return this.profile.savePhoto(me.id, dto.image);
  }

  @Delete('photo')
  removePhoto(@CurrentUser() me: AuthUser) {
    return this.profile.removePhoto(me.id);
  }

  /** رسالة للدعم من مندوب أو شركة: تظهر في صندوق الأدمن ويصله إشعار */
  @Post('support-message')
  async supportMessage(@CurrentUser() me: AuthUser, @Body() dto: SupportMessageDto) {
    let tripId: string | undefined;
    if (dto.tripId) {
      // نربطها بالمشوار فقط لو كان المرسل طرفاً فيه
      const t = await this.prisma.trip.findFirst({
        where: { id: dto.tripId, OR: [{ driverId: me.id }, { order: { companyId: me.id } }] }, select: { id: true },
      });
      tripId = t?.id;
    }
    await this.audit.log(me.id, 'SUPPORT_MESSAGE', tripId ? { type: 'Trip', id: tripId } : undefined, { reason: dto.reason ?? 'OTHER', text: dto.text.trim(), role: me.role });
    void this.push.notifyAdmins({ title: 'رسالة دعم', body: `${me.name}: ${dto.text.trim().slice(0, 80)}`, url: '/admin/inbox', tag: `support-${me.id}`, urgent: true });
    return { ok: true };
  }

  @Get('wallet')
  myWallet(@CurrentUser() me: AuthUser, @Query('cursor') cursor?: string) {
    return this.wallet.statement(me.id, 50, cursor);
  }

  /** يحوّل رابط Google Maps (حتى المختصر) إلى إحداثيات. يتبع التحويلات لمواقع جوجل فقط */
  @Get('resolve-map')
  async resolveMap(@Query('url') raw?: string) {
    let url: URL;
    try { url = new URL(String(raw ?? '').trim()); } catch { throw new BadRequestException('الرابط غير صالح'); }
    for (let i = 0; i < 6; i++) {
      if (url.protocol !== 'https:' || !MAPS_HOSTS.test(url.hostname)) throw new BadRequestException('ضع رابطاً من Google Maps');
      const hit = coordsFromMapsUrl(url.toString());
      if (hit) return hit;
      const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(6000), headers: { 'user-agent': 'Mozilla/5.0' } }).catch(() => null);
      const loc = r?.headers.get('location');
      if (!loc) break;
      try { url = new URL(loc, url); } catch { break; }
    }
    throw new BadRequestException('ما قدرنا نستخرج الموقع من الرابط. انسخ الإحداثيات بدلاً منه');
  }

  @Get('support')
  async support() {
    const [phone, minTopup] = await Promise.all([this.settings.get('SUPPORT_PHONE'), this.settings.get('MIN_TOPUP')]);
    return { phone, minTopup: Number(minTopup) };
  }

  @Get('messages')
  async messages(@CurrentUser() me: AuthUser) {
    const rows = await this.prisma.messageReceipt.findMany({
      where: { userId: me.id }, orderBy: { message: { createdAt: 'desc' } }, take: 100,
      include: { message: { select: { id: true, title: true, body: true, createdAt: true } } },
    });
    return rows.map((r) => ({ ...r.message, read: !!r.readAt }));
  }

  @Get('messages/unread-count')
  async unread(@CurrentUser() me: AuthUser) {
    return { count: await this.prisma.messageReceipt.count({ where: { userId: me.id, readAt: null } }) };
  }

  @Post('messages/:id/read')
  async markRead(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.prisma.messageReceipt.updateMany({ where: { userId: me.id, messageId: id, readAt: null }, data: { readAt: new Date() } });
    return { ok: true };
  }
}
