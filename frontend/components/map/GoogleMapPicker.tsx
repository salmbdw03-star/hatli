'use client';
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getPosition } from '@/lib/geo';
import { GOOGLE_AUTH_MESSAGE, GOOGLE_MAP_ID, loadGoogle, onGoogleAuthFailure } from '@/lib/google';
import { DEFAULT_CENTER, matches, parseLatLng } from '@/lib/map';
import { Point } from '@/lib/types';

interface Item { key: string; short: string; label: string; resolve: () => Promise<{ lat: number; lng: number }> }

/** اختيار نقطة بخرائط جوجل: حرّك الخريطة تحت الدبوس، أو ابحث (Places) باسم المكان */
export default function GoogleMapPicker({
  title, onPick, onClose, start, saved, confirmLabel, autoLocate, anchor, closeOnPick = true, describe,
}: {
  title: string; onPick: (p: Point, note?: string) => void; onClose: () => void;
  describe?: { placeholder: string; initial?: string };
  start?: { lat: number; lng: number } | null;
  saved: { name: string; lat: number; lng: number; shared?: boolean }[];
  confirmLabel?: string; autoLocate?: boolean; anchor?: { lat: number; lng: number } | null; closeOnPick?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const gRef = useRef<any>(null);
  const tokenRef = useRef<any>(null);
  const [ready, setReady] = useState(false);
  const [satellite, setSatellite] = useState(false);
  const [notice, setNotice] = useState('');
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Item[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [label, setLabel] = useState('');
  const [error, setError] = useState('');
  const [desc, setDesc] = useState(describe?.initial ?? '');
  const seq = useRef(0);
  const labelTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    let off = false;
    const unsub = onGoogleAuthFailure(() => setNotice(GOOGLE_AUTH_MESSAGE));
    (async () => {
      try {
        const g = await loadGoogle();
        const { Map } = await g.maps.importLibrary('maps');
        await g.maps.importLibrary('marker');
        await g.maps.importLibrary('places');
        await g.maps.importLibrary('geocoding');
        if (off || !box.current) return;
        gRef.current = g;
        tokenRef.current = new g.maps.places.AutocompleteSessionToken();
        mapRef.current = new Map(box.current, {
          center: start ? { lat: start.lat, lng: start.lng } : { lat: DEFAULT_CENTER[1], lng: DEFAULT_CENTER[0] },
          zoom: start ? 16 : 13, mapId: GOOGLE_MAP_ID, disableDefaultUI: true, zoomControl: true,
          gestureHandling: 'greedy', clickableIcons: false,
        });
        setReady(true);
      } catch { setNotice(GOOGLE_AUTH_MESSAGE); }
    })();
    return () => { off = true; unsub(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // اسم المكان تحت الدبوس بعد توقف الحركة
  useEffect(() => {
    const map = mapRef.current;
    const g = gRef.current;
    if (!ready || !map || !g) return;
    const geocoder = new g.maps.Geocoder();
    const update = () => {
      clearTimeout(labelTimer.current);
      setLabel('');
      labelTimer.current = setTimeout(async () => {
        const c = map.getCenter();
        try {
          const r = await geocoder.geocode({ location: { lat: c.lat(), lng: c.lng() }, language: 'ar' });
          setLabel(r.results?.[0]?.formatted_address ?? '');
        } catch { setLabel(''); }
      }, 900);
    };
    const l = map.addListener('idle', update);
    update();
    return () => { l.remove(); clearTimeout(labelTimer.current); };
  }, [ready]);

  // بدء من موقع المستخدم
  useEffect(() => {
    if (!ready || !autoLocate || start) return;
    let off = false;
    getPosition().then((p) => { if (!off) { mapRef.current?.setCenter({ lat: p.lat, lng: p.lng }); mapRef.current?.setZoom(16); } })
      .catch(() => { if (!off) setError('تعذر تحديد موقعك. حرّك الخريطة أو ابحث عن المكان.'); });
    return () => { off = true; };
  }, [ready, autoLocate, start]);

  // علامة ثابتة لنقطة سابقة
  useEffect(() => {
    const map = mapRef.current;
    const g = gRef.current;
    if (!ready || !anchor || !map || !g) return;
    const el = document.createElement('div');
    el.className = 'map-pin pickup';
    const mk = new g.maps.marker.AdvancedMarkerElement({ map, position: { lat: anchor.lat, lng: anchor.lng }, content: el });
    return () => { mk.map = null; };
  }, [ready, anchor]);

  useEffect(() => { mapRef.current?.setMapTypeId(satellite ? 'hybrid' : 'roadmap'); }, [satellite, ready]);

  // الأماكن المعروفة والمحفوظة بأسمائها على الخريطة
  useEffect(() => {
    const map = mapRef.current;
    const g = gRef.current;
    if (!ready || !map || !g?.maps?.marker) return;
    const marks = saved.filter((p) => p.name && Number.isFinite(p.lat) && Number.isFinite(p.lng)).map((p) => {
      const el = document.createElement('div');
      el.className = 'map-place' + (p.shared ? ' shared' : '');
      el.innerHTML = '<i></i><span></span>';
      (el.lastChild as HTMLElement).textContent = p.name;
      el.onclick = (e) => { e.stopPropagation(); map.panTo({ lat: p.lat, lng: p.lng }); map.setZoom(Math.max(map.getZoom() ?? 16, 17)); };
      return new g.maps.marker.AdvancedMarkerElement({ map, position: { lat: p.lat, lng: p.lng }, content: el });
    });
    return () => { marks.forEach((m: any) => { m.map = null; }); };
  }, [ready, saved]);

  // بحث بعد توقف الكتابة
  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) { setResults(null); return; }
    const t = setTimeout(async () => {
      const my = ++seq.current;
      const pt = parseLatLng(text);
      if (pt) { setResults([{ key: 'll', short: 'نقطة بالإحداثيات', label: `${pt.lat}, ${pt.lng}`, resolve: async () => pt }]); return; }
      const items: Item[] = saved.filter((p) => matches(p.name, text))
        .map((p) => ({ key: `s${p.name}`, short: p.name, label: `${p.name} (محفوظ عندك)`, resolve: async () => ({ lat: p.lat, lng: p.lng }) }));
      const g = gRef.current;
      if (g) {
        setSearching(true);
        try {
          const c = mapRef.current?.getCenter();
          const { suggestions } = await g.maps.places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
            input: text, sessionToken: tokenRef.current, language: 'ar', includedRegionCodes: ['ly'],
            ...(c ? { locationBias: { center: { lat: c.lat(), lng: c.lng() }, radius: 30000 } } : {}),
          });
          (suggestions ?? []).forEach((s: any, i: number) => {
            const pp = s.placePrediction;
            if (!pp) return;
            items.push({
              key: `g${i}`, short: pp.mainText?.text ?? pp.text?.text ?? '', label: pp.text?.text ?? '',
              resolve: async () => {
                const place = pp.toPlace();
                await place.fetchFields({ fields: ['location'] });
                tokenRef.current = new g.maps.places.AutocompleteSessionToken();
                return { lat: place.location.lat(), lng: place.location.lng() };
              },
            });
          });
        } catch { /* نعرض المحفوظات فقط */ }
      }
      if (my === seq.current) { setResults(items.slice(0, 8)); setSearching(false); }
    }, 350);
    return () => clearTimeout(t);
  }, [q, saved]);

  const go = useCallback(async (it: Item) => {
    try {
      const p = await it.resolve();
      mapRef.current?.setCenter({ lat: p.lat, lng: p.lng });
      mapRef.current?.setZoom(17);
    } catch { setError('تعذر فتح هذا المكان'); }
    setResults(null);
    setQ('');
  }, []);

  async function locate() {
    setError('');
    try { const p = await getPosition(); mapRef.current?.setCenter({ lat: p.lat, lng: p.lng }); mapRef.current?.setZoom(17); }
    catch (e) { setError((e as Error).message); }
  }

  function confirm() {
    const c = mapRef.current?.getCenter();
    if (!c) return;
    const short = label ? label.split(/[,،]/)[0].trim() : '';
    onPick({ lat: c.lat(), lng: c.lng(), text: short || 'نقطة على الخريطة' }, describe && desc.trim() ? desc.trim() : undefined);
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
          <button type="button" className="map-round wide" onClick={() => setSatellite(!satellite)}>{satellite ? 'خريطة' : 'قمر صناعي'}</button>
        </div>
        <input className="input map-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن مكان أو شركة أو شارع..." aria-label="بحث" autoComplete="off" />
        {(searching || results) && (
          <ul className="map-results">
            {searching && !results?.length && <li className="muted">جارٍ البحث...</li>}
            {results && results.length === 0 && !searching && <li className="muted">لا نتائج. جرّب كلمة أقصر أو حرّك الخريطة وحدد المكان بنفسك.</li>}
            {results?.map((r) => (
              <li key={r.key}><button type="button" onClick={() => go(r)}><strong>{r.short}</strong><span className="small muted">{r.label}</span></button></li>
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
