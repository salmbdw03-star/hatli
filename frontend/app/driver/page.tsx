'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DriverPage } from '@/components/DriverPage';
import { MapMarker, MapView, TrackMap, TrackStats } from '@/components/map/lazy';
import { InstallCard } from '@/components/PwaCards';
import { Route } from '@/components/trip';
import { Sheet, Toggle } from '@/components/ui';
import { resizeToProof } from '@/lib/image';
import { api } from '@/lib/api';
import { ping } from '@/lib/alert';
import { formatMoney } from '@/lib/format';
import { getPosition, navigateUrl } from '@/lib/geo';
import { haversineKm } from '@/lib/route';
import { useAction, useApi } from '@/lib/hooks';
import { ContactSupport } from '@/components/ContactSupport';
import { LocationGate } from '@/components/LocationGate';
import { useSheetHeight } from '@/lib/useSheetHeight';
import { useLocationSharing } from '@/lib/useLocationSharing';
import { DriverActiveTrip, DriverHome, DriverOfferTrip } from '@/lib/types';
import { nextStop, Stop } from '@/lib/stops';

function Offer({ o, group, onDone }: { o: DriverOfferTrip; group: DriverOfferTrip[]; onDone: () => void }) {
  const [left, setLeft] = useState(o.secondsLeft);
  const act = useAction();
  const [gone, setGone] = useState(false);

  useEffect(() => {
    setLeft(o.secondsLeft);
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [o.id, o.secondsLeft]);

  const accept = async () => { if (await act.run(() => api(`/driver/trips/${o.id}/accept`, { method: 'POST' }))) { setGone(true); onDone(); } };
  const decline = async () => { await act.run(() => api(`/driver/trips/${o.id}/decline`, { method: 'POST' })); setGone(true); onDone(); };
  if (gone) return null;

  return (
    <div className="sheet-backdrop offer-backdrop">
      <div className="sheet stack offer" role="alertdialog" aria-label="طلب جديد">
        <div className="grab" />
        <div className="row between">
          <h2 style={{ fontSize: 22 }}>طلب جديد</h2>
          <span className="timer" aria-label={`${left} ثانية`}>{left}</span>
        </div>
        <div className="countbar"><i style={{ width: `${Math.min(100, (left / 30) * 100)}%` }} /></div>
        <div className="kv"><span className="k">{group.length > 1 ? `ربحك من ${group.length} طلبات` : 'ربحك'}</span><strong className="num big-gain">{formatMoney(group.reduce((a, t) => a + Number(t.net), 0).toFixed(3))}</strong></div>
        {group.length > 1
          ? group.map((t) => (
            <div key={t.id} className="stack" style={{ gap: 6 }}>
              <div className="row"><strong className="pill">{t.label}</strong><span className="small muted">ربح {formatMoney(t.net)}</span></div>
              <Route pickup={t.pickup} drop={t.drop} />
              {t.notes && <div className="note"><b>وصف الطلب:</b> {t.notes}</div>}
            </div>
          ))
          : <>
            <Route pickup={o.pickup} drop={o.drop} />
            {o.notes && <div className="note"><b>وصف الطلب:</b> {o.notes}</div>}
          </>}
        {group.some((t) => t.collect) && <div className="note">💵 تستلم من المستلم نقداً عند التسليم ({formatMoney(group.reduce((a, t) => a + Number(t.collect ?? 0), 0))}).</div>}
        <div className="small muted">
          {group.length === 1 && o.distanceKm && <>المشوار {o.distanceKm} كم</>}
          {group.length === 1 && o.minutes ? <> · حوالي {o.minutes} دقيقة</> : null}
          {o.toPickupKm != null && <> · الاستلام يبعد عنك {o.toPickupKm} كم</>}
        </div>
        {act.error && <div className="alert">{act.error}</div>}
        <button className="btn primary big" disabled={act.busy || left === 0} onClick={accept}>{group.length > 1 ? 'قبول الكل' : 'قبول'}</button>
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

function LocStatus({ shareOn, error, sentAt, hasFix, quiet = false }: { shareOn: boolean; error: string; sentAt: number | null; hasFix: boolean; quiet?: boolean }) {
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 2000); return () => clearInterval(i); }, []);
  const age = sentAt ? Math.round((Date.now() - sentAt) / 1000) : null;
  let text = '📡 موقعك يُرسل للزبون ✓'; let bad = false;
  if (!shareOn) { text = '⚠ التتبع متوقف: فعّل «متاح» حتى يرى الزبون سيارتك'; bad = true; }
  else if (error) { text = `⚠ ${error}`; bad = true; }
  else if (!hasFix) { text = '⚠ لم يصل موقع GPS بعد، تأكد من تشغيل الموقع'; bad = true; }
  else if (age == null) { text = '⏳ جارٍ إرسال أول موقع...'; }
  else if (age > 30) { text = `⚠ آخر إرسال قبل ${age} ثانية`; bad = true; }
  if (quiet && !bad) return null; // الشاشة المضغوطة: لا نشغل مساحة إلا لو في مشكلة
  return <div className={`small ${bad ? 'danger-text' : 'muted'}`}>{text}</div>;
}

/** قائمة مشاوير الطلب O1, O2... وحالة كل واحد، والمحطة الحالية مظللة */
function OList({ all, stop }: { all: DriverActiveTrip[]; stop: Stop }) {
  if (all.length < 2) return null;
  return (
    <div className="olist">
      {all.map((t) => {
        const picked = t.status === 'PICKED_UP';
        return (
          <div key={t.id} className={`orow ${stop.trips.some((x) => x.id === t.id) ? 'now' : ''} ${picked && stop.kind === 'pickup' ? 'done' : ''}`}>
            <span className="ol">{t.label}</span>
            <div className="ot">
              <span>📍 من {t.pickup.text || 'الاستلام'}</span>
              <span>📍 إلى {t.drop.text || 'التسليم'}</span>
            </div>
            <span className="os">{picked ? 'تم الاستلام ✓' : 'بانتظار الاستلام'}</span>
          </div>
        );
      })}
    </div>
  );
}

function ActiveTrip({ stop, all, onDone, me, onLocation, loc, radius }: { stop: Stop; all: DriverActiveTrip[]; onDone: () => void; loc: { shareOn: boolean; error: string; sentAt: number | null }; radius: number; me: { lat: number; lng: number; heading?: number | null } | null; onLocation: (p: { lat: number; lng: number }) => void }) {
  const act = useAction();
  const [full, setFull] = useState(true);
  const [more, setMore] = useState(false); // تفاصيل الكرت السفلي (مخفية افتراضياً حتى لا تغطي الخريطة)
  const [stats, setStats] = useState<TrackStats | null>(null);
  const { root, sheet } = useSheetHeight(full);
  const a = stop.trips[0];
  const toPickup = stop.kind === 'pickup';
  const target = stop.target;
  const multi = all.length > 1;
  const labels = stop.trips.map((t) => t.label).join(' و ');
  const mapPickup = toPickup ? target : a.pickup;
  const mapDrop = toPickup ? a.drop : target;
  const net = stop.trips.reduce((x, t) => x + Number(t.net), 0).toFixed(3);
  const notes = stop.trips.filter((t) => t.notes);
  const notesView = notes.map((t) => <div key={t.id} className="note"><b>وصف الطلب{multi ? ` ${t.label}` : ''}:</b> {t.notes}</div>);
  const collectTrips = stop.trips.filter((t) => t.collect);
  const collectTotal = collectTrips.reduce((x, t) => x + Number(t.collect), 0);
  const stageText = (toPickup ? 'توجّه لنقطة الاستلام' : 'توجّه لنقطة التسليم') + (multi ? ` · ${labels}` : '');
  const verb = toPickup ? 'استلمت' : 'سلّمت';
  const btnText = toPickup
    ? (stop.trips.length > 1 ? `✓ استلمت الكل (${labels}) · تأكيد` : multi ? `✓ استلمت ${labels} · تأكيد` : '✓ استلمت الطلب · تأكيد')
    : collectTotal > 0 ? `✓ سلّمت واستلمت ${formatMoney(collectTotal)} · تأكيد`
    : (stop.trips.length > 1 ? `✓ سلّمت الكل (${labels}) · تأكيد` : multi ? `✓ سلّمت ${labels} · تأكيد` : '✓ سلّمت الطلب · تأكيد');
  const askText = toPickup ? 'بعد ما تستلم الطلب من الزبون اضغط «تأكيد»' : collectTotal > 0 ? 'بعد ما تسلّم الطلب وتقبض المبلغ من المستلم اضغط «تأكيد»' : 'بعد ما تسلّم الطلب للمستلم اضغط «تأكيد»';

  // الزر ظاهر دائماً. لو كان المندوب بعيداً عن النقطة المحددة نطلب صورة واحدة للطلبية (التسليم قد يتم في مكان غير النقطة)
  const distNow = me ? Math.round(haversineKm(me, target) * 1000) : null;
  const far = distNow != null && distNow > radius;
  const [proofFor, setProofFor] = useState<number | null>(null); // بُعد المندوب (متر) عند فتح نافذة التصوير
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoErr, setPhotoErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const send = async (withPhoto?: string) => {
    const r = await act.run(async () => {
      const p = await getPosition();
      try {
        return await api(`/driver/trips/${a.id}/${toPickup ? 'pickup' : 'deliver'}`, { method: 'POST', body: withPhoto ? { ...p, photo: withPhoto } : p });
      } catch (e) {
        const m = e instanceof Error ? e.message : '';
        if (m.startsWith('PROOF_REQUIRED')) { setProofFor(Number(m.split(':')[1]) || radius + 1); return 'PROOF' as const; }
        throw e;
      }
    });
    if (r === 'PROOF') return;
    if (r) { setProofFor(null); setPhoto(null); onDone(); }
  };
  const confirm = async () => {
    if (far) { setPhoto(null); setPhotoErr(''); setProofFor(distNow); return; }
    await send();
  };
  const pickPhoto = async (f?: File | null) => {
    if (!f) return;
    setPhotoErr('');
    try { setPhoto(await resizeToProof(f)); } catch (e) { setPhotoErr(e instanceof Error ? e.message : 'تعذر قراءة الصورة'); }
  };
  const farLabel = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} كم` : `${Math.round(m)} متر`);

  const links = (
    <div className="row">
      <a className="btn ghost" style={{ flex: 1 }} href={navigateUrl(target)} target="_blank" rel="noopener noreferrer">ملاحة بالصوت (قوقل)</a>
      <a className="btn ghost" style={{ flex: 1 }} href={`tel:${a.company.phone}`}>اتصال بـ {a.company.name}</a>
    </div>
  );
  const confirmBtn = (
    <div className="confirm-block">
      <p className="confirm-ask">{askText}</p>
      {far && <p className="confirm-far">📍 أنت بعيد عن النقطة المحددة بحوالي <b>{farLabel(distNow as number)}</b>. لو {verb} في مكان ثاني عادي، اضغط «تأكيد» وصوّر الطلبية.</p>}
      <button className="btn primary big" disabled={act.busy} onClick={confirm}>
        {act.busy && proofFor == null ? 'جارٍ التأكيد...' : btnText}
      </button>
    </div>
  );
  const proofSheet = proofFor != null && createPortal(
    <Sheet open onClose={() => { if (!act.busy) setProofFor(null); }} title="📷 صوّر الطلبية">
      <p className="proof-why">
        أنت بعيد عن النقطة المحددة بحوالي <b>{farLabel(proofFor)}</b>. ما في مشكلة لو {verb} في مكان ثاني، لكن نحتاج <b>صورة وحدة</b> للطلبية {toPickup ? 'معاك' : 'مع المستلم أو في مكان التسليم'}. الصورة تحمي حقك لو صار أي خلاف.
      </p>
      <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void pickPhoto(e.target.files?.[0]); e.target.value = ''; }} />
      {photo ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="proof-preview" src={photo} alt="صورة الطلبية" />
          {act.error && <div className="alert">{act.error}</div>}
          <button className="btn primary big" disabled={act.busy} onClick={() => void send(photo)}>{act.busy ? 'جارٍ التأكيد...' : `تمام، أكّد ${toPickup ? 'الاستلام' : 'التسليم'}`}</button>
          <button className="btn ghost" disabled={act.busy} onClick={() => fileRef.current?.click()}>إعادة التصوير</button>
        </>
      ) : (
        <>
          {photoErr && <div className="alert">{photoErr}</div>}
          <button className="btn primary big" onClick={() => fileRef.current?.click()}>📷 افتح الكاميرا وصوّر</button>
          <button className="btn ghost" onClick={() => setProofFor(null)}>رجوع</button>
        </>
      )}
    </Sheet>, document.body);

  if (full) {
    // الزر ظاهر دائماً. الصورة تُطلب فقط لو كان المندوب خارج المسافة المسموحة (إعداد الأدمن)
    const dist = distNow;
    const km = stats ? stats.remainingKm : dist != null ? dist / 1000 : null;
    const cur = toPickup ? 1 : 2;
    const steps = ['قبول الطلب', 'استلام', 'توصيل', 'تسليم'];
    return (
      <div className="trip-full" ref={root}>
        <TrackMap mode="driver" height="100%" inset={{ top: 110, bottom: more ? 360 : 190 }} driver={me} pickup={mapPickup} drop={mapDrop} toward={toPickup ? 'pickup' : 'drop'} onStats={setStats} />

        <div className="nav-top compact">
          <div className="row between">
            <span className={`pill ${toPickup ? 's-heading_to_pickup' : 's-picked_up'}`}>{stageText}</span>
            <strong className="num trip-full-gain">{formatMoney(net)}</strong>
            <button type="button" className="map-round wide" onClick={() => setFull(false)}>الرئيسية</button>
          </div>
          <div className="nav-line">
            <i className={`pin ${toPickup ? 'a' : 'b'}`} />
            <span className="nav-place">{target.text || (toPickup ? 'نقطة الاستلام' : 'نقطة التسليم')}</span>
            <span className="nav-meta">
              {km != null ? <><b className="num">{km < 1 ? Math.round(km * 1000) : km.toFixed(1)}</b> {km < 1 ? 'م' : 'كم'}</> : '—'}
              {stats && <> · <b className="num">{stats.minutes}</b> د{!stats.real && ' (تقريبي)'}</>}
            </span>
          </div>
          {notes.length > 0 && <div className="nav-note">📝 {notes.map((t) => t.notes).join(' · ')}</div>}
          <LocStatus quiet shareOn={loc.shareOn} error={loc.error} sentAt={loc.sentAt} hasFix={!!me} />
        </div>

        <div className={`trip-sheet compact stack${more ? ' open' : ''}`} ref={sheet}>
          <button type="button" className="sheet-grab" onClick={() => setMore(!more)} aria-expanded={more} aria-label={more ? 'إخفاء التفاصيل' : 'عرض التفاصيل'}>
            <span aria-hidden />
          </button>
          <ol className="stepper mini" aria-label="مراحل المشوار">
            {steps.map((n, i) => (
              <li key={n} className={i < cur ? 'done' : i === cur ? 'now' : ''}><i>{i < cur ? '✓' : i + 1}</i><span>{n}</span></li>
            ))}
          </ol>
          {!me && <EnableLocation onGranted={onLocation} />}
          {act.error && <div className="alert">{act.error}</div>}
          {confirmBtn}
          <button type="button" className="btn link more-btn" onClick={() => setMore(!more)}>{more ? 'إخفاء التفاصيل ▾' : 'تفاصيل الطلب والاتصال ▴'}</button>
          {more && (
            <div className="stack sheet-more">
              <OList all={all} stop={stop} />
              {notesView}
              {collectTrips.length > 0 && (
                <div className="collect-box">
                  <strong>💵 اقبض من المستلم {formatMoney(collectTotal)} نقداً عند التسليم</strong>
                  {collectTrips.some((t) => t.goods) && <span className="small">منها {formatMoney(collectTrips.reduce((a, t) => a + Number(t.goods ?? 0), 0))} قيمة بضاعة للمتجر، والباقي أجرة التوصيل.</span>}
                  {collectTrips.map((t) => t.recipientPhone && (
                    <a key={t.id} className="btn ghost" href={`tel:${t.recipientPhone}`}>
                      اتصال بالمستلم{t.recipientName ? ` (${t.recipientName})` : ''} · <span dir="ltr" className="num">{t.recipientPhone}</span>
                    </a>
                  ))}
                </div>
              )}
              <div className="row">
                <a className="btn ghost" style={{ flex: 1 }} href={navigateUrl(target)} target="_blank" rel="noopener noreferrer">افتح في Google Maps</a>
                <a className="btn ghost" style={{ flex: 1 }} href={`tel:${a.company.phone}`}>اتصال بـ {a.company.name}</a>
              </div>
              <ContactSupport kind="driver" tripId={a.id} tripInfo={`${a.pickup.text ?? 'الاستلام'} ← ${a.drop.text ?? 'التسليم'}`} label="🆘 مشكلة أو ظرف طارئ؟ تواصل مع الدعم" className="btn outline-danger" />
            </div>
          )}
        </div>
        {proofSheet}
      </div>
    );
  }

  return (
    <section className="card trip-card stack reveal">
      <div className="row between">
        <span className={`pill ${toPickup ? 's-heading_to_pickup' : 's-picked_up'}`}>{stageText}</span>
        <strong className="num">{formatMoney(net)}</strong>
      </div>
      {multi ? <OList all={all} stop={stop} /> : <Route pickup={a.pickup} drop={a.drop} />}
      <MapView height={full ? '100%' : 260} route={me ? { from: me, to: target } : { from: mapPickup, to: mapDrop }} markers={[
        { id: 'pickup', lat: mapPickup.lat, lng: mapPickup.lng, kind: 'pickup', label: 'الاستلام' },
        { id: 'drop', lat: mapDrop.lat, lng: mapDrop.lng, kind: 'drop', label: 'التسليم' },
        ...(me ? [{ id: 'me', lat: me.lat, lng: me.lng, kind: 'me' as const }] : []),
      ] as MapMarker[]} />
      <button className="btn ghost" onClick={() => setFull(true)}>عرض الخريطة كاملة</button>
      {!me && <EnableLocation onGranted={onLocation} />}
      {notesView}
      {links}
      {act.error && <div className="alert">{act.error}</div>}
      {confirmBtn}
      <ContactSupport kind="driver" tripId={a.id} tripInfo={`${a.pickup.text ?? 'الاستلام'} ← ${a.drop.text ?? 'التسليم'}`} label="🆘 مشكلة أو ظرف طارئ؟ تواصل مع الدعم" className="btn outline-danger" />
      {proofSheet}
    </section>
  );
}

function Content() {
  const { data, error, reload } = useApi<DriverHome>('/driver/home', 4000);
  const act = useAction();
  const sharing = useLocationSharing(!!data?.isAvailable);
  const seenOffer = useRef<string | null>(null);
  const chosen = useRef<string | null>(null); // المحطة المختارة، تبقى حتى تنتهي فلا تتبدل أثناء الحركة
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

  const allActive = data?.activeTrips ?? (data?.active ? [data.active] : []);
  const stop = nextStop(allActive, me, chosen.current);
  chosen.current = stop ? stop.trips[0].id : null;
  const offerGroup = data?.offerTrips && data.offerTrips.length > 0 ? data.offerTrips : data?.offer ? [data.offer] : [];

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

      <InstallCard dismissible />


      {data && stop && <ActiveTrip key={stop.kind} stop={stop} all={allActive} onDone={reload} me={me} onLocation={onLocation} loc={{ shareOn: !!data.isAvailable, error: sharing.sendError || sharing.error, sentAt: sharing.sentAt }} radius={data.confirmRadiusM ?? 100} />}

      {data && !stop && !data.offer && data.isAvailable && (
        <div className="card waiting reveal"><i className="radar" aria-hidden="true" /><span>بانتظار طلب قريب منك...</span></div>
      )}

      {data?.offer && !stop && <Offer o={data.offer} group={offerGroup} onDone={reload} />}
    </>
  );
}

export default function DriverHomePage() {
  return <DriverPage><Content /></DriverPage>;
}
