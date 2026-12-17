import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { createHash } from 'crypto';
import { AuthUser } from '../common/auth.types';
import { CurrentUser, Roles } from '../common/decorators';
import { JwtAuthGuard, RolesGuard } from '../common/guards';
import { AuditService } from '../common/audit.service';
import { PushService } from '../push/push.service';
import { PrismaService } from '../prisma/prisma.service';
import { CancelDto, CreateOrderDto, PlaceDto, QuoteDto, ProblemDto, RatingDto } from './orders.dto';
import { OrdersService } from './orders.service';

@Controller('company')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('COMPANY')
export class CompanyController {
  constructor(private readonly orders: OrdersService, private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly push: PushService,
  ) {}

  /**
   * المندوبون المتاحون قريباً من نقطة (للعرض على الخريطة كسيارات تتحرك).
   * خصوصية المندوب: بلا اسم ولا رقم ولا هوية ثابتة (معرّف عشوائي يتغير يومياً)، والموقع مقرَّب (~150م)،
   * ولا يظهر إلا المتاحون الذين حدّثوا موقعهم حديثاً وضمن 8 كم من النقطة المطلوبة، وبحد أقصى 20.
   */
  @Get('nearby-drivers')
  async nearbyDrivers(@Query('lat') latQ: string, @Query('lng') lngQ: string) {
    const lat = Number(latQ), lng = Number(lngQ);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new BadRequestException('موقع غير صالح');
    const fresh = new Date(Date.now() - 3 * 60_000);
    const rows = await this.prisma.driverProfile.findMany({
      where: { isAvailable: true, lat: { not: null }, lng: { not: null }, locationUpdatedAt: { gte: fresh }, user: { status: 'ACTIVE' } },
      select: { userId: true, lat: true, lng: true },
      take: 200,
    });
    const km = (aLat: number, aLng: number) => {
      const r = Math.PI / 180, dLat = (aLat - lat) * r, dLng = (aLng - lng) * r;
      const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat * r) * Math.cos(aLat * r) * Math.sin(dLng / 2) ** 2;
      return 12742 * Math.asin(Math.sqrt(h));
    };
    const salt = `${new Date().toISOString().slice(0, 10)}:${process.env.JWT_SECRET ?? ''}`;
    const q = (v: number) => Math.round(v / 0.0015) * 0.0015;
    const drivers = rows
      .filter((d) => km(d.lat as number, d.lng as number) <= 8)
      .sort((a, b) => km(a.lat as number, a.lng as number) - km(b.lat as number, b.lng as number))
      .slice(0, 20)
      .map((d) => ({ id: createHash('sha256').update(salt + d.userId).digest('hex').slice(0, 10), lat: q(d.lat as number), lng: q(d.lng as number) }));
    return { count: drivers.length, drivers };
  }

  /** الرئيسية: الرصيد، المشاوير الجارية، المشاوير المعتادة */
  @Get('home')
  async home(@CurrentUser() me: AuthUser) {
    const [wallet, active, usual, places, profile, cfg] = await Promise.all([
      this.prisma.wallet.findUnique({ where: { userId: me.id } }),
      this.prisma.trip.findMany({
        where: { order: { companyId: me.id }, status: { in: ['PENDING', 'HEADING_TO_PICKUP', 'PICKED_UP'] } },
        orderBy: { createdAt: 'desc' }, take: 10, include: this.orders.tripInclude,
      }),
      this.prisma.usualTrip.findMany({ where: { companyId: me.id }, orderBy: [{ pinned: 'desc' }, { useCount: 'desc' }], take: 6 }),
      this.prisma.savedPlace.count({ where: { companyId: me.id } }),
      this.prisma.companyProfile.findUnique({ where: { userId: me.id } }),
      this.orders.dispatchCfg(),
    ]);
    return {
      name: me.name,
      location: profile?.locationText ?? null,
      locationPoint: profile?.lat != null && profile?.lng != null ? { lat: profile.lat, lng: profile.lng } : null,
      wallet: { balance: wallet?.balance.toString() ?? '0', reserved: wallet?.reserved.toString() ?? '0', debt: wallet?.debt.toString() ?? '0' },
      active: active.map((t) => ({ ...this.orders.tripView(t, true, cfg), orderId: t.orderId })),
      usualTrips: usual.map((u) => ({
        id: u.id, name: u.name, pinned: u.pinned, useCount: u.useCount,
        pickup: { lat: u.pickupLat, lng: u.pickupLng, text: u.pickupText },
        drop: { lat: u.dropLat, lng: u.dropLng, text: u.dropText },
      })),
      savedPlacesCount: places,
    };
  }

  @Post('quote')
  quote(@Body() dto: QuoteDto) {
    return this.orders.quote(dto.trips);
  }

  @Post('orders')
  create(@CurrentUser() me: AuthUser, @Body() dto: CreateOrderDto) {
    return this.orders.create(me.id, dto.trips, dto.payer ?? 'SENDER');
  }

  /** مستحقاتي من هاتلي: قيمة بضاعة حصّلها المندوب لصالحي (منفصلة عن رصيد المحفظة) */
  @Get('dues')
  async dues(@CurrentUser() me: AuthUser) {
    const [agg, entries] = await Promise.all([
      this.prisma.duesEntry.aggregate({ where: { companyId: me.id }, _sum: { amount: true } }),
      this.prisma.duesEntry.findMany({ where: { companyId: me.id }, orderBy: { createdAt: 'desc' }, take: 50 }),
    ]);
    return {
      balance: (agg._sum.amount ?? 0).toString(),
      entries: entries.map((e) => ({ id: e.id, kind: e.kind, amount: e.amount.toString(), note: e.note, orderId: e.orderId, createdAt: e.createdAt })),
    };
  }

  @Get('orders')
  async list(@CurrentUser() me: AuthUser, @Query('cursor') cursor?: string) {
    const rows = await this.prisma.order.findMany({
      where: { companyId: me.id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 21,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: { trips: { orderBy: { sequence: 'asc' }, select: { status: true, pickupText: true, dropText: true, price: true } } },
    });
    const more = rows.length > 20;
    const page = more ? rows.slice(0, 20) : rows;
    return {
      items: page.map((o) => ({
        id: o.id, status: o.status, total: o.totalPrice.toString(), createdAt: o.createdAt,
        trips: o.trips.map((t) => ({ status: t.status, pickupText: t.pickupText, dropText: t.dropText, price: t.price.toString() })),
      })),
      nextCursor: more ? page[page.length - 1].id : null,
    };
  }

  @Get('orders/:id')
  async one(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const o = await this.prisma.order.findFirst({
      where: { id, companyId: me.id },
      include: { trips: { orderBy: { sequence: 'asc' }, include: this.orders.tripInclude } },
    });
    if (!o) return { notFound: true };
    const cfg = await this.orders.dispatchCfg();
    return { id: o.id, status: o.status, total: o.totalPrice.toString(), createdAt: o.createdAt, trips: o.trips.map((t) => this.orders.tripView(t, true, cfg)) };
  }

  @Post('trips/:id/cancel')
  cancel(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() _dto: CancelDto) {
    // الإلغاء من الشركة مسموح فقط قبل أن يقبل مندوب
    return this.orders.cancelTrip(id, 'ألغته الشركة', (t) => t.order.companyId === me.id && t.status === 'PENDING', me.id);
  }

  @Post('trips/:id/rating')
  rate(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RatingDto) {
    return this.orders.rate(me.id, id, dto.stars, dto.comment);
  }

  /** بلاغ عن مشكلة في مشوار: يُسجَّل وتصل الإدارة إشعاراً. لا يغيّر حالة المشوار ولا المحفظة */
  @Post('trips/:id/problem')
  async problem(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ProblemDto) {
    const trip = await this.prisma.trip.findFirst({ where: { id, order: { companyId: me.id } }, select: { id: true, status: true } });
    if (!trip) throw new BadRequestException('المشوار غير موجود');
    if (trip.status === 'PENDING' || trip.status === 'CANCELLED') throw new BadRequestException('لا يمكن الإبلاغ عن هذا المشوار');
    await this.audit.log(me.id, 'TRIP_PROBLEM', { type: 'Trip', id }, { reason: dto.reason, note: dto.note ?? null, company: me.name });
    void this.push.notifyAdmins({ title: 'بلاغ عن مشكلة', body: `${me.name}: تم الإبلاغ عن مشكلة في مشوار`, url: '/admin/inbox', tag: `problem-${id}`, urgent: true });
    return { ok: true };
  }

  /** الأماكن المعروفة التي أضافها الأدمن لكل الشركات */
  @Get('known-places')
  async knownPlaces() {
    const row = await this.prisma.setting.findUnique({ where: { key: 'KNOWN_PLACES' } });
    return Array.isArray(row?.value) ? row!.value : [];
  }

  // ----- الأماكن المحفوظة -----
  @Get('places')
  places(@CurrentUser() me: AuthUser) {
    return this.prisma.savedPlace.findMany({ where: { companyId: me.id }, orderBy: { createdAt: 'desc' } });
  }

  @Post('places')
  async addPlace(@CurrentUser() me: AuthUser, @Body() dto: PlaceDto) {
    const count = await this.prisma.savedPlace.count({ where: { companyId: me.id } });
    if (count >= 50) throw new BadRequestException('وصلت للحد الأقصى من الأماكن المحفوظة (50)');
    return this.prisma.savedPlace.create({ data: { companyId: me.id, name: dto.name.trim(), lat: dto.lat, lng: dto.lng, text: dto.text?.trim() || null } });
  }

  @Delete('places/:id')
  async delPlace(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.prisma.savedPlace.deleteMany({ where: { id, companyId: me.id } });
    return { ok: true };
  }

  // ----- المشاوير المعتادة -----
  @Patch('usual-trips/:id/pin')
  async pin(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const u = await this.prisma.usualTrip.findFirst({ where: { id, companyId: me.id } });
    if (u) await this.prisma.usualTrip.update({ where: { id }, data: { pinned: !u.pinned } });
    return { ok: true };
  }

  @Delete('usual-trips/:id')
  async delUsual(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.prisma.usualTrip.deleteMany({ where: { id, companyId: me.id } });
    return { ok: true };
  }
}
