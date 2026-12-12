import { Prisma } from '@prisma/client';
import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { AuthUser } from '../common/auth.types';
import { CurrentUser, Roles } from '../common/decorators';
import { JwtAuthGuard, RolesGuard } from '../common/guards';
import { LiveGateway } from '../live/live.gateway';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { distanceMeters } from './geo.util';
import { AvailabilityDto, LocationDto, ConfirmDto } from './orders.dto';
import { ACTIVE_TRIP, OrdersService } from './orders.service';

const startOfDay = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };

@Controller('driver')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('DRIVER')
export class DriverController {
  constructor(
    private readonly orders: OrdersService,
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly live: LiveGateway,
  ) {}

  private companyView(t: any) {
    return { name: t.order.company.name, phone: t.order.company.phone };
  }

  /** كل ما تحتاجه شاشة المندوب الرئيسية في طلب واحد */
  @Get('home')
  async home(@CurrentUser() me: AuthUser) {
    const [profile, wallet, activeAll, offerAll, todayCount] = await Promise.all([
      this.prisma.driverProfile.findUnique({ where: { userId: me.id } }),
      this.prisma.wallet.findUnique({ where: { userId: me.id } }),
      this.prisma.trip.findMany({
        where: { driverId: me.id, status: { in: ACTIVE_TRIP } }, orderBy: { sequence: 'asc' },
        include: { order: { include: { company: { select: { name: true, phone: true } } } } },
      }),
      this.prisma.trip.findMany({
        where: { status: 'PENDING', offeredToId: me.id, offerExpiresAt: { gt: new Date() } }, orderBy: { sequence: 'asc' },
        include: { order: { include: { company: { select: { name: true, phone: true } } } } },
      }),
      this.prisma.trip.count({ where: { driverId: me.id, status: 'DELIVERED', deliveredAt: { gte: startOfDay() } } }),
    ]);

    const net = (t: any) => t.price.minus(t.commission).toString();
    const activeView = (t: any) => ({
      id: t.id, label: `O${t.sequence}`, groupId: t.groupId, status: t.status, notes: t.notes, net: net(t), company: this.companyView(t),
      payer: t.payer, sponsored: !!t.sponsored, recipientName: t.recipientName ?? null, recipientPhone: t.recipientPhone ?? null,
      collect: t.payer === 'RECIPIENT' && ((t.sponsored ? 0 : Number(t.price)) + Number(t.goodsValue ?? 0)) > 0 ? ((t.sponsored ? 0 : Number(t.price)) + Number(t.goodsValue ?? 0)).toFixed(3).replace(/\.?0+$/, '') : null,
      goods: t.goodsValue ? t.goodsValue.toString() : null,
      pickup: { lat: t.pickupLat, lng: t.pickupLng, text: t.pickupText },
      drop: { lat: t.dropLat, lng: t.dropLng, text: t.dropText },
    });
    const offerView = (t: any) => ({
      id: t.id, label: `O${t.sequence}`, groupId: t.groupId, notes: t.notes, net: net(t), distanceKm: t.distanceKm?.toString() ?? null, minutes: t.estimatedMinutes,
      secondsLeft: Math.max(0, Math.round((t.offerExpiresAt.getTime() - Date.now()) / 1000)),
      company: t.order.company.name,
      payer: t.payer, sponsored: !!t.sponsored, recipientName: t.recipientName ?? null, recipientPhone: t.recipientPhone ?? null,
      collect: t.payer === 'RECIPIENT' && ((t.sponsored ? 0 : Number(t.price)) + Number(t.goodsValue ?? 0)) > 0 ? ((t.sponsored ? 0 : Number(t.price)) + Number(t.goodsValue ?? 0)).toFixed(3).replace(/\.?0+$/, '') : null,
      goods: t.goodsValue ? t.goodsValue.toString() : null,
      pickup: { lat: t.pickupLat, lng: t.pickupLng, text: t.pickupText },
      drop: { lat: t.dropLat, lng: t.dropLng, text: t.dropText },
      toPickupKm: profile?.lat != null ? Math.round(distanceMeters(profile.lat, profile.lng, t.pickupLat, t.pickupLng) / 100) / 10 : null,
    });
    const active = activeAll[0];
    const offer = offerAll[0];
    return {
      name: me.name,
      isAvailable: profile?.isAvailable ?? false,
      balance: wallet?.balance.toString() ?? '0',
      todayTrips: todayCount,
      confirmRadiusM: Number(await this.settings.get('CONFIRM_RADIUS_M')) || 100,
      // الحقلان القديمان (active/offer) يبقيان أول مشوار للتوافق، والقوائم الكاملة للمجموعة
      active: active ? activeView(active) : null,
      activeTrips: activeAll.map(activeView),
      offer: offer ? offerView(offer) : null,
      offerTrips: offerAll.map(offerView),
    };
  }

  @Post('availability')
  async availability(@CurrentUser() me: AuthUser, @Body() dto: AvailabilityDto) {
    await this.prisma.driverProfile.update({ where: { userId: me.id }, data: { isAvailable: dto.available } });
    if (dto.available) {
      await this.prisma.driverAvailabilityDay.upsert({
        where: { driverId_day: { driverId: me.id, day: startOfDay() } },
        create: { driverId: me.id, day: startOfDay() }, update: {},
      });
    }
    return { isAvailable: dto.available };
  }

  @Post('location')
  async location(@CurrentUser() me: AuthUser, @Body() dto: LocationDto) {
    await this.prisma.driverProfile.update({ where: { userId: me.id }, data: { lat: dto.lat, lng: dto.lng, locationUpdatedAt: new Date() } });
    void this.live.driverMoved(me.id, dto.lat, dto.lng);
    return { ok: true };
  }

  @Post('trips/:id/accept')
  accept(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.orders.accept(me.id, id); }

  @Post('trips/:id/decline')
  decline(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.orders.decline(me.id, id); }

  @Post('trips/:id/pickup')
  pickup(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ConfirmDto) {
    return this.orders.pickup(me.id, id, dto.lat, dto.lng, dto.photo);
  }

  @Post('trips/:id/deliver')
  deliver(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ConfirmDto) {
    return this.orders.deliver(me.id, id, dto.lat, dto.lng, dto.photo);
  }

  /** عهدة المندوب للشركة (منفصلة عن أرباحه) */
  @Get('custody')
  async custody(@CurrentUser() me: AuthUser) {
    const a = await this.prisma.cashCustody.aggregate({ where: { driverId: me.id }, _sum: { amount: true, settledAmount: true } });
    const items = await this.prisma.cashCustody.findMany({ where: { driverId: me.id }, orderBy: { createdAt: 'desc' }, take: 50, include: { trip: { select: { sequence: true, dropText: true } } } });
    const sum = new Prisma.Decimal(a._sum.amount ?? 0).minus(a._sum.settledAmount ?? 0);
    return {
      remaining: sum.toString(),
      items: items.map((c) => ({ id: c.id, label: `O${c.trip.sequence}`, to: c.trip.dropText, amount: c.amount.toString(), settled: c.settledAmount.toString(), createdAt: c.createdAt })),
    };
  }

  @Get('history')
  async history(@CurrentUser() me: AuthUser) {
    const rows = await this.prisma.trip.findMany({
      where: { driverId: me.id, status: 'DELIVERED' }, orderBy: { deliveredAt: 'desc' }, take: 50,
      include: { rating: true, order: { include: { company: { select: { name: true } } } } },
    });
    return rows.map((t) => ({
      id: t.id, company: t.order.company.name, pickupText: t.pickupText, dropText: t.dropText,
      net: t.price.minus(t.commission).toString(), deliveredAt: t.deliveredAt, stars: t.rating?.stars ?? null,
    }));
  }

  /** الأرباح والإحصائيات */
  @Get('stats')
  async stats(@CurrentUser() me: AuthUser) {
    const today = startOfDay();
    const weekAgo = new Date(today.getTime() - 6 * 86400_000);
    const monthAgo = new Date(today.getTime() - 29 * 86400_000);
    const wallet = await this.prisma.wallet.findUnique({ where: { userId: me.id } });

    const earnings = async (from: Date) => {
      const r = await this.prisma.ledgerEntry.aggregate({
        where: { walletId: wallet.id, type: 'DRIVER_EARNING', createdAt: { gte: from } }, _sum: { amount: true },
      });
      return (r._sum.amount ?? 0).toString();
    };
    const [t, w, m, total, rating, days, byDay] = await Promise.all([
      earnings(today), earnings(weekAgo), earnings(monthAgo),
      this.prisma.trip.count({ where: { driverId: me.id, status: 'DELIVERED' } }),
      this.prisma.rating.aggregate({ where: { driverId: me.id }, _avg: { stars: true }, _count: true }),
      this.prisma.driverAvailabilityDay.count({ where: { driverId: me.id, day: { gte: monthAgo } } }),
      this.prisma.trip.findMany({ where: { driverId: me.id, status: 'DELIVERED', deliveredAt: { gte: weekAgo } }, select: { deliveredAt: true, price: true, commission: true } }),
    ]);

    // آخر 7 أيام: أرباح كل يوم
    const week = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(weekAgo.getTime() + i * 86400_000);
      const sum = byDay.filter((x) => startOfDay(x.deliveredAt).getTime() === d.getTime())
        .reduce((a, x) => a + Number(x.price) - Number(x.commission), 0);
      return { day: d.toISOString().slice(0, 10), amount: sum };
    });
    return {
      balance: wallet.balance.toString(),
      earnings: { today: t, week: w, month: m },
      totalTrips: total, workDays30: days,
      rating: { avg: rating._avg.stars, count: rating._count },
      week,
    };
  }
}
