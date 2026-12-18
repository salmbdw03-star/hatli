'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { SearchCountdown } from '@/components/SearchCountdown';
import { TrackMap, TrackStats } from '@/components/map/lazy';
import { Legs, Price, Stars } from '@/components/trip';
import { Avatar, ConfirmSheet, Sheet } from '@/components/ui';
import { api, assetUrl } from '@/lib/api';
import { formatDateTime, localPhone } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { useLiveDrivers } from '@/lib/useLive';
import { OrderDetail, TripView } from '@/lib/types';

/**
 * شاشة تتبع الطلب (مشوار واحد): خريطة واحدة ثابتة طوال حياة الطلب، وكل التغييرات داخل بطاقة سفلية متحركة.
 * لا تنقّل بين صفحات ولا إعادة إنشاء للخريطة بين المراحل (الخريطة تُنشأ مرة واحدة وتبقى).
 */
type Phase = 'search' | 'accepted' | 'toPickup' | 'atPickup' | 'inDelivery' | 'toDrop' | 'done' | 'cancelled';
const STEPS: Phase[] = ['search', 'accepted', 'toPickup', 'atPickup', 'inDelivery', 'toDrop', 'done'];

function phaseOf(t: TripView, stats: TrackStats | null, now: number): Phase {
  const near = !!stats && stats.remainingKm < 0.15;
  const since = (iso: string | null) => (iso ? now - new Date(iso).getTime() : Infinity);
  if (t.status === 'PENDING') return 'search';
  if (t.status === 'CANCELLED') return 'cancelled';
  if (t.status === 'DELIVERED') return 'done';
  if (t.status === 'HEADING_TO_PICKUP') return near ? 'atPickup' : since(t.acceptedAt) < 25000 ? 'accepted' : 'toPickup';
  return since(t.pickedUpAt) < 25000 ? 'inDelivery' : 'toDrop';
}

function textOf(p: Phase, t: TripView, near: boolean): { title: string; sub: string } {
  const first = t.driver?.name.split(' ')[0] ?? 'المندوب';
  switch (p) {
    case 'search': return { title: 'جاري البحث عن مندوب قريب منك', sub: 'نختار لك أقرب مندوب متاح، يمكنك متابعة الخريطة.' };
    case 'accepted': return { title: 'تم قبول طلبك', sub: `${first} قبل الطلب وسيتحرك نحو موقع الاستلام.` };
    case 'toPickup': return { title: 'المندوب في طريقه إلى موقع الاستلام', sub: 'تابع موقعه مباشرة على الخريطة.' };
    case 'atPickup': return { title: 'المندوب وصل إلى موقع الاستلام', sub: 'جهّز الطلب وسلّمه للمندوب.' };
    case 'inDelivery': return { title: 'الطلب قيد التوصيل', sub: 'استلم المندوب الطلب وبدأ التوصيل.' };
    case 'toDrop': return near ? { title: 'المندوب قريب من موقع التسليم', sub: 'سيصل خلال لحظات.' } : { title: 'المندوب في طريقه إلى موقع التسليم', sub: 'تابع موقعه مباشرة على الخريطة.' };
    case 'done': return { title: 'تم تسليم الطلب بنجاح', sub: t.deliveredAt ? `سُلّم في ${formatDateTime(t.deliveredAt)}` : '' };
    default: return { title: 'تم إلغاء الطلب', sub: t.cancelReason ? `${t.cancelReason}. أُرجعت الأجرة إلى محفظتك.` : 'أُرجعت الأجرة إلى محفظتك.' };
  }
}

export function OrderLiveView({ trip, reload, onClose }: { trip: TripView; reload: () => void; onClose: () => void }) {
  const t = trip;
  const [stats, setStats] = useState<TrackStats | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState(false); // تفاصيل الطلب
  const [cancelOpen, setCancelOpen] = useState(false);
  const [rateOpen, setRateOpen] = useState(false);
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState('');
  const [probOpen, setProbOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [sent, setSent] = useState(false);
  const act = useAction();

  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 4000); return () => clearInterval(i); }, []);
  // لا يتحرك سكرول الصفحة خلف الشاشة
  useEffect(() => { const o = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = o; }; }, []);

  // كائنات ثابتة حتى لا تُعاد تهيئة الخريطة أو الكاميرا مع كل تحديث للبيانات
  const pickup = useMemo(() => ({ lat: t.pickup.lat, lng: t.pickup.lng }), [t.pickup.lat, t.pickup.lng]);
  const drop = useMemo(() => ({ lat: t.drop.lat, lng: t.drop.lng }), [t.drop.lat, t.drop.lng]);
  const dLat = t.driver?.lat ?? null;
  const dLng = t.driver?.lng ?? null;
  const driver = useMemo(() => (dLat != null && dLng != null ? { lat: dLat, lng: dLng } : null), [dLat, dLng]);
  const toward = t.status === 'HEADING_TO_PICKUP' ? 'pickup' as const : 'drop' as const;

  const near = !!stats && stats.remainingKm < 0.15;
  const phase = phaseOf(t, stats, now);
  const { title, sub } = textOf(phase, t, near);
  const stepIdx = Math.max(0, STEPS.indexOf(phase));
  const active = t.status === 'HEADING_TO_PICKUP' || t.status === 'PICKED_UP';

  const cancel = async () => {
    const r = await act.run(() => api(`/company/trips/${t.id}/cancel`, { method: 'POST', body: {} }));
    if (r) { setCancelOpen(false); reload(); }
  };
  const rate = async () => {
    const r = await act.run(() => api(`/company/trips/${t.id}/rating`, { method: 'POST', body: { stars, comment: comment.trim() || undefined } }));
    if (r) { setRateOpen(false); reload(); }
  };
  const report = async () => {
    if (!reason) return;
    const r = await act.run(() => api(`/company/trips/${t.id}/problem`, { method: 'POST', body: { reason, note: note.trim() || undefined } }));
    if (r) { setProbOpen(false); setSent(true); setReason(''); setNote(''); }
  };

  const node = (
    <div className="ol-screen">
      <div className="ol-map">
        <TrackMap mode="customer" height="100%" inset={{ top: 110, bottom: 340 }} label={t.driver?.name} driver={driver} pickup={pickup} drop={drop} toward={toward} onStats={setStats} />
      </div>

      <div className="ol-top">
        <button type="button" className="map-round" onClick={onClose} aria-label="رجوع">→</button>
        <span className={`ol-pill ${phase}`}>{phase === 'search' ? 'قيد البحث' : phase === 'done' ? 'تم التسليم' : phase === 'cancelled' ? 'ملغي' : 'مباشر'}</span>
      </div>

      <div className="ol-sheet" role="region" aria-live="polite">
        <div className="ol-grab" aria-hidden />
        <div className="ol-swap" key={phase}>
          <div className="ol-head">
            {phase === 'search' && <span className="ol-radar" aria-hidden><i /><i /><i /></span>}
            {phase !== 'search' && <span className={`ol-badge ${phase}`} aria-hidden>{phase === 'done' ? '✓' : phase === 'cancelled' ? '✕' : '●'}</span>}
            <div style={{ flex: 1 }}>
              <strong className="ol-title">{title}</strong>
              {sub && <div className="small muted">{sub}</div>}
            </div>
            {active && stats && <div className="track-eta"><b className="num">{stats.minutes}</b><span>دقيقة</span></div>}
          </div>

          {phase === 'search' && (t.searchPhase
            ? <SearchCountdown phase={t.searchPhase} secondsLeft={t.searchSecondsLeft} />
            : t.adminAlert ? <p className="small muted">لم يتوفر مندوب قريب. الإدارة تحاول تعيين مندوب لك الآن.</p> : null)}
        </div>

        {phase !== 'cancelled' && (
          <ol className="ol-steps" aria-label="مراحل الطلب">
            {STEPS.map((s, i) => <li key={s} className={i < stepIdx ? 'done' : i === stepIdx ? 'now' : ''} />)}
          </ol>
        )}

        {t.driver && t.status !== 'CANCELLED' && (
          <div className="driver-card row">
            <Avatar name={t.driver.name} photoUrl={t.driver.photoUrl} />
            <div style={{ flex: 1 }}>
              <strong>{t.driver.name}</strong>
              <div className="small muted">{t.driver.vehicleType} · {t.driver.plateNumber}</div>
            </div>
            {t.status !== 'DELIVERED' && <a className="btn sm primary" href={`tel:${t.driver.phone}`} aria-label={`اتصل ${localPhone(t.driver.phone)}`}>اتصال</a>}
          </div>
        )}

        <button type="button" className="ol-more" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="row" style={{ flex: 1, minWidth: 0 }}><Legs from={t.pickup.text} to={t.drop.text} /></span>
          <Price value={t.price} />
          <span aria-hidden>{open ? '▾' : '▴'}</span>
        </button>

        {open && (
          <div className="stack ol-details">
            {(t.payer === 'RECIPIENT' || t.sponsored) && (
              <div className="small">{t.sponsored ? '🎁 التوصيل على حساب هاتلي' : <>🤝 التوصيل على حساب الطرف الثاني{t.recipientPhone ? <> · <span dir="ltr">{t.recipientPhone}</span></> : null}</>}</div>
            )}
            {t.notes && <p className="small muted">وصف الطلب: {t.notes}</p>}
            {t.dropProofUrl && (
              <div className="proof-card">
                <div className="small"><b>📍 سُلّم في مكان يبعد حوالي {(t.dropDistM ?? 0) >= 1000 ? `${((t.dropDistM ?? 0) / 1000).toFixed(1)} كم` : `${t.dropDistM} متر`} عن النقطة المحددة</b>، وهذه صورة التسليم:</div>
                <a href={assetUrl(t.dropProofUrl) ?? '#'} target="_blank" rel="noopener noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={assetUrl(t.dropProofUrl) ?? ''} alt="صورة التسليم" className="proof-preview" />
                </a>
                {t.dropConfirm && <a className="small" href={`https://www.google.com/maps?q=${t.dropConfirm.lat},${t.dropConfirm.lng}`} target="_blank" rel="noopener noreferrer">عرض مكان التسليم الفعلي على الخريطة</a>}
              </div>
            )}
            {t.status !== 'PENDING' && t.status !== 'CANCELLED' && (sent
              ? <p className="small muted">وصلنا بلاغك. ستتواصل معك الإدارة قريباً.</p>
              : <button className="btn link" onClick={() => setProbOpen(true)}>واجهتك مشكلة؟ أبلغ عنها</button>)}
          </div>
        )}

        {t.status === 'DELIVERED' && (t.rating
          ? <div className="row"><span className="small muted">تقييمك:</span><Stars value={t.rating.stars} /></div>
          : <button className="btn primary" onClick={() => setRateOpen(true)}>قيّم المندوب</button>)}
        {t.status === 'PENDING' && <button className="btn outline-danger" onClick={() => setCancelOpen(true)}>إلغاء المشوار</button>}
        {(t.status === 'DELIVERED' || t.status === 'CANCELLED') && <button className="btn ghost" onClick={onClose}>إغلاق</button>}
      </div>

      <ConfirmSheet open={cancelOpen} onClose={() => setCancelOpen(false)} onConfirm={cancel} busy={act.busy} danger
        title="إلغاء المشوار" text="سيُرجع المبلغ المحجوز كاملاً إلى محفظتك." confirmLabel="إلغاء المشوار" />

      <Sheet open={probOpen} onClose={() => setProbOpen(false)} title="الإبلاغ عن مشكلة">
        <p className="small muted">اختر ما يناسب، وستتواصل معك الإدارة لحلها.</p>
        <div className="stack">
          {[['NOT_RECEIVED', 'لم يصل الطلب'], ['DAMAGED', 'تلف أو نقص في الطلب'], ['LATE', 'تأخر كثيراً'], ['DRIVER_BEHAVIOR', 'مشكلة في تعامل المندوب'], ['OTHER', 'أخرى']].map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={reason === k} className={`btn ${reason === k ? 'primary' : 'ghost'}`} onClick={() => setReason(k)}>{l}</button>
          ))}
        </div>
        <div className="field">
          <label htmlFor="olpn">تفاصيل (اختياري)</label>
          <input id="olpn" className="input" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        {act.error && <div className="alert">{act.error}</div>}
        <button className="btn primary" disabled={act.busy || !reason} onClick={report}>إرسال البلاغ</button>
        <button className="btn ghost" onClick={() => setProbOpen(false)}>إغلاق</button>
      </Sheet>

      <Sheet open={rateOpen} onClose={() => setRateOpen(false)} title="قيّم المندوب">
        <div className="star-pick" role="radiogroup" aria-label="التقييم">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} role="radio" aria-checked={stars === n} className={n <= stars ? 'on' : ''} onClick={() => setStars(n)}>★</button>
          ))}
        </div>
        <div className="field">
          <label htmlFor="olc">تعليق (اختياري)</label>
          <input id="olc" className="input" maxLength={300} value={comment} onChange={(e) => setComment(e.target.value)} />
        </div>
        {act.error && <div className="alert">{act.error}</div>}
        <button className="btn primary" disabled={act.busy} onClick={rate}>إرسال التقييم</button>
        <button className="btn ghost" onClick={() => setRateOpen(false)}>إلغاء</button>
      </Sheet>
    </div>
  );
  return typeof document === 'undefined' ? null : createPortal(node, document.body);
}

/** يجلب الطلب ويعرضه بنفس الشاشة (يُستعمل مباشرة بعد تأكيد الطلب بدون الانتقال لصفحة أخرى) */
export function OrderLive({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, reload } = useApi<OrderDetail & { notFound?: boolean }>(`/company/orders/${id}`, 4000);
  const live = useLiveDrivers();
  const t = data?.trips[0];
  if (!t) return <div className="ol-screen"><div className="ol-boot">جاري تجهيز طلبك…</div></div>;
  const p = live.byTrip[t.id];
  const trip = p && t.driver ? { ...t, driver: { ...t.driver, lat: p.lat, lng: p.lng } } : t;
  return <OrderLiveView trip={trip} reload={reload} onClose={onClose} />;
}
