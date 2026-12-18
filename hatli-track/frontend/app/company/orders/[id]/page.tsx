'use client';

import { use, useState } from 'react';
import { useRouter } from 'next/navigation';
import { OrderLiveView } from '@/components/OrderLive';
import { createPortal } from 'react-dom';
import { CompanyPage } from '@/components/CompanyPage';
import { SearchCountdown } from '@/components/SearchCountdown';
import { Legs, Price, Progress, Route, StatusPill, Stars } from '@/components/trip';
import { MapMarker, MapView, TrackMap, TrackStats } from '@/components/map/lazy';
import { Avatar, ConfirmSheet, Sheet } from '@/components/ui';
import { api, assetUrl } from '@/lib/api';
import { formatDateTime, localPhone } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { ORDER_LABEL } from '@/lib/status';
import { useLiveDrivers } from '@/lib/useLive';
import { useSheetHeight } from '@/lib/useSheetHeight';
import { OrderDetail, TripView } from '@/lib/types';

/** خريطة واحدة لكل مشاوير الطلب: استلام وتسليم كل مشوار (O1, O2...) وسيارة كل مندوب باسمه */
function OrderOverview({ trips }: { trips: TripView[] }) {
  const markers: MapMarker[] = [];
  const seenDrivers = new Set<string>();
  for (const t of trips) {
    if (t.status === 'DELIVERED' || t.status === 'CANCELLED') continue;
    const l = t.label ?? `O${t.sequence}`;
    if (t.status === 'PENDING' || t.status === 'HEADING_TO_PICKUP') markers.push({ id: `p-${t.id}`, lat: t.pickup.lat, lng: t.pickup.lng, kind: 'pickup', label: `${l} استلام` });
    markers.push({ id: `d-${t.id}`, lat: t.drop.lat, lng: t.drop.lng, kind: 'drop', label: `${l} تسليم` });
    const d = t.driver;
    if (d && d.lat != null && d.lng != null && !seenDrivers.has(d.id)) {
      seenDrivers.add(d.id);
      const mine = trips.filter((x) => x.driver?.id === d.id && x.status !== 'DELIVERED' && x.status !== 'CANCELLED').map((x) => x.label ?? `O${x.sequence}`).join(' و');
      markers.push({ id: `car-${d.id}`, lat: d.lat as number, lng: d.lng as number, kind: 'driver', label: `${d.name.split(' ')[0]} · ${mine}` });
    }
  }
  if (markers.length === 0) return null;
  return (
    <section className="card stack">
      <MapView height={320} markers={markers} />
      <p className="small muted">كل مشاوير الطلب على خريطة واحدة. الأخضر استلام، والأصفر تسليم، والأزرق مندوبك.</p>
    </section>
  );
}

function TripBlock({ t, onChange, allowFull, shared = false, label }: { t: TripView; onChange: () => void; allowFull: boolean; shared?: boolean; label?: string }) {
  const [cancelOpen, setCancelOpen] = useState(false);
  const [rateOpen, setRateOpen] = useState(false);
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState('');
  const [probOpen, setProbOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [sent, setSent] = useState(false);
  const [stats, setStats] = useState<TrackStats | null>(null);
  const [full, setFull] = useState(true);
  const activeNow = t.status === 'HEADING_TO_PICKUP' || t.status === 'PICKED_UP';
  const showFull = !shared && allowFull && activeNow && full;
  const { root, sheet } = useSheetHeight(showFull);
  const act = useAction();

  const cancel = async () => {
    const r = await act.run(() => api(`/company/trips/${t.id}/cancel`, { method: 'POST', body: {} }));
    if (r) { setCancelOpen(false); onChange(); }
  };
  const rate = async () => {
    const r = await act.run(() => api(`/company/trips/${t.id}/rating`, { method: 'POST', body: { stars, comment: comment.trim() || undefined } }));
    if (r) { setRateOpen(false); onChange(); }
  };

  const report = async () => {
    if (!reason) return;
    const r = await act.run(() => api(`/company/trips/${t.id}/problem`, { method: 'POST', body: { reason, note: note.trim() || undefined } }));
    if (r) { setProbOpen(false); setSent(true); setReason(''); setNote(''); }
  };

  const near = !!stats && stats.remainingKm < 0.3;
  const stateText = t.status === 'PICKED_UP' ? (near ? 'قريب منك' : 'استلم الطلب وفي الطريق للتسليم') : (near ? 'وصل تقريباً لنقطة الاستلام' : 'في الطريق للاستلام');
  const hasLoc = t.driver?.lat != null && t.driver.lng != null;
  const trackDriver = hasLoc ? { lat: t.driver!.lat as number, lng: t.driver!.lng as number } : null;
  const locAge = t.driver?.locationAt ? Math.max(0, Math.round((Date.now() - new Date(t.driver.locationAt).getTime()) / 1000)) : null;
  const locText = !hasLoc ? '⚠ لم يصل موقع المندوب بعد (قد يكون GPS أو «متاح» مغلقاً عنده)'
    : locAge != null && locAge > 60 ? `⚠ آخر موقع للمندوب قبل ${locAge > 3600 ? 'مدة طويلة' : `${Math.round(locAge / 60)} دقيقة`}`
    : '📡 موقع المندوب مباشر ✓';
  const toward = t.status === 'HEADING_TO_PICKUP' ? 'pickup' as const : 'drop' as const;

  return (
    <section className="card stack">
      {showFull && typeof document !== 'undefined' && createPortal(
        <div className="trip-full" ref={root}>
          <TrackMap mode="customer" height="100%" inset={{ top: 200, bottom: 180 }} label={t.driver?.name} driver={trackDriver} pickup={t.pickup} drop={t.drop} toward={toward} onStats={setStats} />
          <div className="nav-top">
            <div className="row between">
              <StatusPill status={t.status} />
              <button type="button" className="map-round wide" onClick={() => setFull(false)}>التفاصيل</button>
            </div>
            {t.driver && (
              <div className="row">
                <Avatar name={t.driver.name} photoUrl={t.driver.photoUrl} />
                <div style={{ flex: 1 }}>
                  <strong>{t.driver.name}</strong>
                  <div className="small" style={{ fontWeight: 600 }}>{stateText}</div>
                </div>
                {stats && <div className="track-eta"><b className="num">{stats.minutes}</b><span>دقيقة</span></div>}
              </div>
            )}
            <div className="small muted">{locText}</div>
          </div>
          <div className="trip-sheet stack" ref={sheet}>
            <div className="row">
              {t.driver && <a className="btn primary" style={{ flex: 1 }} href={`tel:${t.driver.phone}`}>اتصال بالمندوب</a>}
              <button type="button" className="btn ghost" style={{ flex: 1 }} onClick={() => setProbOpen(true)}>إبلاغ عن مشكلة</button>
            </div>
            <div className="row between small muted"><Legs from={t.pickup.text} to={t.drop.text} /><Price value={t.price} /></div>
          </div>
        </div>,
        document.body,
      )}

      <div className="row between">
        <span className="row">{label && <strong className="ol-chip">{label}</strong>}<StatusPill status={t.status} /></span>
        <Price value={t.price} />
      </div>
      <Route pickup={t.pickup} drop={t.drop} />
      {(t.payer === 'RECIPIENT' || t.sponsored) && (
        <div className="small">{t.sponsored ? '🎁 التوصيل على حساب هاتلي' : <>🤝 التوصيل على حساب الطرف الثاني{t.recipientPhone ? <> · <span dir="ltr" className="num">{t.recipientPhone}</span></> : null}</>}</div>
      )}
      <Progress status={t.status} />

      {!shared && (t.status === 'PENDING' || (activeNow && !showFull)) && (
        <div className="track-card">
          <TrackMap mode="customer" height={300} label={t.driver?.name}
            driver={trackDriver}
            pickup={t.pickup} drop={t.drop} toward={toward} onStats={setStats} />
          {activeNow && allowFull && <button type="button" className="btn ghost" onClick={() => setFull(true)}>عرض الخريطة كاملة</button>}
          {t.status !== 'PENDING' && <p className="small muted">{locText}</p>}
        </div>
      )}

      {t.status === 'PENDING' && (t.searchPhase
        ? <SearchCountdown phase={t.searchPhase} secondsLeft={t.searchSecondsLeft} />
        : <p className="small muted">{t.adminAlert ? 'لم يتوفر مندوب قريب. الإدارة تحاول تعيين مندوب لك الآن.' : 'نبحث عن أقرب مندوب متاح، يستغرق الأمر دقائق قليلة.'}</p>)}
      {t.status === 'CANCELLED' && <p className="small muted">{t.cancelReason}. أُرجعت الأجرة إلى محفظتك.</p>}
      {t.notes && <p className="small muted">وصف الطلب: {t.notes}</p>}

      {t.driver && t.status !== 'CANCELLED' && (() => {
        const active = t.status === 'HEADING_TO_PICKUP' || t.status === 'PICKED_UP';
        const near = !!stats && stats.remainingKm < 0.3;
        const state = t.status === 'DELIVERED' ? 'تم التسليم'
          : t.status === 'PICKED_UP' ? (near ? 'قريب منك' : 'استلم الطلب وفي الطريق للتسليم')
          : (near ? 'وصل تقريباً لنقطة الاستلام' : 'في الطريق للاستلام');
        return (
          <div className="driver-card row">
            <Avatar name={t.driver.name} photoUrl={t.driver.photoUrl} />
            <div style={{ flex: 1 }}>
              <strong>{t.driver.name}</strong>
              <div className="small muted">{t.driver.vehicleType} · {t.driver.plateNumber}</div>
              <div className="small" style={{ fontWeight: 600 }}>{state}</div>
            </div>
            {active && stats && <div className="track-eta"><b className="num">{stats.minutes}</b><span>دقيقة</span></div>}
            <a className="btn sm primary" href={`tel:${t.driver.phone}`} aria-label={`اتصل ${localPhone(t.driver.phone)}`}>اتصال</a>
          </div>
        );
      })()}

      {t.deliveredAt && <div className="small muted">سُلّم في {formatDateTime(t.deliveredAt)}</div>}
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

      {t.status === 'DELIVERED' && (t.rating
        ? <div className="row"><span className="small muted">تقييمك:</span><Stars value={t.rating.stars} /></div>
        : <button className="btn ghost" onClick={() => setRateOpen(true)}>قيّم المندوب</button>)}

      {t.status !== 'PENDING' && t.status !== 'CANCELLED' && (sent
        ? <p className="small muted">وصلنا بلاغك. ستتواصل معك الإدارة قريباً.</p>
        : <button className="btn link" onClick={() => setProbOpen(true)}>واجهتك مشكلة؟ أبلغ عنها</button>)}

      {t.status === 'PENDING' && <button className="btn outline-danger" onClick={() => setCancelOpen(true)}>إلغاء المشوار</button>}

      <ConfirmSheet open={cancelOpen} onClose={() => setCancelOpen(false)} onConfirm={cancel} busy={act.busy} danger
        title="إلغاء المشوار" text="سيُرجع المبلغ المحجوز كاملاً إلى محفظتك." confirmLabel="إلغاء المشوار" />

      <Sheet open={probOpen} onClose={() => setProbOpen(false)} title="الإبلاغ عن مشكلة">
        <p className="small muted">اختر ما يناسب، وستتواصل معك الإدارة لحلها.</p>
        <div className="stack">
          {[['NOT_RECEIVED', 'لم يصل الطلب'], ['DAMAGED', 'تلف أو نقص في الطلب'], ['LATE', 'تأخر كثيراً'], ['DRIVER_BEHAVIOR', 'مشكلة في تعامل المندوب'], ['OTHER', 'مشكلة أخرى']].map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={reason === k} className={`btn ${reason === k ? 'primary' : 'ghost'}`} onClick={() => setReason(k)}>{l}</button>
          ))}
        </div>
        <div className="field">
          <label htmlFor="pn">تفاصيل (اختياري)</label>
          <input id="pn" className="input" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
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
          <label htmlFor="c">تعليق (اختياري)</label>
          <input id="c" className="input" maxLength={300} value={comment} onChange={(e) => setComment(e.target.value)} />
        </div>
        {act.error && <div className="alert">{act.error}</div>}
        <button className="btn primary" disabled={act.busy} onClick={rate}>إرسال التقييم</button>
        <button className="btn ghost" onClick={() => setRateOpen(false)}>إلغاء</button>
      </Sheet>
    </section>
  );
}

function Content({ id }: { id: string }) {
  const { data, error, reload } = useApi<OrderDetail & { notFound?: boolean }>(`/company/orders/${id}`, 4000);
  const live = useLiveDrivers();
  const router = useRouter();
  // موقع المندوب اللحظي (Socket.IO) يتقدم على آخر تحديث دوري
  const withLive = (t: TripView): TripView => {
    const p = live.byTrip[t.id];
    return p && t.driver ? { ...t, driver: { ...t.driver, lat: p.lat, lng: p.lng } } : t;
  };
  if (data && !data.notFound && data.trips.length === 1) {
    return <OrderLiveView trip={withLive(data.trips[0])} reload={reload} onClose={() => router.push('/company/orders')} />;
  }
  return (
    <>
      {error && <div className="alert">{error}</div>}
      {data?.notFound && <div className="empty">الطلب غير موجود</div>}
      {data && !data.notFound && (
        <>
          <div className="row between">
            <strong>{ORDER_LABEL[data.status]}</strong>
            <span className="small muted">{formatDateTime(data.createdAt)}</span>
          </div>
          {data.trips.length > 1
            ? <>
              <OrderOverview trips={data.trips.map(withLive)} />
              {data.trips.map((t) => <TripBlock key={t.id} t={withLive(t)} onChange={reload} allowFull={false} shared label={t.label ?? `O${t.sequence}`} />)}
            </>
            : data.trips.map((t) => <TripBlock key={t.id} t={withLive(t)} onChange={reload} allowFull />)}
          {data.trips.length > 1 && <div className="kv"><span className="k">إجمالي الطلب</span><Price value={data.total} /></div>}
        </>
      )}
    </>
  );
}

export default function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <CompanyPage back="/company/orders" title="تفاصيل الطلب"><Content id={id} /></CompanyPage>;
}
