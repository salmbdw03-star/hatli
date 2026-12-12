import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { BadRequestException } from '@nestjs/common';
import { AuthUser } from '../common/auth.types';
import { CurrentUser, Roles } from '../common/decorators';
import { JwtAuthGuard, RolesGuard } from '../common/guards';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { distanceMeters } from './geo.util';
import { ACTIVE_TRIP, OrdersService } from './orders.service';
import { AssignDto, CancelDto } from './orders.dto';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminOrdersController {
  constructor(private readonly orders: OrdersService, private readonly prisma: PrismaService, private readonly push: PushService) {}

  /** مشاوير تنتظر تعييناً يدوياً + المندوبون المتاحون مرتبون بالأقرب */
  @Get('trips/alerts')
  async alerts() {
    const trips = await this.prisma.trip.findMany({
      where: { status: 'PENDING', adminAlertAt: { not: null } }, orderBy: { adminAlertAt: 'asc' },
      include: { order: { include: { company: { select: { name: true, phone: true } } } } },
    });
    if (trips.length === 0) return [];
    const drivers = await this.prisma.driverProfile.findMany({
      where: { isAvailable: true, user: { status: 'ACTIVE', trips: { none: { status: { in: ACTIVE_TRIP } } } } },
      include: { user: { select: { id: true, name: true, phone: true } } },
    });
    return trips.map((t) => ({
      id: t.id, price: t.price.toString(), company: t.order.company.name, companyPhone: t.order.company.phone,
      pickupText: t.pickupText, dropText: t.dropText, alertAt: t.adminAlertAt,
      drivers: drivers
        .map((d) => ({
          id: d.user.id, name: d.user.name, phone: d.user.phone,
          km: d.lat != null ? Math.round(distanceMeters(t.pickupLat, t.pickupLng, d.lat, d.lng) / 100) / 10 : null,
        }))
        .sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9)),
    }));
  }

  @Post('trips/:id/assign')
  async assign(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AssignDto) {
    return this.prisma.$transaction(async (tx) => {
      const driver = await tx.user.findFirst({ where: { id: dto.driverId, role: 'DRIVER', status: 'ACTIVE' } });
      if (!driver) throw new BadRequestException('المندوب غير موجود أو موقوف');
      if ((await tx.trip.count({ where: { driverId: dto.driverId, status: { in: ACTIVE_TRIP } } })) > 0) {
        throw new BadRequestException('هذا المندوب عنده مشوار جارٍ');
      }
      const base = await tx.trip.findUnique({ where: { id } });
      // التعيين يشمل كل المنتظرين من نفس المجموعة (يستلمها مندوب واحد)
      const res = await tx.trip.updateMany({
        where: base?.groupId ? { groupId: base.groupId, status: 'PENDING' } : { id, status: 'PENDING' },
        data: { status: 'HEADING_TO_PICKUP', driverId: dto.driverId, acceptedAt: new Date(), offeredToId: null, offerExpiresAt: null },
      });
      if (res.count === 0) throw new BadRequestException('المشوار لم يعد بانتظار مندوب');
      const trip = base;
      await this.orders.refreshOrderStatus(tx, trip.orderId);
      await tx.auditLog.create({ data: { actorId: me.id, action: 'TRIP_ASSIGN', targetType: 'Trip', targetId: id, meta: { driverId: dto.driverId } } });
      void this.push.notify(dto.driverId, { title: 'طلب مُعيَّن لك', body: 'عيّنتك الإدارة على مشوار، افتح التطبيق.', url: '/driver', tag: `assign-${id}`, urgent: true });
      void this.orders.notifyCompany(id, 'تم تعيين مندوب لطلبك', 'المندوب في الطريق إلى نقطة الاستلام.');
      return { ok: true };
    });
  }

  @Post('trips/:id/cancel')
  cancel(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelDto) {
    return this.orders.cancelTrip(id, dto.reason?.trim() || 'ألغاه الأدمن', (t) => t.status !== 'PICKED_UP', me.id);
  }

  /** سحب المشوار من مندوب (تعطلت سيارته مثلاً) وإعادته للبحث عن مندوب آخر. قبل الاستلام فقط */
  @Post('trips/:id/release')
  async release(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelDto) {
    const driverId = await this.prisma.$transaction(async (tx) => {
      const trip = await tx.trip.findUnique({ where: { id } });
      if (!trip || trip.status !== 'HEADING_TO_PICKUP' || !trip.driverId) {
        throw new BadRequestException('يمكن سحب المشوار فقط والمندوب في طريقه للاستلام');
      }
      const res = await tx.trip.updateMany({
        where: { ...(trip.groupId ? { groupId: trip.groupId } : { id }), status: 'HEADING_TO_PICKUP', driverId: trip.driverId },
        data: {
          status: 'PENDING', driverId: null, acceptedAt: null, offeredToId: null, offerExpiresAt: null,
          adminAlertAt: null, dispatchStartAt: new Date(), triedDriverIds: { push: trip.driverId },
        },
      });
      if (res.count === 0) throw new BadRequestException('تغيّرت حالة المشوار، حدّث الصفحة');
      await this.orders.refreshOrderStatus(tx, trip.orderId);
      await tx.auditLog.create({
        data: { actorId: me.id, action: 'TRIP_RELEASE', targetType: 'Trip', targetId: id, meta: { driverId: trip.driverId, reason: dto.reason?.trim() || null } },
      });
      return trip.driverId;
    });
    void this.push.notify(driverId, { title: 'تم سحب المشوار منك', body: 'سحبته الإدارة منك. تواصل مع الدعم لو احتجت.', url: '/driver', tag: `release-${id}`, urgent: true });
    void this.orders.notifyCompany(id, 'نبحث لك عن مندوب آخر', 'تعذر على المندوب إكمال المشوار، وأعدنا البحث عن مندوب جديد.');
    return { ok: true };
  }

  /** الخريطة الحية: المناديب (متاح/مشغول) والمشاوير الجارية */
  @Get('live')
  async live() {
    const fresh = new Date(Date.now() - 5 * 60_000);
    const [drivers, trips] = await Promise.all([
      this.prisma.driverProfile.findMany({
        where: { lat: { not: null }, lng: { not: null }, locationUpdatedAt: { gte: fresh }, user: { status: 'ACTIVE' } },
        select: { lat: true, lng: true, isAvailable: true, userId: true, user: { select: { name: true, trips: { where: { status: { in: ACTIVE_TRIP } }, select: { id: true }, take: 1 } } } },
      }),
      this.prisma.trip.findMany({
        where: { status: { in: ['PENDING', 'HEADING_TO_PICKUP', 'PICKED_UP'] } },
        select: { id: true, status: true, pickupLat: true, pickupLng: true, dropLat: true, dropLng: true, order: { select: { company: { select: { name: true } } } } },
        take: 100,
      }),
    ]);
    return {
      drivers: drivers.map((d) => ({ id: d.userId, name: d.user.name, lat: d.lat, lng: d.lng, available: d.isAvailable, busy: d.user.trips.length > 0 })),
      trips: trips.map((t) => ({
        id: t.id, status: t.status, company: t.order.company.name,
        pickup: { lat: t.pickupLat, lng: t.pickupLng }, drop: { lat: t.dropLat, lng: t.dropLng },
      })),
    };
  }

  /** آخر الطلبات في النظام */
  @Get('orders')
  async recent() {
    const rows = await this.prisma.order.findMany({
      orderBy: { createdAt: 'desc' }, take: 50,
      include: { company: { select: { name: true } }, trips: { select: { id: true, status: true, payer: true, sponsored: true, recipientPhone: true, dropDistM: true, dropProofUrl: true, pickupText: true, dropText: true, driver: { select: { name: true } } } } },
    });
    return rows.map((o) => ({
      id: o.id, status: o.status, total: o.totalPrice.toString(), createdAt: o.createdAt, company: o.company.name,
      trips: o.trips.map((t) => ({ id: t.id, status: t.status, payer: t.payer, sponsored: t.sponsored, recipientPhone: t.recipientPhone, dropDistM: t.dropDistM, dropProofUrl: t.dropProofUrl, pickupText: t.pickupText, dropText: t.dropText, driver: t.driver?.name ?? null })),
    }));
  }
}
