'use client';

import { useEffect, useRef, useState } from 'react';
import { DriverPage } from '@/components/DriverPage';
import { MapMarker, MapView } from '@/components/map/lazy';
import { PushNudge } from '@/components/PwaCards';
import { Route } from '@/components/trip';
import { Toggle } from '@/components/ui';
import { api } from '@/lib/api';
import { ping } from '@/lib/alert';
import { formatMoney } from '@/lib/format';
import { getPosition, navigateUrl } from '@/lib/geo';
import { useAction, useApi } from '@/lib/hooks';
import { LocationGate } from '@/components/LocationGate';
import { useLocationSharing } from '@/lib/useLocationSharing';
import { DriverHome } from '@/lib/types';

function Offer({ o, onDone }: { o: NonNullable<DriverHome['offer']>; onDone: () => void }) {
  const [left, setLeft] = useState(o.secondsLeft);
  const act = useAction();

  useEffect(() => {
    setLeft(o.secondsLeft);
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [o.id, o.secondsLeft]);

  const accept = async () => { if (await act.run(() => api(`/driver/trips/${o.id}/accept`, { method: 'POST' }))) onDone(); };
  const decline = async () => { await act.run(() => api(`/driver/trips/${o.id}/decline`, { method: 'POST' })); onDone(); };

  return (
    <div className="sheet-backdrop offer-backdrop">
      <div className="sheet stack offer" role="alertdialog" aria-label="طلب جديد">
        <div className="grab" />
        <div className="row between">
          <h2 style={{ fontSize: 22 }}>طلب جديد</h2>
          <span className="timer" aria-label={`${left} ثانية`}>{left}</span>
        </div>
        <div className="countbar"><i style={{ width: `${Math.min(100, (left / 30) * 100)}%` }} /></div>
        <div className="kv"><span className="k">ربحك</span><strong className="num big-gain">{formatMoney(o.net)}</strong></div>
        <Route pickup={o.pickup} drop={o.drop} />
        {o.notes && <div className="note"><b>وصف الطلب:</b> {o.notes}</div>}
        <div className="small muted">
          {o.distanceKm && <>المشوار {o.distanceKm} كم</>}
          {o.minutes ? <> · حوالي {o.minutes} دقيقة</> : null}
          {o.toPickupKm != null && <> · الاستلام يبعد عنك {o.toPickupKm} كم</>}
        </div>
        {act.error && <div className="alert">{act.error}</div>}
        <button className="btn primary big" disabled={act.busy || left === 0} onClick={accept}>قبول</button>
        <button className="btn ghost" disabled={act.busy} onClick={decline}>رفض</button>
      </div>
    </div>
  );
}

function EnableLocation({ onGranted }: { onGranted: (p: { lat: number; lng: number }) => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const ask = async () => {
    setBusy(true); setMsg('');
    try { onGranted(await getPosition()); }
    catch (e) { setMsg((e as Error).message + '. لو GPS الجهاز مغلق، شغّله من شريط الإشعارات أعلى الشاشة.'); }
    finally { setBusy(false); }
  };
  return (
    <div className="alert stack">
      <span>لم يصلنا موقعك بعد، فلن يرى الزبون سيارتك. يظهر الآن خط المشوار بين الاستلام والتسليم.</span>
      {msg && <span className="small">{msg}</span>}
      <button type="button" className="btn primary" disabled={busy} onClick={ask}>{busy ? 'جارٍ تحديد موقعك... قد يستغرق حتى 15 ثانية' : 'تشغيل الموقع الآن'}</button>
    </div>
  );
}

function ActiveTrip({ a, onDone, me, onLocation }: { a: NonNullable<DriverHome['active']>; onDone: () => void; me: { lat: number; lng: number } | null; onLocation: (p: { lat: number; lng: number }) => void }) {
  const act = useAction();
  const [full, setFull] = useState(true);
  const toPickup = a.status === 'HEADING_TO_PICKUP';
  const target = toPickup ? a.pickup : a.drop;

  const confirm = async () => {
    const r = await act.run(async () => {
      const p = await getPosition();
      return api(`/driver/trips/${a.id}/${toPickup ? 'pickup' : 'deliver'}`, { method: 'POST', body: p });
    });
    if (r) onDone();
  };

  const links = (
    <div className="row">
      <a className="btn ghost" style={{ flex: 1 }} href={navigateUrl(target)} target="_blank" rel="noopener noreferrer">ملاحة بالصوت (قوقل)</a>
      <a className="btn ghost" style={{ flex: 1 }} href={`tel:${a.company.phone}`}>اتصال بـ {a.company.name}</a>
    </div>
  );
  const confirmBtn = (
    <button className="btn primary big" disabled={act.busy} onClick={confirm}>
      {act.busy ? 'جارٍ التأكيد...' : toPickup ? 'وصلت واستلمت الطلب' : 'تم التسليم'}
    </button>
  );

  if (full) {
    return (
      <div className="trip-full">
              <MapView height={full ? '100%' : 260} route={me ? { from: me, to: target } : { from: a.pickup, to: a.drop }} markers={[
        { id: 'pickup', lat: a.pickup.lat, lng: a.pickup.lng, kind: 'pickup', label: 'الاستلام' },
        { id: 'drop', lat: a.drop.lat, lng: a.drop.lng, kind: 'drop', label: 'التسليم' },
        ...(me ? [{ id: 'me', lat: me.lat, lng: me.lng, kind: 'me' as const }] : []),
      ] as MapMarker[]} />

        <div className="trip-full-top">
          <span className={`pill ${toPickup ? 's-heading_to_pickup' : 's-picked_up'}`}>{toPickup ? 'توجّه لنقطة الاستلام' : 'توجّه لنقطة التسليم'}</span>
          <strong className="num trip-full-gain">{formatMoney(a.net)}</strong>
          <button type="button" className="map-round wide" onClick={() => setFull(false)}>الرئيسية</button>
        </div>
        <div className="trip-sheet stack">
          <div className="route-one"><i className={`pin ${toPickup ? 'a' : 'b'}`} /><span>{target.text || (toPickup ? 'نقطة الاستلام' : 'نقطة التسليم')}</span></div>
          {!me && <EnableLocation onGranted={onLocation} />}
          {a.notes && <div className="note"><b>وصف الطلب:</b> {a.notes}</div>}
          {links}
          {act.error && <div className="alert">{act.error}</div>}
          {confirmBtn}
          <p className="small muted">يُقبل التأكيد فقط عندما تكون قريباً من النقطة (حسب إعداد الإدارة).</p>
        </div>
      </div>
    );
  }

  return (
    <section className="card trip-card stack reveal">
      <div className="row between">
        <span className={`pill ${toPickup ? 's-heading_to_pickup' : 's-picked_up'}`}>{toPickup ? 'توجّه لنقطة الاستلام' : 'توجّه لنقطة التسليم'}</span>
        <strong className="num">{formatMoney(a.net)}</strong>
      </div>
      <Route pickup={a.pickup} drop={a.drop} />
      <MapView height={full ? '100%' : 260} route={me ? { from: me, to: target } : { from: a.pickup, to: a.drop }} markers={[
        { id: 'pickup', lat: a.pickup.lat, lng: a.pickup.lng, kind: 'pickup', label: 'الاستلام' },
        { id: 'drop', lat: a.drop.lat, lng: a.drop.lng, kind: 'drop', label: 'التسليم' },
        ...(me ? [{ id: 'me', lat: me.lat, lng: me.lng, kind: 'me' as const }] : []),
      ] as MapMarker[]} />
      <button className="btn ghost" onClick={() => setFull(true)}>عرض الخريطة كاملة</button>
      {!me && <EnableLocation onGranted={onLocation} />}
      {a.notes && <div className="note"><b>وصف الطلب:</b> {a.notes}</div>}
      {links}
      {act.error && <div className="alert">{act.error}</div>}
      {confirmBtn}
      <p className="small muted">يُقبل التأكيد فقط عندما تكون قريباً من النقطة (حسب إعداد الإدارة).</p>
    </section>
  );
}

function Content() {
  const { data, error, reload } = useApi<DriverHome>('/driver/home', 3000);
  const act = useAction();
  const sharing = useLocationSharing(!!data?.isAvailable);
  const seenOffer = useRef<string | null>(null);
  // موقع التقطه زر «تشغيل الموقع الآن» حتى يصل أول تحديث من التتبع
  const [manual, setManual] = useState<{ lat: number; lng: number } | null>(null);
  const me = sharing.last ?? manual;
  const onLocation = (p: { lat: number; lng: number }) => {
    setManual(p);
    sharing.restart();
    api('/driver/location', { method: 'POST', body: p }).catch(() => { /* يُعاد تلقائياً */ });
  };

  useEffect(() => {
    const id = data?.offer?.id ?? null;
    if (id && id !== seenOffer.current) ping();
    seenOffer.current = id;
  }, [data?.offer?.id]);

  const setAvailable = async (v: boolean) => {
    await act.run(() => api('/driver/availability', { method: 'POST', body: { available: v } }));
    reload();
  };

  return (
    <>
      {error && <div className="alert">{error}</div>}

      <section className="hero card stack reveal">
        <div className="row between">
          <div><span className="label">أهلاً</span><h1 style={{ fontSize: 22 }}>{data?.name ?? ' '}</h1></div>
          <div className="balance"><span className="label">رصيدك</span><strong className="num">{data ? formatMoney(data.balance) : '—'}</strong></div>
        </div>
        <div className={`avail ${data?.isAvailable ? 'on' : ''}`}>
          <Toggle checked={!!data?.isAvailable} onChange={setAvailable}
            label={data?.isAvailable ? 'أنت متاح لاستقبال الطلبات' : 'أنت غير متاح'}
            hint={data?.isAvailable ? 'أبقِ هذه الصفحة مفتوحة وGPS شغّال' : 'شغّل التوفر لتصلك الطلبات'} />
        </div>
        {data?.isAvailable && sharing.error && <div className="alert">{sharing.error}</div>}
        {act.error && <div className="alert">{act.error}</div>}
        <div className="small muted">مشاوير اليوم: <b className="num">{data?.todayTrips ?? 0}</b></div>
      </section>

      <LocationGate />

      <PushNudge />

      {data?.active && <ActiveTrip a={data.active} onDone={reload} me={me} onLocation={onLocation} />}

      {data && !data.active && !data.offer && data.isAvailable && (
        <div className="card waiting reveal"><i className="radar" aria-hidden="true" /><span>بانتظار طلب قريب منك...</span></div>
      )}

      {data?.offer && !data.active && <Offer o={data.offer} onDone={reload} />}
    </>
  );
}

export default function DriverHomePage() {
  return <DriverPage><Content /></DriverPage>;
}
