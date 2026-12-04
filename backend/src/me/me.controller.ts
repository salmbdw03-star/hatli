import { MapsLinkError, resolveMapsLink } from './maps-link';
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

  /** يحوّل رابط Google Maps (مختصر/طويل/مشاركة جوال/Place ID) إلى إحداثيات واسم. يتصل بنطاقات جوجل فقط عبر https */
  @Get('resolve-map')
  async resolveMap(@Query('url') raw?: string) {
    try {
      return await resolveMapsLink(String(raw ?? '').slice(0, 2000), async (u) => {
        const r = await fetch(u, {
          redirect: 'manual', signal: AbortSignal.timeout(6000),
          headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36', 'accept-language': 'ar,en;q=0.8' },
        });
        let body: string | undefined;
        if (r.status === 200 && r.body) {
          const reader = r.body.getReader(); const dec = new TextDecoder(); let acc = ''; // نقرأ أول 600KB فقط
          while (acc.length < 600_000) { const { done, value } = await reader.read(); if (done) break; acc += dec.decode(value, { stream: true }); }
          void reader.cancel().catch(() => undefined);
          body = acc;
        }
        return { status: r.status, location: r.headers.get('location'), body };
      });
    } catch (e) {
      throw new BadRequestException(e instanceof MapsLinkError ? e.message : 'تعذّر قراءة الرابط، حاول لاحقاً');
    }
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
