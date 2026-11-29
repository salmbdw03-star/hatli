'use client';

import type { Marker } from 'maplibre-gl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useMapLibre } from '@/lib/useMapLibre';
import { fetchRoute, haversineKm, LL, RouteInfo } from '@/lib/route';

const CAR_SVG = '<svg viewBox="0 0 24 40" width="26" height="42" aria-hidden="true"><rect x="3" y="2" width="18" height="36" rx="8" fill="currentColor" stroke="#fff" stroke-width="2"/><rect x="6" y="10" width="12" height="8" rx="2" fill="#dbe9ff"/><rect x="6" y="25" width="12" height="6" rx="2" fill="#dbe9ff"/><rect x="6" y="4" width="3" height="3" rx="1.5" fill="#fff"/><rect x="15" y="4" width="3" height="3" rx="1.5" fill="#fff"/></svg>';
const ARROW_SVG = '<svg viewBox="0 0 44 44" width="44" height="44" aria-hidden="true"><circle cx="22" cy="22" r="20" fill="#fff" opacity="0.92"/><path d="M22 6 L34 36 L22 29 L10 36 Z" fill="#3b8cff" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>';

export interface TrackStats { remainingKm: number; minutes: number; real: boolean }
export type TrackDriver = LL & { heading?: number | null };

interface Props {
  mode: 'customer' | 'driver';
  driver: TrackDriver | null;
  pickup: LL;
  drop: LL;
  /** إلى أي نقطة يتجه المندوب الآن */
  toward: 'pickup' | 'drop';
  height?: number | string;
  label?: string;
  /** هوامش الكاميرا (px) حتى لا تغطي الكروت العلوية والسفلية السيارة */
  inset?: { top: number; bottom: number };
  onStats?: (s: TrackStats | null) => void;
}

interface Line { coords: [number, number][]; cum: number[]; total: number; durationS: number; real: boolean; fromDriver: boolean; key: string }

function buildLine(ri: RouteInfo, fromDriver: boolean, key: string): Line {
  const cum = [0];
  for (let i = 1; i < ri.coords.length; i++) {
    const a = ri.coords[i - 1]; const b = ri.coords[i];
    cum.push(cum[i - 1] + haversineKm({ lng: a[0], lat: a[1] }, { lng: b[0], lat: b[1] }) * 1000);
  }
  return { coords: ri.coords, cum, total: cum[cum.length - 1], durationS: ri.minutes * 60, real: ri.real, fromDriver, key };
}

/** أقرب نقطة على الخط للموقع: تُستخدم لقص الجزء المقطوع ولمعرفة الخروج عن المسار */
function snap(line: Line, p: LL): { idx: number; pt: [number, number]; along: number; dist: number } {
  const kx = Math.cos((p.lat * Math.PI) / 180) * 111320; const ky = 110540;
  const px = p.lng * kx; const py = p.lat * ky;
  let best = { idx: 0, pt: line.coords[0], along: 0, dist: Infinity };
  for (let i = 0; i < line.coords.length - 1; i++) {
    const a = line.coords[i]; const b = line.coords[i + 1];
    const ax = a[0] * kx; const ay = a[1] * ky; const bx = b[0] * kx; const by = b[1] * ky;
    const dx = bx - ax; const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
    const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    if (d < best.dist) {
      best = { idx: i, pt: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])], along: line.cum[i] + t * (line.cum[i + 1] - line.cum[i]), dist: d };
    }
  }
  return best;
}

function bearingOf(a: LL, b: LL): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const y = Math.sin(r(b.lng - a.lng)) * Math.cos(r(b.lat));
  const x = Math.cos(r(a.lat)) * Math.sin(r(b.lat)) - Math.sin(r(a.lat)) * Math.cos(r(b.lat)) * Math.cos(r(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/**
 * خريطة تتبع: سيارة/سهم ناعم الحركة، مسار بنفسجي يُقصّ منه الجزء المقطوع، وكاميرا تتبع تلقائية.
 * customer: تعرض المندوب ونقطة الوجهة معاً. driver: وضع ملاحة يدور مع اتجاه المندوب.
 */
export default function TrackMap({ mode, driver, pickup, drop, toward, height = 300, label, inset, onStats }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const { mapRef, libRef, ready, notice, kind, setKind, hasKey } = useMapLibre(box);
  const [following, setFollowing] = useState(true);
  const followRef = useRef(true);

  const carMk = useRef<Marker | null>(null);
  const carInner = useRef<HTMLElement | null>(null);
  const carMap = useRef<unknown>(null);
  const pinMks = useRef<Marker[]>([]);
  const disp = useRef<{ lng: number; lat: number } | null>(null);
  const raf = useRef(0);
  const ang = useRef(0);
  const bearing = useRef(0);
  const prevPos = useRef<LL | null>(null);
  const lastUpdate = useRef(0);

  const lineRef = useRef<Line | null>(null);
  const seq = useRef(0);
  const lastFetch = useRef(0);
  const lastKey = useRef('');
  const lastCoords = useRef<[number, number][]>([]);
  const onStatsRef = useRef(onStats);
  onStatsRef.current = onStats;
  const latest = useRef({ driver, pickup, drop, toward, mode, inset });
  latest.current = { driver, pickup, drop, toward, mode, inset };

  const draw = useCallback((coords: [number, number][]) => {
    lastCoords.current = coords;
    const map = mapRef.current;
    if (!map) return;
    try {
      const data = { type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: coords.length > 1 ? coords : [] } };
      const src = map.getSource('trk') as unknown as { setData: (d: unknown) => void } | undefined;
      if (src) { src.setData(data); return; }
      map.addSource('trk', { type: 'geojson', data });
      map.addLayer({ id: 'trk-casing', type: 'line', source: 'trk', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 12, 'line-opacity': 0.95 } });
      map.addLayer({ id: 'trk-line', type: 'line', source: 'trk', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#7c3aed', 'line-width': 7 } });
    } catch { /* الخريطة لم تجهز بعد */ }
  }, [mapRef]);

  // تدوير بأقصر طريق (بدون لفة كاملة عند تجاوز 360)
  const rotate = useCallback(() => {
    const el = carInner.current; const map = mapRef.current;
    if (!el || !map) return;
    const target = latest.current.mode === 'driver' ? bearing.current - map.getBearing() : bearing.current;
    const d = ((target - ang.current + 540) % 360) - 180;
    ang.current += d;
    el.style.transform = `rotate(${ang.current}deg)`;
  }, [mapRef]);

  const ensureCar = useCallback((at: LL) => {
    const map = mapRef.current; const ml = libRef.current;
    if (!map || !ml) return;
    // لو كانت العلامة معلّقة على خريطة قديمة (أُعيد إنشاؤها) نعيد بناءها
    if (carMk.current && carMap.current === map) return;
    carMk.current?.remove(); carMk.current = null;
    const wrap = document.createElement('div');
    const inner = document.createElement('div');
    if (latest.current.mode === 'customer') {
      wrap.className = 'map-car driver';
      if (label) { const s = document.createElement('span'); s.textContent = label; wrap.appendChild(s); }
      inner.className = 'car-body';
      inner.innerHTML = CAR_SVG;
    } else {
      wrap.className = 'nav-me';
      inner.className = 'nav-arrow';
      inner.innerHTML = ARROW_SVG;
    }
    wrap.appendChild(inner);
    carInner.current = inner;
    disp.current = { lng: at.lng, lat: at.lat };
    carMap.current = map;
    carMk.current = new ml.Marker({ element: wrap }).setLngLat([at.lng, at.lat]).addTo(map);
  }, [mapRef, libRef, label]);

  // حركة ناعمة خطية بين الموقعين، مدتها قريبة من الفاصل بين التحديثين
  const glide = useCallback((lng: number, lat: number, dur: number) => {
    const mk = carMk.current;
    if (!mk) return;
    const from = disp.current;
    cancelAnimationFrame(raf.current);
    if (!from || haversineKm(from, { lat, lng }) > 0.8) { disp.current = { lng, lat }; mk.setLngLat([lng, lat]); return; }
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur);
      const x = from.lng + (lng - from.lng) * k;
      const y = from.lat + (lat - from.lat) * k;
      disp.current = { lng: x, lat: y };
      mk.setLngLat([x, y]);
      if (k < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  }, []);

  const camera = useCallback((animate: boolean) => {
    const map = mapRef.current; const ml = libRef.current;
    if (!map || !ml) return;
    const { driver: d, pickup: p, drop: dr, toward: tw, mode: md, inset: ins } = latest.current;
    const tgt = tw === 'pickup' ? p : dr;
    if (md === 'driver' && d) {
      map.easeTo({ center: [d.lng, d.lat], bearing: bearing.current, zoom: 17, pitch: 45, duration: animate ? 1000 : 0, easing: (t: number) => t, padding: { top: 150, bottom: 210, left: 0, right: 0 } });
      return;
    }
    const pts = md === 'driver' ? [p, dr] : d ? [d, tgt] : [p, dr];
    const b = new ml.LngLatBounds();
    pts.forEach((x) => b.extend([x.lng, x.lat]));
    const pad = md === 'driver' ? { top: 150, bottom: 210, left: 50, right: 50 } : { top: ins?.top ?? 70, bottom: ins?.bottom ?? 70, left: 50, right: 50 };
    map.fitBounds(b, { padding: pad, maxZoom: 17, duration: animate ? 1200 : 0, pitch: 0, bearing: 0 });
  }, [mapRef, libRef]);

  const showRemaining = useCallback((line: Line, s: ReturnType<typeof snap>) => {
    draw([s.pt, ...line.coords.slice(s.idx + 1)]);
    const rem = Math.max(0, line.total - s.along);
    const minutes = line.total > 0 ? Math.max(1, Math.round((line.durationS / 60) * (rem / line.total))) : 1;
    onStatsRef.current?.({ remainingKm: rem / 1000, minutes, real: line.real });
  }, [draw]);

  // علامتا الاستلام والتسليم
  useEffect(() => {
    const map = mapRef.current; const ml = libRef.current;
    if (!ready || !map || !ml) return;
    pinMks.current.forEach((m) => m.remove());
    pinMks.current = ([['pickup', pickup, 'الاستلام'], ['drop', drop, 'التسليم']] as const).map(([k, pt, text]) => {
      const el = document.createElement('div');
      el.className = `map-pin ${k}`;
      const s = document.createElement('span'); s.textContent = text; el.appendChild(s);
      return new ml.Marker({ element: el }).setLngLat([pt.lng, pt.lat]).addTo(map);
    });
    return () => { pinMks.current.forEach((m) => m.remove()); pinMks.current = []; };
  }, [ready, pickup.lat, pickup.lng, drop.lat, drop.lng, mapRef, libRef]); // eslint-disable-line react-hooks/exhaustive-deps

  // تفاعل المستخدم يوقف التتبع التلقائي، وإعادة رسم المسار بعد تبديل نوع الخريطة
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const stop = (e: unknown) => { if ((e as { originalEvent?: unknown }).originalEvent && followRef.current) { followRef.current = false; setFollowing(false); } };
    const again = () => draw(lastCoords.current);
    const rot = () => rotate();
    map.on('dragstart', stop); map.on('zoomstart', stop); map.on('rotatestart', stop); map.on('pitchstart', stop);
    map.on('style.load', again); map.on('rotate', rot);
    return () => {
      map.off('dragstart', stop); map.off('zoomstart', stop); map.off('rotatestart', stop); map.off('pitchstart', stop);
      map.off('style.load', again); map.off('rotate', rot);
    };
  }, [ready, mapRef, draw, rotate]);

  const dLat = driver?.lat; const dLng = driver?.lng; const dHead = driver?.heading;
  useEffect(() => {
    if (!ready) return;
    const { driver: d, pickup: p, drop: dr, toward: tw } = latest.current;
    const tgt = tw === 'pickup' ? p : dr;
    const key = `${tw}:${tgt.lat.toFixed(5)},${tgt.lng.toFixed(5)}`;
    const targetChanged = key !== lastKey.current;
    if (targetChanged) {
      // تبدل الوجهة (مثلاً بعد الاستلام): نمسح المسار القديم ونعيد التتبع
      if (lastKey.current) { draw([]); lineRef.current = null; seq.current++; }
      lastKey.current = key;
      followRef.current = true; setFollowing(true);
    }

    if (d) {
      ensureCar(d);
      const now = Date.now();
      const gap = lastUpdate.current ? now - lastUpdate.current : 1000;
      lastUpdate.current = now;
      const [lo, hi] = latest.current.mode === 'driver' ? [600, 1500] : [1500, 6500];
      glide(d.lng, d.lat, Math.max(lo, Math.min(hi, gap)));
      const last = prevPos.current;
      if (typeof d.heading === 'number' && Number.isFinite(d.heading)) bearing.current = d.heading;
      else if (last && haversineKm(last, d) * 1000 > 5) bearing.current = bearingOf(last, d);
      if (!last || haversineKm(last, d) * 1000 > 5) prevPos.current = { lat: d.lat, lng: d.lng };
      rotate();
    }

    // المسار: يُقصّ الجزء المقطوع، ويُعاد جلبه إذا خرج المندوب عنه أو تغيرت الوجهة
    const line = lineRef.current;
    if (d) {
      if (line && line.fromDriver && line.key === key) {
        const s = snap(line, d);
        showRemaining(line, s);
        if (s.dist > 60 && Date.now() - lastFetch.current > 8000) refetch(d, tgt, key, true);
      } else if (!line || !line.fromDriver || line.key !== key) {
        refetch(d, tgt, key, true);
      }
    } else if (!line) {
      refetch(p, dr, key, false);
      onStatsRef.current?.(null);
    }

    if (followRef.current) camera(!targetChanged || !!d);

    function refetch(from: LL, to: LL, k: string, fromDriver: boolean) {
      const id = ++seq.current;
      lastFetch.current = Date.now();
      fetchRoute(from, to).then((ri) => {
        if (id !== seq.current) return;
        const l = buildLine(ri, fromDriver, k);
        lineRef.current = l;
        const cur = latest.current.driver;
        if (fromDriver && cur) showRemaining(l, snap(l, cur));
        else draw(l.coords);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, dLat, dLng, dHead, toward, pickup.lat, pickup.lng, drop.lat, drop.lng]);

  // عند إعادة إنشاء الخريطة أو الخروج: نزيل السيارة لتُبنى من جديد على الخريطة الحالية
  useEffect(() => {
    if (!ready) return;
    return () => { cancelAnimationFrame(raf.current); carMk.current?.remove(); carMk.current = null; carMap.current = null; disp.current = null; };
  }, [ready]);

  const recenter = () => { followRef.current = true; setFollowing(true); camera(true); };

  return (
    <div className="map-box" style={{ height }}>
      <div ref={box} className="map-canvas" />
      {hasKey && (
        <button type="button" className="map-layer" onClick={() => setKind(kind === 'streets' ? 'satellite' : 'streets')}>
          {kind === 'streets' ? 'قمر صناعي' : 'خريطة'}
        </button>
      )}
      {!following && (
        <button type="button" className="map-recenter" onClick={recenter}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4" /></svg>
          {mode === 'driver' ? 'العودة للمتابعة' : 'العودة للمندوب'}
        </button>
      )}
      {notice && <div className="map-notice">{notice}</div>}
    </div>
  );
}
