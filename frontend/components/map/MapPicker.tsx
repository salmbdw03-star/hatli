'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '@/lib/api';
import { DEFAULT_CENTER, FoundPlace, extractMapsLink, parseLatLng, parseMapsUrl, reverseGeocode, searchPlaces } from '@/lib/map';
import { getPosition, lastKnownPosition } from '@/lib/geo';
import { useMapLibre } from '@/lib/useMapLibre';
import { Point } from '@/lib/types';

const CAR_ICON = '<svg viewBox="0 0 24 40" width="26" height="42" aria-hidden="true"><rect x="3" y="2" width="18" height="36" rx="8" fill="currentColor" stroke="#fff" stroke-width="2"/><rect x="6" y="10" width="12" height="8" rx="2" fill="#dbe9ff"/><rect x="6" y="25" width="12" height="6" rx="2" fill="#dbe9ff"/><rect x="6" y="4" width="3" height="3" rx="1.5" fill="#fff"/><rect x="15" y="4" width="3" height="3" rx="1.5" fill="#fff"/></svg>';

/** اختيار نقطة من الخريطة: حرّك الخريطة حتى تصير الدبوس على المكان، أو ابحث بالاسم */
export default function MapPicker({
  title, onPick, onClose, start, saved, confirmLabel, autoLocate, anchor, closeOnPick = true, describe, showDrivers = false,
}: {
  title: string; onPick: (p: Point, note?: string) => void; onClose: () => void;
  describe?: { placeholder: string; initial?: string }; // يطلب وصفاً إلزامياً للمكان (عمارة، دور، قرب...)
  start?: { lat: number; lng: number } | null;
  saved: { name: string; lat: number; lng: number; shared?: boolean }[];
  confirmLabel?: string;       // نص زر التأكيد
  autoLocate?: boolean;        // يبدأ من موقع المستخدم الحالي
  anchor?: { lat: number; lng: number } | null; // نقطة ثابتة تُعرض (مثل الاستلام عند اختيار التسليم)
  closeOnPick?: boolean;
  showDrivers?: boolean;       // يعرض المندوبين المتاحين كسيارات (بلا أسماء، مواقع تقريبية)
}) {
  const box = useRef<HTMLDivElement>(null);
  // آخر موقع معروف: الخريطة تبدأ قريبة منك فوراً، فلا تُحمَّل صور مكان ثم تقفز لمكان آخر
  const last = useRef(autoLocate && !start ? lastKnownPosition() : null).current;
  const init: [number, number] = start ? [start.lng, start.lat] : last ? [last.lng, last.lat] : DEFAULT_CENTER;
  const { mapRef, libRef, ready, notice, kind, setKind, hasKey } = useMapLibre(box, { center: init, zoom: start ? 16 : last ? 15 : 13 });

  const [q, setQ] = useState('');
  const [results, setResults] = useState<FoundPlace[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [label, setLabel] = useState('');
  const [error, setError] = useState('');
  const [mapsErr, setMapsErr] = useState('');
  const [desc, setDesc] = useState(describe?.initial ?? '');
  const picked = useRef<{ name: string; lat: number; lng: number } | null>(null); // مكان اختاره الزبون من نتائج البحث
  const seq = useRef(0);
  const labelTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // بدء الخريطة من موقع المستخدم الحالي
  // GPS يبدأ مع فتح الصفحة بالتوازي مع تحميل الخريطة (لا ننتظر أحدهما الآخر)، والخريطة تظهر أولاً
  const gps = useRef<Promise<{ lat: number; lng: number }> | null>(null);
  if (autoLocate && !start && !gps.current && typeof window !== 'undefined') { gps.current = getPosition(); gps.current.catch(() => undefined); }
  useEffect(() => {
    if (!ready || !autoLocate || start || !gps.current) return;
    let off = false;
    gps.current.then((p) => { if (!off) mapRef.current?.jumpTo({ center: [p.lng, p.lat], zoom: 16 }); }).catch(() => {
      if (!off) setError('تعذر تحديد موقعك. حرّك الخريطة أو ابحث عن المكان.');
    });
    return () => { off = true; };
  }, [ready, autoLocate, start, mapRef]);

  // المندوبون المتاحون حول مركز الخريطة: أيقونات سيارة فقط، تتحدث كل 12 ثانية
  useEffect(() => {
    if (!showDrivers || !ready) return;
    const map = mapRef.current;
    const ml = libRef.current;
    if (!map || !ml) return;
    const cars = new Map<string, import('maplibre-gl').Marker>();
    let off = false;
    const load = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const c = map.getCenter();
        const r = await api<{ drivers: { id: string; lat: number; lng: number }[] }>(`/company/nearby-drivers?lat=${c.lat}&lng=${c.lng}`);
        if (off) return;
        const keep = new Set(r.drivers.map((d) => d.id));
        cars.forEach((mk, id) => { if (!keep.has(id)) { mk.remove(); cars.delete(id); } });
        r.drivers.forEach((d) => {
          const ex = cars.get(d.id);
          if (ex) { ex.setLngLat([d.lng, d.lat]); return; }
          const el = document.createElement('div');
          el.className = 'map-car driver';
          el.style.pointerEvents = 'none'; // لا تعيق تحريك الخريطة
          const inner = document.createElement('div');
          inner.className = 'car-body';
          inner.innerHTML = CAR_ICON;
          el.appendChild(inner);
          cars.set(d.id, new ml.Marker({ element: el }).setLngLat([d.lng, d.lat]).addTo(map));
        });
      } catch { /* ميزة اختيارية: نتجاهل أي خطأ */ }
    };
    void load();
    const t = setInterval(load, 12000);
    return () => { off = true; clearInterval(t); cars.forEach((mk) => mk.remove()); };
  }, [showDrivers, ready, mapRef, libRef]);

  // علامة ثابتة لنقطة سابقة، وتقريب الخريطة لتشملها
  useEffect(() => {
    const map = mapRef.current;
    const ml = libRef.current;
    if (!ready || !anchor || !map || !ml) return;
    const el = document.createElement('div');
    el.className = 'map-pin pickup';
    const mk = new ml.Marker({ element: el }).setLngLat([anchor.lng, anchor.lat]).addTo(map);
    return () => { mk.remove(); };
  }, [ready, anchor, mapRef, libRef]);

  // الأماكن المسجّلة (شركات ومطابع ومعالم) تظهر على الخريطة بأسمائها دائماً، بدون بحث
  useEffect(() => {
    const map = mapRef.current;
    const ml = libRef.current;
    if (!ready || !map || !ml) return;
    const marks = saved.filter((p) => p.name && Number.isFinite(p.lat) && Number.isFinite(p.lng)).map((p) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'map-place' + (p.shared ? ' shared' : '');
      el.innerHTML = '<span></span><i></i>';
      (el.firstChild as HTMLElement).textContent = p.name;
      el.onclick = (e) => { e.stopPropagation(); map.easeTo({ center: [p.lng, p.lat], duration: 350 }); };
      return new ml.Marker({ element: el, anchor: 'bottom' }).setLngLat([p.lng, p.lat]).addTo(map);
    });
    return () => { marks.forEach((m) => m.remove()); };
  }, [ready, saved, mapRef, libRef]);

  // اسم المكان تحت الدبوس بعد توقف الحركة
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const update = () => {
      clearTimeout(labelTimer.current);
      setLabel('');
      labelTimer.current = setTimeout(async () => {
        const c = map.getCenter();
        const name = await reverseGeocode(c.lat, c.lng);
        setLabel(name);
      }, 600);
    };
    map.on('moveend', update);
    update();
    return () => { map.off('moveend', update); clearTimeout(labelTimer.current); };
  }, [ready, mapRef]);

  // الضغط على أي نقطة ينقل الدبوس إليها فوراً (والسحب ما زال يعمل للتعديل الدقيق)
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const onClick = (ev: { lngLat: { lng: number; lat: number } }) => {
      map.easeTo({ center: [ev.lngLat.lng, ev.lngLat.lat], zoom: Math.max(map.getZoom(), 16), duration: 350 });
    };
    map.on('click', onClick);
    return () => { map.off('click', onClick); };
  }, [ready, mapRef]);

  // بحث بعد توقف الكتابة
  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) { setResults(null); return; }
    const t = setTimeout(async () => {
      const my = ++seq.current;
      // رابط من جوجل ماب (حتى لو داخل رسالة مشاركة): نقرأ الموقع منه وننتقل له مباشرة
      const link = extractMapsLink(text);
      if (link) {
        let gp: { lat: number; lng: number; name?: string } | null = parseMapsUrl(link);
        if (!gp || /place_id|query_place_id|ftid|cid=/.test(link)) {
          setSearching(true); setMapsErr('');
          try { gp = await api<{ lat: number; lng: number; name?: string }>(`/me/resolve-map?url=${encodeURIComponent(link)}`); }
          catch (e) { gp = null; setMapsErr((e as Error).message || 'تعذّر قراءة الرابط'); }
          if (my !== seq.current) return;
          setSearching(false);
        }
        if (gp) {
          picked.current = gp.name ? { name: gp.name, lat: gp.lat, lng: gp.lng } : null;
          mapRef.current?.flyTo({ center: [gp.lng, gp.lat], zoom: 17, duration: 600 });
          setResults(null); setQ(''); setMapsErr('');
        } else {
          setResults([]);
        }
        return;
      }
      const pt = parseLatLng(text);
      if (pt) { setResults([{ label: `الإحداثيات ${pt.lat}, ${pt.lng}`, short: 'نقطة بالإحداثيات', ...pt, source: 'saved' }]); return; }
      setSearching(true);
      try {
        const c = mapRef.current?.getCenter();
        const r = await searchPlaces(text, c ? { lat: c.lat, lng: c.lng } : { lat: DEFAULT_CENTER[1], lng: DEFAULT_CENTER[0] }, saved);
        if (my === seq.current) setResults(r);
      } catch {
        if (my === seq.current) setResults([]);
      } finally {
        if (my === seq.current) setSearching(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [q, saved, mapRef]);

  const go = useCallback((p: { lat: number; lng: number; short?: string }) => {
    picked.current = p.short ? { name: p.short, lat: p.lat, lng: p.lng } : null;
    mapRef.current?.flyTo({ center: [p.lng, p.lat], zoom: 17, duration: 600 });
    setResults(null);
    setQ('');
  }, [mapRef]);

  async function locate() {
    setError('');
    try { go(await getPosition()); } catch (e) { setError((e as Error).message); }
  }

  function confirm() {
    const c = mapRef.current?.getCenter();
    if (!c) return;
    // اختار من البحث وما حرّك الدبوس بعيداً: نكتب اسم نتيجة البحث. وإلا نكتب أقرب شارع/حي للدبوس
    const pk = picked.current;
    const usePicked = pk && Math.abs(pk.lat - c.lat) < 0.0006 && Math.abs(pk.lng - c.lng) < 0.0006;
    const short = usePicked ? pk.name.slice(0, 70) : label.slice(0, 70);
    onPick({ lat: c.lat, lng: c.lng, text: short || 'نقطة على الخريطة' }, describe && desc.trim() ? desc.trim() : undefined);
    if (closeOnPick) onClose();
  }

  return createPortal(
    <div className="map-overlay" role="dialog" aria-label={title}>
      <div ref={box} className="map-canvas full" />
      <div className="map-center-pin" aria-hidden="true"><i /></div>

      <div className="map-top">
        <div className="row">
          <button type="button" className="map-round" onClick={onClose} aria-label="إغلاق">✕</button>
          <strong className="map-title">{title}</strong>
          {hasKey && <button type="button" className="map-round wide" onClick={() => setKind(kind === 'streets' ? 'satellite' : 'streets')}>{kind === 'streets' ? 'قمر صناعي' : 'خريطة'}</button>}
        </div>
        <input
          className="input map-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن مكان، أو الصق رابط جوجل ماب..."
          aria-label="بحث" autoComplete="off"
        />
        {(searching || results) && (
          <ul className="map-results">
            {searching && !results?.length && <li className="muted">جارٍ البحث...</li>}
            {results && results.length === 0 && !searching && <li className="muted">{mapsErr || 'لا نتائج. جرّب كلمة أقصر أو حرّك الخريطة وحدد المكان بنفسك.'}</li>}
            {results?.map((r, i) => (
              <li key={i}><button type="button" onClick={() => go(r)}><strong>{r.short}</strong><span className="small muted">{r.label}</span></button></li>
            ))}
          </ul>
        )}
      </div>

      <div className="map-bottom">
        {(error || notice) && <div className="alert">{error || notice}</div>}
        <button type="button" className="map-round locate" onClick={locate} aria-label="موقعي">◎</button>
        <div className="map-address">{label || 'حرّك الخريطة لتحديد المكان...'}</div>
        {describe && (
          <input className="input" value={desc} maxLength={120} onChange={(e) => { setDesc(e.target.value); setError(''); }}
            placeholder={describe.placeholder} aria-label="وصف المكان" />
        )}
        <button type="button" className="btn primary big" onClick={confirm}>{confirmLabel ?? 'تأكيد هذا المكان'}</button>
      </div>
    </div>,
    document.body,
  );
}
