import { randomUUID } from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { OrderStatus, Prisma, TripStatus } from '@prisma/client';
import { UPLOAD_ROOT } from '../me/profile.service';
import { AuditService } from '../common/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { SettingsService } from '../settings/settings.service';
import { WalletService } from '../wallet/wallet.service';
import { clusterTrips, distanceMeters, GROUP_RADIUS_M, ROAD_FACTOR } from './geo.util';
import { PointDto, TripInputDto } from './orders.dto';

const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
export const ACTIVE_TRIP: TripStatus[] = ['HEADING_TO_PICKUP', 'PICKED_UP'];
const TERMINAL: TripStatus[] = ['DELIVERED', 'CANCELLED'];

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly wallet: WalletService,
    private readonly audit: AuditService,
    private readonly push: PushService,
  ) {}

  /** إشعار خارجي للشركة صاحبة المشوار (لا يوقف العملية إن فشل) */
  async notifyCompany(tripId: string, title: string, body: string) {
    try {
      const t = await this.prisma.trip.findUnique({ where: { id: tripId }, select: { orderId: true, order: { select: { companyId: true } } } });
      if (t) void this.push.notify(t.order.companyId, { title, body, url: `/company/orders/${t.orderId}`, tag: `trip-${tripId}` });
    } catch { /* الإشعار لا يوقف الخادم أبداً */ }
  }

  // ---------- التسعير ----------

  /** يحسب مسافة الطريق التقديرية والسعر حسب شرائح الإعدادات */
  async price(pickup: PointDto, drop: PointDto) {
    const pricing = await this.settings.get('PRICING');
    const tiers = [...(pricing.tiers as { upToKm: number; price: number }[])].sort((a, b) => a.upToKm - b.upToKm);
    if (tiers.length === 0) throw new BadRequestException('أسعار التوصيل لم تُحدَّد بعد. تواصل مع الإدارة.');

    const km = Math.max(0.1, Math.round((distanceMeters(pickup.lat, pickup.lng, drop.lat, drop.lng) / 1000) * ROAD_FACTOR * 10) / 10);
    const tier = tiers.find((t) => km <= t.upToKm);
    let price: Prisma.Decimal;
    if (tier) price = D(tier.price);
    else {
      const last = tiers[tiers.length - 1];
      price = D(last.price).plus(D(Math.ceil(km - last.upToKm)).times(D(pricing.perExtraKm)));
    }
    return { km, price, minutes: Math.max(5, Math.round(km * 3 + 4)) };
  }

  async quote(trips: TripInputDto[]) {
    const out = [];
    let total = D(0);
    for (const t of trips) {
      const p = await this.price(t.pickup, t.drop);
      total = total.plus(p.price);
      out.push({ km: p.km, price: p.price.toString(), minutes: p.minutes });
    }
    return { trips: out, total: total.toString() };
  }

  // ---------- إنشاء الطلب ----------

  async create(companyId: string, trips: TripInputDto[], payer: 'SENDER' | 'RECIPIENT' = 'SENDER') {
    if (payer === 'RECIPIENT') {
      for (const t of trips) {
        if (!/^[0-9+\s-]{8,20}$/.test((t.recipientPhone ?? '').trim())) {
          throw new BadRequestException('اكتب رقم هاتف الشخص اللي بيستلم الطلب (مطلوب عند الدفع على الطرف الثاني)');
        }
      }
    }
    const priced = [];
    let total = D(0);
    for (const t of trips) {
      const p = await this.price(t.pickup, t.drop);
      total = total.plus(p.price);
      priced.push({ t, p });
    }
    // العمولة تُثبَّت على المشوار وقت الإنشاء. إيقافها لا يمس إلا الطلبات الجديدة
    const commissionOn = (await this.settings.get('COMMISSION_ENABLED')) !== false;
    const commission = commissionOn ? D(await this.settings.get('COMMISSION')) : D(0);
    // المحجوز من محفظة المنشئ: فقط المشاوير التي عليه. مشاوير الطرف الثاني لا تُخصم منه
    const reserveTotal = payer === 'SENDER' ? total : D(0);

    // مشاوير نفس الاستلام أو نفس التسليم (داخل 100 متر) تأخذ معرّف مجموعة واحداً ليستلمها مندوب واحد
    const roots = clusterTrips(trips);
    const size = new Map<number, number>();
    roots.forEach((r) => size.set(r, (size.get(r) ?? 0) + 1));
    const groupOf = new Map<number, string>();
    const groupIds = roots.map((r) => {
      if ((size.get(r) ?? 0) < 2) return null;
      if (!groupOf.has(r)) groupOf.set(r, randomUUID());
      return groupOf.get(r) as string;
    });

    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: {
          companyId, totalPrice: total,
          trips: {
            create: priced.map(({ t, p }, i) => ({
              sequence: i + 1, groupId: groupIds[i],
              pickupLat: t.pickup.lat, pickupLng: t.pickup.lng, pickupText: t.pickup.text?.trim() || null,
              dropLat: t.drop.lat, dropLng: t.drop.lng, dropText: t.drop.text?.trim() || null,
              notes: t.notes?.trim() || null,
              goodsValue: payer === 'RECIPIENT' && t.goodsValue && D(t.goodsValue).gt(0) ? D(t.goodsValue) : null,
              payer, recipientName: t.recipientName?.trim() || null, recipientPhone: t.recipientPhone?.trim() || null,
              distanceKm: p.km, price: p.price, commission: Prisma.Decimal.min(commission, p.price),
              estimatedMinutes: p.minutes,
            })),
          },
        },
        include: { trips: true },
      });

      // حجز المبلغ (يرفض العملية إن لم يكف الرصيد). في «حساب الطرف الثاني» لا حجز ولا خصم
      if (reserveTotal.gt(0)) {
        try {
          await this.wallet.applyEntry(tx, companyId, reserveTotal.neg(), 'RESERVE',
            `حجز أجرة ${priced.length > 1 ? `${priced.length} مشاوير` : 'مشوار'}`, { orderId: order.id });
        } catch (e: any) {
          if (e?.response?.message === 'الرصيد غير كافٍ') {
            throw new BadRequestException(`رصيدك لا يكفي. المطلوب ${reserveTotal.toString()} د.ل، تواصل مع الإدارة لشحن المحفظة.`);
          }
          throw e;
        }
        await tx.wallet.update({ where: { userId: companyId }, data: { reserved: { increment: reserveTotal } } });
      }

      // المشاوير المعتادة: نسجل كل مسار وعدد استخدامه
      for (const { t } of priced) {
        const round = (n: number) => Math.round(n * 1000) / 1000;
        const existing = await tx.usualTrip.findFirst({
          where: {
            companyId,
            pickupLat: { gte: round(t.pickup.lat) - 0.0006, lte: round(t.pickup.lat) + 0.0006 },
            pickupLng: { gte: round(t.pickup.lng) - 0.0006, lte: round(t.pickup.lng) + 0.0006 },
            dropLat: { gte: round(t.drop.lat) - 0.0006, lte: round(t.drop.lat) + 0.0006 },
            dropLng: { gte: round(t.drop.lng) - 0.0006, lte: round(t.drop.lng) + 0.0006 },
          },
        });
        if (existing) {
          await tx.usualTrip.update({ where: { id: existing.id }, data: { useCount: { increment: 1 }, lastUsedAt: new Date() } });
        } else {
          await tx.usualTrip.create({
            data: {
              companyId, pickupLat: t.pickup.lat, pickupLng: t.pickup.lng, pickupText: t.pickup.text?.trim() || null,
              dropLat: t.drop.lat, dropLng: t.drop.lng, dropText: t.drop.text?.trim() || null,
              useCount: 1, lastUsedAt: new Date(),
            },
          });
        }
      }
      return { id: order.id, total: total.toString() };
    });
  }

  // ---------- الإلغاء والإرجاع ----------

  /** يلغي مشواراً لم يُسلَّم ويرجع أجرته للشركة. يُستدعى من الشركة أو الأدمن أو نظام التوزيع */
  async cancelTrip(tripId: string, reason: string, allow: (t: { status: TripStatus; order: { companyId: string } }) => boolean, actorId?: string) {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Trip" WHERE "id" = ${tripId} FOR UPDATE`;
      if (rows.length === 0) throw new NotFoundException('المشوار غير موجود');
      const trip = await tx.trip.findUnique({ where: { id: tripId }, include: { order: true } });
      if (TERMINAL.includes(trip.status)) throw new BadRequestException('لا يمكن إلغاء هذا المشوار');
      if (!allow(trip)) throw new ForbiddenException('لا يمكن إلغاء المشوار في هذه المرحلة');

      await tx.trip.update({
        where: { id: tripId },
        data: { status: 'CANCELLED', cancelReason: reason, offeredToId: null, offerExpiresAt: null },
      });
      // المحجوز فقط يُرجع: مشاوير الطرف الثاني أو التي تحملتها هاتلي لا حجز لها
      if (trip.payer === 'SENDER' && !trip.sponsored) {
        await this.wallet.applyEntry(tx, trip.order.companyId, trip.price, 'RELEASE', `إرجاع أجرة مشوار (${reason})`, { orderId: trip.orderId, tripId });
        await tx.wallet.update({ where: { userId: trip.order.companyId }, data: { reserved: { decrement: trip.price } } });
      }
      await this.refreshOrderStatus(tx, trip.orderId);
      if (actorId) await this.audit.log(actorId, 'TRIP_CANCEL', { type: 'Trip', id: tripId }, { reason }, tx);
      if (reason !== 'ألغته الشركة') void this.notifyCompany(tripId, 'تم إلغاء المشوار', `${reason}. أُرجعت الأجرة إلى محفظتك.`);
      return { ok: true };
    });
  }

  /** تحمّل هاتلي أجرة مشوار معيّن: لا يُحمَّل العميل شيئاً، والمندوب يأخذ الأجرة كاملة بلا عمولة */
  async sponsorTrip(tripId: string, adminId: string) {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Trip" WHERE "id" = ${tripId} FOR UPDATE`;
      if (rows.length === 0) throw new NotFoundException('المشوار غير موجود');
      const trip = await tx.trip.findUnique({ where: { id: tripId }, include: { order: true } });
      if (TERMINAL.includes(trip.status)) throw new BadRequestException('لا يمكن تعديل مشوار منتهٍ');
      if (trip.sponsored) throw new BadRequestException('هذا المشوار على حساب هاتلي مسبقاً');
      if (trip.payer === 'SENDER') {
        await this.wallet.applyEntry(tx, trip.order.companyId, trip.price, 'RELEASE', 'التوصيل على حساب هاتلي: إرجاع المبلغ المحجوز', { orderId: trip.orderId, tripId, createdById: adminId });
        await tx.wallet.update({ where: { userId: trip.order.companyId }, data: { reserved: { decrement: trip.price } } });
      }
      await tx.trip.update({ where: { id: tripId }, data: { sponsored: true, sponsoredAt: new Date(), sponsoredById: adminId, commission: 0 } });
      await this.audit.log(adminId, 'TRIP_SPONSOR', { type: 'Trip', id: tripId }, { price: trip.price.toString(), payer: trip.payer }, tx);
      void this.notifyCompany(tripId, 'التوصيل على حساب هاتلي', 'تحملت هاتلي أجرة هذا المشوار.');
      return { ok: true };
    });
  }

  async refreshOrderStatus(tx: Prisma.TransactionClient, orderId: string) {
    const trips = await tx.trip.findMany({ where: { orderId }, select: { status: true } });
    let status: OrderStatus;
    if (trips.every((t) => TERMINAL.includes(t.status))) status = trips.some((t) => t.status === 'DELIVERED') ? 'COMPLETED' : 'CANCELLED';
    else if (trips.every((t) => t.status === 'PENDING' || t.status === 'CANCELLED')) status = 'PENDING';
    else status = 'IN_PROGRESS';
    await tx.order.update({ where: { id: orderId }, data: { status } });
  }

  // ---------- مراحل المشوار عند المندوب ----------

  async accept(driverId: string, tripId: string) {
    return this.prisma.$transaction(async (tx) => {
      const busy = await tx.trip.count({ where: { driverId, status: { in: ACTIVE_TRIP } } });
      if (busy > 0) throw new BadRequestException('عندك مشوار جارٍ، أنهِه أولاً');
      const offered = await tx.trip.findFirst({ where: { id: tripId, status: 'PENDING', offeredToId: driverId, offerExpiresAt: { gt: new Date() } } });
      if (!offered) throw new BadRequestException('انتهت مهلة العرض أو أُسند لمندوب آخر');
      // العرض يخص المجموعة كاملة: يقبلها المندوب كلها أو يرفضها
      const res = await tx.trip.updateMany({
        where: {
          status: 'PENDING', offeredToId: driverId, offerExpiresAt: { gt: new Date() },
          ...(offered.groupId ? { groupId: offered.groupId } : { id: tripId }),
        },
        data: { status: 'HEADING_TO_PICKUP', driverId, acceptedAt: new Date(), offeredToId: null, offerExpiresAt: null },
      });
      if (res.count === 0) throw new BadRequestException('انتهت مهلة العرض أو أُسند لمندوب آخر');
      await this.refreshOrderStatus(tx, offered.orderId);
      void this.notifyCompany(tripId, 'قبل مندوب طلبك', res.count > 1 ? `قبل مندوب ${res.count} طلبات وهو في الطريق إلى نقطة الاستلام.` : 'المندوب في الطريق إلى نقطة الاستلام.');
      return { ok: true, count: res.count };
    });
  }

  async decline(driverId: string, tripId: string) {
    const trip = await this.prisma.trip.findFirst({ where: { id: tripId, status: 'PENDING', offeredToId: driverId } });
    if (!trip) return { ok: true };
    await this.prisma.trip.updateMany({
      where: { status: 'PENDING', offeredToId: driverId, ...(trip.groupId ? { groupId: trip.groupId } : { id: tripId }) },
      data: { offeredToId: null, offerExpiresAt: null, triedDriverIds: { push: driverId } },
    });
    return { ok: true };
  }

  /** يحسب بُعد المندوب عن النقطة. لو كان خارج المسافة المسموحة فلا بد من صورة (لا نمنعه من التسليم) */
  private async checkProof(trip: { pickupLat: number; pickupLng: number; dropLat: number; dropLng: number }, which: 'pickup' | 'drop', lat: number, lng: number, photo?: string) {
    const radius = Number(await this.settings.get('CONFIRM_RADIUS_M')) || 100;
    const [tl, tg] = which === 'pickup' ? [trip.pickupLat, trip.pickupLng] : [trip.dropLat, trip.dropLng];
    const distM = Math.round(distanceMeters(lat, lng, tl, tg));
    if (distM <= radius) return { distM, proofUrl: null as string | null };
    if (!photo) throw new BadRequestException(`PROOF_REQUIRED:${distM}`);
    return { distM, proofUrl: await this.saveProof(photo) };
  }

  private async saveProof(dataUrl: string) {
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!m) throw new BadRequestException('الصورة غير صالحة، صوّر مرة ثانية');
    const buf = Buffer.from(m[1], 'base64');
    if (buf.length > 200 * 1024) throw new BadRequestException('حجم الصورة كبير، صوّر مرة ثانية');
    if (!(buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)) throw new BadRequestException('الصورة غير صالحة، صوّر مرة ثانية');
    const name = `${randomUUID()}.jpg`; // اسم عشوائي لا يمكن تخمينه
    await mkdir(join(UPLOAD_ROOT, 'proofs'), { recursive: true });
    await writeFile(join(UPLOAD_ROOT, 'proofs', name), buf);
    return `/api/uploads/proofs/${name}`;
  }

  async pickup(driverId: string, tripId: string, lat: number, lng: number, photo?: string) {
    const trip = await this.prisma.trip.findFirst({ where: { id: tripId, driverId, status: 'HEADING_TO_PICKUP' } });
    if (!trip) throw new NotFoundException('المشوار غير موجود');
    const proof = await this.checkProof(trip, 'pickup', lat, lng, photo);
    // مشاوير نفس المجموعة المستلَمة من نفس المكان تُستلم دفعة واحدة
    const ids = [tripId];
    if (trip.groupId) {
      const siblings = await this.prisma.trip.findMany({ where: { groupId: trip.groupId, driverId, status: 'HEADING_TO_PICKUP', id: { not: tripId } } });
      for (const s of siblings) {
        if (distanceMeters(trip.pickupLat, trip.pickupLng, s.pickupLat, s.pickupLng) <= GROUP_RADIUS_M) ids.push(s.id);
      }
    }
    await this.prisma.trip.updateMany({ where: { id: { in: ids }, driverId, status: 'HEADING_TO_PICKUP' }, data: { status: 'PICKED_UP', pickedUpAt: new Date(), pickupDistM: proof.distM, pickupProofUrl: proof.proofUrl } });
    // في الطلبات المتعددة نذكر أي مشوار (O1, O2...) تم استلامه
    const total = await this.prisma.trip.count({ where: { orderId: trip.orderId } });
    const rows = await this.prisma.trip.findMany({ where: { id: { in: ids } }, select: { sequence: true }, orderBy: { sequence: 'asc' } });
    const labels = total > 1 ? rows.map((r) => `O${r.sequence}`).join(' و') : null;
    void this.notifyCompany(tripId, labels ? `تم استلام ${labels}` : 'تم استلام الطلب', proof.proofUrl ? 'المندوب في الطريق إلى نقطة التسليم. (التأكيد تم بعيداً عن نقطة الاستلام مع صورة)' : 'المندوب في الطريق إلى نقطة التسليم.');
    return { ok: true, count: ids.length };
  }

  /** التسليم: نفك الحجز، ونحوّل أرباح المندوب والعمولة. مشاوير المجموعة المسلَّمة في نفس المكان تُسلَّم معاً */
  async deliver(driverId: string, tripId: string, lat: number, lng: number, photo?: string) {
    const found = await this.prisma.trip.findFirst({ where: { id: tripId, driverId, status: 'PICKED_UP' } });
    if (!found) throw new NotFoundException('المشوار غير موجود');
    const proof = await this.checkProof(found, 'drop', lat, lng, photo);

    const ids = [tripId];
    if (found.groupId) {
      const siblings = await this.prisma.trip.findMany({ where: { groupId: found.groupId, driverId, status: 'PICKED_UP', id: { not: tripId } } });
      for (const s of siblings) {
        if (distanceMeters(found.dropLat, found.dropLng, s.dropLat, s.dropLng) <= GROUP_RADIUS_M) ids.push(s.id);
      }
    }

    const admin = await this.prisma.user.findFirst({ where: { role: 'ADMIN' }, select: { id: true } });
    return this.prisma.$transaction(async (tx) => {
      let earned = D(0);
      for (const id of ids) {
        const res = await tx.trip.updateMany({ where: { id, driverId, status: 'PICKED_UP' }, data: { status: 'DELIVERED', deliveredAt: new Date(), dropDistM: proof.distM, dropProofUrl: proof.proofUrl, dropConfirmLat: lat, dropConfirmLng: lng } });
        if (res.count === 0) {
          if (id === tripId) throw new BadRequestException('تم تسليم المشوار مسبقاً');
          continue;
        }
        const trip = await tx.trip.findUnique({ where: { id }, include: { order: true } });
        const net = trip.price.minus(trip.commission);
        const reservedFromSender = trip.payer === 'SENDER' && !trip.sponsored;
        if (reservedFromSender) {
          await tx.wallet.update({ where: { userId: trip.order.companyId }, data: { reserved: { decrement: trip.price } } });
        }
        await this.wallet.applyEntry(tx, driverId, net, 'DRIVER_EARNING', trip.sponsored ? 'أرباح مشوار (على حساب هاتلي)' : 'أرباح مشوار', { orderId: trip.orderId, tripId: id });
        if (trip.commission.gt(0) && admin) {
          await this.wallet.applyEntry(tx, admin.id, trip.commission, 'COMMISSION', 'عمولة مشوار', { orderId: trip.orderId, tripId: id });
        }
        // الطرف الثاني يدفع للمندوب نقداً: أجرة التوصيل (إلا لو تحملتها هاتلي) + قيمة البضاعة إن وُجدت.
        // الكل عهدة على المندوب للشركة (منفصلة عن أرباحه). وقيمة البضاعة تُسجَّل مستحقاً للمتجر
        if (trip.payer === 'RECIPIENT') {
          const goods = trip.goodsValue ?? D(0);
          const collect = (trip.sponsored ? D(0) : trip.price).plus(goods);
          if (collect.gt(0)) {
            await tx.trip.update({ where: { id }, data: { cashCollectedAt: new Date() } });
            await tx.cashCustody.create({ data: { driverId, tripId: id, orderId: trip.orderId, amount: collect } });
          }
          if (goods.gt(0)) {
            await tx.duesEntry.create({ data: { companyId: trip.order.companyId, tripId: id, orderId: trip.orderId, kind: 'ACCRUAL', amount: goods, note: 'قيمة بضاعة حصّلها المندوب' } });
          }
        }
        await this.refreshOrderStatus(tx, trip.orderId);
        const inOrder = await tx.trip.count({ where: { orderId: trip.orderId } });
        void this.notifyCompany(id, inOrder > 1 ? `تم تسليم O${trip.sequence}` : 'تم تسليم الطلب', proof.proofUrl ? 'سُلّم الطلب في مكان يبعد عن النقطة المحددة، وتجد صورة التسليم في تفاصيل الطلب.' : 'يمكنك الآن تقييم المندوب.');
        earned = earned.plus(net);
      }
      return { ok: true, earned: earned.toString(), count: ids.length };
    });
  }

  // ---------- التقييم ----------

  async rate(companyId: string, tripId: string, stars: number, comment?: string) {
    const trip = await this.prisma.trip.findFirst({ where: { id: tripId, status: 'DELIVERED', order: { companyId } }, include: { rating: true } });
    if (!trip || !trip.driverId) throw new NotFoundException('المشوار غير موجود أو لم يُسلَّم بعد');
    if (trip.rating) throw new BadRequestException('قيّمت هذا المشوار من قبل');
    await this.prisma.rating.create({ data: { tripId, driverId: trip.driverId, companyId, stars, comment: comment?.trim() || null } });
    return { ok: true };
  }

  // ---------- العرض ----------

  /** إعدادات مدد البحث، لحساب العد التنازلي الذي يراه الزبون */
  dispatchCfg() {
    return this.settings.get('DISPATCH') as Promise<{ totalSeconds: number; adminWindowSeconds: number }>;
  }

  tripView(t: any, withDriverLocation = false, cfg?: { totalSeconds: number; adminWindowSeconds: number }) {
    // الثواني المتبقية من مرحلة البحث الحالية (تُحسب على الخادم لتفادي اختلاف ساعة الجهاز)
    let searchSecondsLeft: number | null = null;
    let searchPhase: 'SEARCH' | 'ADMIN' | null = null;
    if (cfg && t.status === 'PENDING') {
      const now = Date.now();
      if (t.adminAlertAt) {
        searchPhase = 'ADMIN';
        searchSecondsLeft = Math.max(0, Math.ceil((t.adminAlertAt.getTime() + cfg.adminWindowSeconds * 1000 - now) / 1000));
      } else if (t.dispatchStartAt) {
        searchPhase = 'SEARCH';
        searchSecondsLeft = Math.max(0, Math.ceil((t.dispatchStartAt.getTime() + cfg.totalSeconds * 1000 - now) / 1000));
      }
    }
    const driver = t.driver
      ? {
          id: t.driver.id, name: t.driver.name, phone: t.driver.phone, photoUrl: t.driver.photoUrl,
          vehicleType: t.driver.driver?.vehicleType, plateNumber: t.driver.driver?.plateNumber,
          ...(withDriverLocation && ACTIVE_TRIP.includes(t.status)
            ? { lat: t.driver.driver?.lat ?? null, lng: t.driver.driver?.lng ?? null, locationAt: t.driver.driver?.locationUpdatedAt ?? null } : {}),
        }
      : null;
    return {
      id: t.id, sequence: t.sequence, label: `O${t.sequence}`, groupId: t.groupId ?? null, status: t.status,
      pickup: { lat: t.pickupLat, lng: t.pickupLng, text: t.pickupText },
      drop: { lat: t.dropLat, lng: t.dropLng, text: t.dropText },
      notes: t.notes, distanceKm: t.distanceKm?.toString() ?? null, price: t.price.toString(), goodsValue: t.goodsValue?.toString() ?? null,
      payer: t.payer, sponsored: !!t.sponsored, recipientName: t.recipientName ?? null, recipientPhone: t.recipientPhone ?? null,
      estimatedMinutes: t.estimatedMinutes, cancelReason: t.cancelReason,
      adminAlert: !!t.adminAlertAt && t.status === 'PENDING',
      searchPhase, searchSecondsLeft,
      pickupDistM: t.pickupDistM ?? null, pickupProofUrl: t.pickupProofUrl ?? null, dropDistM: t.dropDistM ?? null, dropProofUrl: t.dropProofUrl ?? null,
      dropConfirm: t.dropConfirmLat != null ? { lat: t.dropConfirmLat, lng: t.dropConfirmLng } : null,
      acceptedAt: t.acceptedAt, pickedUpAt: t.pickedUpAt, deliveredAt: t.deliveredAt, createdAt: t.createdAt,
      rating: t.rating ? { stars: t.rating.stars, comment: t.rating.comment } : null,
      driver,
    };
  }

  readonly tripInclude = {
    driver: { select: { id: true, name: true, phone: true, photoUrl: true, driver: true } },
    rating: true,
  } as const;
}
