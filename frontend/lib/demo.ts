/**
 * وضع الزائر: يرد على نفس مسارات الواجهة ببيانات وهمية في ذاكرة المتصفح فقط.
 * لا يتصل بالخادم ولا بقاعدة البيانات، وتختفي البيانات عند إعادة تحميل الصفحة.
 */
import { ApiError } from './api';
import type { DriverHome, TripView, TripStatus } from './types';

const BENGHAZI = { lat: 32.1167, lng: 20.0667 };
const uid = () => Math.random().toString(36).slice(2, 10);
const clock = () => Date.now();

interface Entry { id: string; type: string; amount: string; balanceAfter: string; note: string | null; createdAt: string }
interface DemoTrip extends TripView { _t0: number; _cancelled?: boolean; _rated?: boolean }
interface DemoOrder { id: string; createdAt: string; trips: DemoTrip[] }

const S = {
  balance: 500,
  entries: [] as Entry[],
  orders: [] as DemoOrder[],
  places: [
    { id: 'p1', name: 'المحل الرئيسي', text: 'شارع جمال عبد الناصر', lat: 32.1167, lng: 20.0667 },
    { id: 'p2', name: 'المخزن', text: 'الصابري', lat: 32.1089, lng: 20.0748 },
  ],
  messages: [{ id: 'm1', title: 'أهلاً بك في هاتلي', body: 'هذه نسخة تجريبية لتتعرف على النظام، كل البيانات وهمية.', createdAt: new Date().toISOString(), read: false }],
  // مندوب
  available: false, offerAt: 0, offer: null as null | { id: string; expires: number },
  active: null as null | { id: string; status: TripStatus; pickedAt?: number },
  history: [] as { id: string; company: string; pickupText: string; dropText: string; net: string; deliveredAt: string; stars: number | null }[],
  driverBalance: 85,
};
S.entries.push({ id: uid(), type: 'TOPUP', amount: '500', balanceAfter: '500', note: 'رصيد تجريبي', createdAt: new Date().toISOString() });
for (let i = 0; i < 3; i++) {
  S.history.push({ id: uid(), company: 'مطبعة النور', pickupText: 'المحل الرئيسي', dropText: 'الفويهات', net: '8', deliveredAt: new Date(clock() - (i + 1) * 3_600_000 * 5).toISOString(), stars: 5 - (i % 2) });
}

const priceFor = (km: number) => (km <= 3 ? 8 : km <= 6 ? 12 : 15);
const dist = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return (2 * 6371 * Math.asin(Math.sqrt(h)) * 1.3);
};

/** يحدّث حالة مشاوير الشركة حسب الزمن ليظهر التتبع الحي */
function tick() {
  const now = clock();
  for (const o of S.orders) {
    for (const t of o.trips) {
      if (t._cancelled || t.status === 'DELIVERED' || t.status === 'CANCELLED') continue;
      const s = (now - t._t0) / 1000;
      const next: TripStatus = s < 5 ? 'PENDING' : s < 14 ? 'HEADING_TO_PICKUP' : s < 24 ? 'PICKED_UP' : 'DELIVERED';
      if (next !== t.status) {
        t.status = next;
        if (next !== 'PENDING' && !t.driver) {
          t.driver = { id: 'd1', name: 'مندوب تجريبي', phone: '218910000000', photoUrl: null, vehicleType: 'دراجة نارية', plateNumber: '123-456' };
          t.acceptedAt = new Date().toISOString();
        }
        if (next === 'DELIVERED') t.deliveredAt = new Date().toISOString();
      }
      if (t.driver && (next === 'HEADING_TO_PICKUP' || next === 'PICKED_UP')) {
        const k = next === 'HEADING_TO_PICKUP' ? Math.min(1, (s - 5) / 9) : Math.min(1, (s - 14) / 10);
        const from = next === 'HEADING_TO_PICKUP' ? { lat: t.pickup.lat + 0.012, lng: t.pickup.lng - 0.01 } : t.pickup;
        const to = next === 'HEADING_TO_PICKUP' ? t.pickup : t.drop;
        t.driver.lat = from.lat + (to.lat - from.lat) * k;
        t.driver.lng = from.lng + (to.lng - from.lng) * k;
      }
    }
  }
}

const orderStatus = (o: DemoOrder) => {
  const ts = o.trips.map((t) => t.status);
  if (ts.every((s) => s === 'DELIVERED' || s === 'CANCELLED')) return ts.includes('DELIVERED') ? 'COMPLETED' : 'CANCELLED';
  if (ts.every((s) => s === 'PENDING' || s === 'CANCELLED')) return 'PENDING';
  return 'IN_PROGRESS';
};
const strip = (t: DemoTrip): TripView => { const { _t0, _cancelled, _rated, ...rest } = t; return rest; };
const orderTotal = (o: DemoOrder) => o.trips.reduce((a, t) => a + Number(t.price), 0);

function driverHome(): DriverHome {
  const now = clock();
  if (S.available && !S.active && !S.offer && now >= S.offerAt) S.offer = { id: uid(), expires: now + 30_000 };
  if (S.offer && S.offer.expires < now) { S.offer = null; S.offerAt = now + 6000; }
  const pickup = { lat: 32.1167, lng: 20.0667, text: 'مطبعة النور — وسط المدينة' };
  const drop = { lat: 32.1042, lng: 20.0821, text: 'شركة الأفق للدعاية' };
  return {
    name: 'مندوب تجريبي', isAvailable: S.available, balance: String(S.driverBalance),
    todayTrips: S.history.filter((h) => new Date(h.deliveredAt).toDateString() === new Date().toDateString()).length,
    active: S.active && { id: S.active.id, label: 'O1', groupId: null, status: S.active.status, notes: 'اتصل عند الوصول', net: '6', company: { name: 'مطبعة النور', phone: '218910000000' }, pickup, drop },
    offer: S.offer && !S.active ? { id: S.offer.id, label: 'O1', groupId: null, notes: '٢٠٠ كرت شخصي + بنر صغير، الدور الثاني، اتصل عند الوصول', net: '6', distanceKm: '3.4', minutes: 14, secondsLeft: Math.round((S.offer.expires - now) / 1000), company: 'مطبعة النور', pickup, drop, toPickupKm: 1.2 } : null,
  };
}

function parse(path: string) { const [p, q] = path.split('?'); return { p, q: new URLSearchParams(q ?? '') }; }

export async function demoApi(path: string, method: string, body: any): Promise<any> {
  await new Promise((r) => setTimeout(r, 120));
  tick();
  const { p } = parse(path);
  let m: RegExpMatchArray | null;

  // ----- مشترك -----
  if (p === '/me/wallet') return { balance: String(S.balance), reserved: '0', debt: '0', entries: [...S.entries].reverse(), nextCursor: null };
  if (p === '/me/profile' || p === '/me/photo') return { ok: true, photoUrl: null };
  if (p === '/me/push/key') return { publicKey: null };
  if (p === '/me/support') return { phone: '0934422309', minTopup: 150 };
  if (p === '/me/messages') return S.messages;
  if (p === '/me/messages/unread-count') return { count: S.messages.filter((x) => !x.read).length };
  if ((m = p.match(/^\/me\/messages\/(.+)\/read$/))) { S.messages.forEach((x) => { if (x.id === m![1]) x.read = true; }); return { ok: true }; }

  // ----- الشركة -----
  if (p === '/company/home') {
    const active = S.orders.flatMap((o) => o.trips.map((t) => ({ ...strip(t), orderId: o.id }))).filter((t) => ['PENDING', 'HEADING_TO_PICKUP', 'PICKED_UP'].includes(t.status));
    return {
      name: 'شركة تجريبية', location: 'وسط مدينة بنغازي', locationPoint: BENGHAZI,
      wallet: { balance: String(S.balance), reserved: '0', debt: '0' }, active,
      usualTrips: [{ id: 'u1', name: null, pinned: true, useCount: 6, pickup: { ...BENGHAZI, text: 'المحل الرئيسي' }, drop: { lat: 32.0961, lng: 20.0902, text: 'الفويهات' } }],
      savedPlacesCount: S.places.length,
    };
  }
  if (p === '/company/quote' || (p === '/company/orders' && method === 'POST')) {
    const trips = body.trips.map((t: any) => { const km = Math.max(0.1, Math.round(dist(t.pickup, t.drop) * 10) / 10); return { km, price: priceFor(km), minutes: Math.max(5, Math.round(km * 3 + 4)), t }; });
    const total = trips.reduce((a: number, x: any) => a + x.price, 0);
    if (p === '/company/quote') return { trips: trips.map((x: any) => ({ km: x.km, price: String(x.price), minutes: x.minutes })), total: String(total) };
    if (total > S.balance) throw new ApiError(400, `رصيدك لا يكفي. المطلوب ${total} د.ل`);
    const order: DemoOrder = {
      id: uid(), createdAt: new Date().toISOString(),
      trips: trips.map((x: any, i: number): DemoTrip => ({
        id: uid(), sequence: i + 1, status: 'PENDING', pickup: x.t.pickup, drop: x.t.drop, notes: x.t.notes ?? null, distanceKm: String(x.km),
        price: String(x.price), estimatedMinutes: x.minutes, cancelReason: null, adminAlert: false, acceptedAt: null, pickedUpAt: null,
        deliveredAt: null, createdAt: new Date().toISOString(), rating: null, driver: null, _t0: clock(),
      })),
    };
    S.orders.unshift(order);
    S.balance -= total;
    S.entries.push({ id: uid(), type: 'RESERVE', amount: `-${total}`, balanceAfter: String(S.balance), note: 'حجز أجرة مشوار', createdAt: new Date().toISOString() });
    return { id: order.id, total: String(total) };
  }
  if (p === '/company/orders' && method === 'GET') {
    return { nextCursor: null, items: S.orders.map((o) => ({ id: o.id, status: orderStatus(o), total: String(orderTotal(o)), createdAt: o.createdAt, trips: o.trips.map((t) => ({ status: t.status, pickupText: t.pickup.text ?? null, dropText: t.drop.text ?? null, price: t.price })) })) };
  }
  if ((m = p.match(/^\/company\/orders\/(.+)$/))) {
    const o = S.orders.find((x) => x.id === m![1]);
    return o ? { id: o.id, status: orderStatus(o), total: String(orderTotal(o)), createdAt: o.createdAt, trips: o.trips.map(strip) } : { notFound: true };
  }
  if ((m = p.match(/^\/company\/trips\/(.+)\/cancel$/))) {
    for (const o of S.orders) for (const t of o.trips) if (t.id === m[1] && t.status === 'PENDING') {
      t.status = 'CANCELLED'; t._cancelled = true; t.cancelReason = 'ألغته الشركة';
      S.balance += Number(t.price);
      S.entries.push({ id: uid(), type: 'RELEASE', amount: t.price, balanceAfter: String(S.balance), note: 'إرجاع أجرة مشوار (ألغته الشركة)', createdAt: new Date().toISOString() });
    }
    return { ok: true };
  }
  if (/^\/company\/trips\/(.+)\/problem$/.test(p)) return { ok: true };
  if ((m = p.match(/^\/company\/trips\/(.+)\/rating$/))) {
    for (const o of S.orders) for (const t of o.trips) if (t.id === m[1]) t.rating = { stars: body.stars, comment: body.comment ?? null };
    return { ok: true };
  }
  if (p === '/company/known-places') return [];
  if (p === '/company/places' && method === 'GET') return S.places;
  if (p === '/company/places' && method === 'POST') { const pl = { id: uid(), name: body.name, text: body.text ?? null, lat: body.lat, lng: body.lng }; S.places.unshift(pl as any); return pl; }
  if ((m = p.match(/^\/company\/places\/(.+)$/)) && method === 'DELETE') { S.places = S.places.filter((x) => x.id !== m![1]); return { ok: true }; }

  // ----- المندوب -----
  if (p === '/driver/home') return driverHome();
  if (p === '/driver/availability') { S.available = !!body.available; if (S.available) S.offerAt = clock() + 5000; else S.offer = null; return { isAvailable: S.available }; }
  if (p === '/driver/location') return { ok: true };
  if (/^\/driver\/trips\/.+\/accept$/.test(p)) { if (S.offer) { S.active = { id: S.offer.id, status: 'HEADING_TO_PICKUP' }; S.offer = null; } return { ok: true }; }
  if (/^\/driver\/trips\/.+\/decline$/.test(p)) { S.offer = null; S.offerAt = clock() + 6000; return { ok: true }; }
  if (/^\/driver\/trips\/.+\/pickup$/.test(p)) { if (S.active) S.active.status = 'PICKED_UP'; return { ok: true }; }
  if (/^\/driver\/trips\/.+\/deliver$/.test(p)) {
    if (S.active) {
      S.driverBalance += 6;
      S.history.unshift({ id: S.active.id, company: 'مطبعة النور', pickupText: 'مطبعة النور — وسط المدينة', dropText: 'شركة الأفق للدعاية', net: '6', deliveredAt: new Date().toISOString(), stars: null });
      S.active = null; S.offerAt = clock() + 8000;
    }
    return { ok: true, earned: '6' };
  }
  if (p === '/driver/history') return S.history;
  if (p === '/driver/stats') {
    const week = Array.from({ length: 7 }, (_, i) => ({ day: new Date(clock() - (6 - i) * 86_400_000).toISOString().slice(0, 10), amount: [18, 30, 12, 42, 24, 36, 6 * S.history.length % 40][i] }));
    return { balance: String(S.driverBalance), earnings: { today: '24', week: '162', month: '610' }, totalTrips: 58 + S.history.length, workDays30: 19, rating: { avg: 4.8, count: 31 }, week };
  }

  throw new ApiError(404, 'غير متاح في النسخة التجريبية');
}
