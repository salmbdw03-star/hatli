import { Prisma } from '@prisma/client';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { SettingsService } from '../settings/settings.service';
import { distanceMeters } from './geo.util';
import { ACTIVE_TRIP, OrdersService } from './orders.service';

const FRESH_LOCATION_MS = 120_000;
const TICK_MS = 2_000;

/**
 * التوزيع: كل ثانيتين نمر على المشاوير المنتظرة.
 * نعرض المشوار على أقرب مندوب متاح داخل النطاق، وإن لم يقبل في المهلة ننتقل للذي بعده.
 * بعد المدة الكلية نُنبّه الأدمن، وبعد مهلة التعيين اليدوي نلغي ونرجع المبلغ.
 */
@Injectable()
export class DispatchService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Dispatch');
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly orders: OrdersService,
    private readonly push: PushService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.tick(), TICK_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const cfg = await this.settings.get('DISPATCH');
      const pending = await this.prisma.trip.findMany({ where: { status: 'PENDING' }, orderBy: { createdAt: 'asc' }, take: 100 });
      // مشاوير المجموعة الواحدة تُوزَّع كوحدة واحدة: نعالج أصغرها ترتيباً وننسخ حالة العرض لبقية أفرادها
      const leads = new Map<string, any>();
      const work: any[] = [];
      for (const t of pending) {
        if (!t.groupId) { work.push(t); continue; }
        const cur = leads.get(t.groupId);
        if (!cur || t.sequence < cur.sequence) leads.set(t.groupId, t);
      }
      work.push(...leads.values());
      for (const trip of work) {
        try {
          await this.step(trip, cfg);
        } catch (e) {
          this.log.error(`trip ${trip.id}: ${(e as Error).message}`);
        }
      }
    } finally {
      this.running = false;
    }
  }

  /** يحفظ حالة التوزيع للمشوار، وينسخها لبقية المنتظرين من مجموعته */
  private async save(trip: { id: string; groupId: string | null }, data: Prisma.TripUncheckedUpdateManyInput) {
    await this.prisma.trip.update({ where: { id: trip.id }, data });
    if (trip.groupId) {
      await this.prisma.trip.updateMany({ where: { groupId: trip.groupId, status: 'PENDING', id: { not: trip.id } }, data });
    }
  }

  private async step(trip: any, cfg: { acceptSeconds: number; radiusKm: number; totalSeconds: number; adminWindowSeconds: number }) {
    const now = Date.now();

    if (trip.adminAlertAt) {
      if (now - trip.adminAlertAt.getTime() > cfg.adminWindowSeconds * 1000) {
        await this.orders.cancelTrip(trip.id, 'لا يوجد مندوب جاهز', () => true);
      }
      return;
    }
    if (now - trip.dispatchStartAt.getTime() > cfg.totalSeconds * 1000) {
      await this.save(trip, { adminAlertAt: new Date(), offeredToId: null, offerExpiresAt: null });
      void this.push.notifyAdmins({ title: 'مشوار بلا مندوب', body: 'لم يقبل أحد مشواراً. عيّن مندوباً يدوياً.', url: '/admin', tag: 'alert', urgent: true });
      return;
    }
    if (trip.offeredToId && trip.offerExpiresAt && trip.offerExpiresAt.getTime() > now) return;

    // انتهت مهلة العرض السابق: نسجله كمحاولة
    const tried: string[] = [...trip.triedDriverIds];
    if (trip.offeredToId) tried.push(trip.offeredToId);

    const next = await this.nearestDriver(trip, tried, cfg.radiusKm);
    if (next) {
      const n = trip.groupId ? await this.prisma.trip.count({ where: { groupId: trip.groupId, status: 'PENDING' } }) : 1;
      void this.push.notify(next, {
        title: n > 1 ? `${n} طلبات جديدة` : 'طلب جديد',
        body: [trip.pickupText, trip.dropText].filter(Boolean).join(' ← ') || 'افتح التطبيق للتفاصيل',
        url: '/driver', tag: `offer-${trip.id}`, urgent: true,
      });
    }
    await this.save(trip, next
      ? { offeredToId: next, offerExpiresAt: new Date(now + cfg.acceptSeconds * 1000), triedDriverIds: tried }
      : { offeredToId: null, offerExpiresAt: null, triedDriverIds: tried });
  }

  private async nearestDriver(trip: { id: string; groupId?: string | null; pickupLat: number; pickupLng: number }, tried: string[], radiusKm: number): Promise<string | null> {
    const since = new Date(Date.now() - FRESH_LOCATION_MS);
    const candidates = await this.prisma.driverProfile.findMany({
      where: {
        isAvailable: true, lat: { not: null }, lng: { not: null }, locationUpdatedAt: { gte: since },
        userId: { notIn: tried },
        user: { status: 'ACTIVE', trips: { none: { status: { in: ACTIVE_TRIP } } } },
      },
      select: { userId: true, lat: true, lng: true },
    });
    if (candidates.length === 0) return null;

    // مندوب وصله عرض لمشوار آخر الآن لا نعرض عليه ثانياً
    const offered = await this.prisma.trip.findMany({
      where: {
        status: 'PENDING', offeredToId: { not: null }, offerExpiresAt: { gt: new Date() }, id: { not: trip.id },
        // عرض نفس المجموعة لا يُحسب عرضاً لمشوار آخر
        ...(trip.groupId ? { OR: [{ groupId: null }, { groupId: { not: trip.groupId } }] } : {}),
      },
      select: { offeredToId: true },
    });
    const taken = new Set(offered.map((o) => o.offeredToId));

    let best: { id: string; d: number } | null = null;
    for (const c of candidates) {
      if (taken.has(c.userId)) continue;
      const d = distanceMeters(trip.pickupLat, trip.pickupLng, c.lat, c.lng);
      // نطاق 0 = مفتوح بلا حد: الطلب يصل لأقرب مندوب متاح مهما كانت المسافة
      if ((radiusKm <= 0 || d <= radiusKm * 1000) && (!best || d < best.d)) best = { id: c.userId, d };
    }
    return best?.id ?? null;
  }
}
