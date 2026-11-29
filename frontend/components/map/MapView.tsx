'use client';

import type { Marker } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { useMapLibre } from '@/lib/useMapLibre';
import { fetchRoute, haversineKm, LL, RouteInfo } from '@/lib/route';

const CAR_SVG = '<svg viewBox="0 0 24 40" width="26" height="42" aria-hidden="true"><rect x="3" y="2" width="18" height="36" rx="8" fill="currentColor" stroke="#fff" stroke-width="2"/><rect x="6" y="10" width="12" height="8" rx="2" fill="#dbe9ff"/><rect x="6" y="25" width="12" height="6" rx="2" fill="#dbe9ff"/><rect x="6" y="4" width="3" height="3" rx="1.5" fill="#fff"/><rect x="15" y="4" width="3" height="3" rx="1.5" fill="#fff"/></svg>';

export interface MapMarker {
  id: string; lat: number; lng: number;
  kind: 'pickup' | 'drop' | 'driver' | 'driverBusy' | 'company' | 'me';
  label?: string;
}

/** خريطة للعرض: تضع علامات وتضبط الإطار عليها. تتحدث العلامات المتحركة (المندوب) بدون قفز الإطار */
export default function MapView({ markers, height = 260, route }: { markers: MapMarker[]; height?: number | string; route?: { from: LL; to: LL } | null }) {
  const box = useRef<HTMLDivElement>(null);
  const { mapRef, libRef, ready, notice, kind, setKind, hasKey } = useMapLibre(box);
  const live = useRef(new Map<string, Marker>());
  const lastSig = useRef('');
  const [info, setInfo] = useState<RouteInfo | null>(null);
  const routeRef = useRef<RouteInfo | null>(null);
  const lastFrom = useRef<LL | null>(null);
  const lastTo = useRef<LL | null>(null);
  const lastAt = useRef(0);
  const fitted = useRef(false);
  const cars = useRef(new Map<string, { lng: number; lat: number; bearing: number; inner: HTMLElement; raf: number }>());

  // تحريك السيارة بنعومة إلى الموقع الجديد وتدويرها باتجاه الحركة
  const moveCar = (id: string, mk: Marker, lng: number, lat: number) => {
    const st = cars.current.get(id);
    if (!st) { mk.setLngLat([lng, lat]); return; }
    const from = { lng: st.lng, lat: st.lat };
    if (Math.abs(from.lng - lng) < 1e-7 && Math.abs(from.lat - lat) < 1e-7) return;
    const moved = haversineKm(from, { lat, lng }) * 1000;
    if (moved > 4) {
      const y = Math.sin(((lng - from.lng) * Math.PI) / 180) * Math.cos((lat * Math.PI) / 180);
      const x = Math.cos((from.lat * Math.PI) / 180) * Math.sin((lat * Math.PI) / 180) -
        Math.sin((from.lat * Math.PI) / 180) * Math.cos((lat * Math.PI) / 180) * Math.cos(((lng - from.lng) * Math.PI) / 180);
      st.bearing = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
      st.inner.style.transform = `rotate(${st.bearing}deg)`;
    }
    cancelAnimationFrame(st.raf);
    const t0 = performance.now();
    const dur = moved > 800 ? 600 : 2800;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      st.lng = from.lng + (lng - from.lng) * e;
      st.lat = from.lat + (lat - from.lat) * e;
      mk.setLngLat([st.lng, st.lat]);
      if (k < 1) st.raf = requestAnimationFrame(step);
    };
    st.raf = requestAnimationFrame(step);
  };
  useEffect(() => () => { cars.current.forEach((c) => cancelAnimationFrame(c.raf)); }, []);

  useEffect(() => {
    const map = mapRef.current;
    const ml = libRef.current;
    if (!ready || !map || !ml) return;

    const keep = new Set(markers.map((m) => m.id));
    live.current.forEach((mk, id) => { if (!keep.has(id)) { mk.remove(); live.current.delete(id); const c = cars.current.get(id); if (c) { cancelAnimationFrame(c.raf); cars.current.delete(id); } } });

    markers.forEach((m) => {
      const isCar = m.kind === 'driver' || m.kind === 'driverBusy';
      const existing = live.current.get(m.id);
      if (existing) {
        if (!isCar) { existing.setLngLat([m.lng, m.lat]); return; }
        moveCar(m.id, existing, m.lng, m.lat);
        return;
      }
      const el = document.createElement('div');
      if (isCar) {
        el.className = `map-car ${m.kind}`;
        if (m.label) { const s = document.createElement('span'); s.textContent = m.label; el.appendChild(s); }
        const inner = document.createElement('div');
        inner.className = 'car-body';
        inner.innerHTML = CAR_SVG;
        el.appendChild(inner);
        cars.current.set(m.id, { lng: m.lng, lat: m.lat, bearing: 0, inner, raf: 0 });
      } else {
        el.className = `map-pin ${m.kind}`;
        if (m.label) { const s = document.createElement('span'); s.textContent = m.label; el.appendChild(s); }
      }
      live.current.set(m.id, new ml.Marker({ element: el }).setLngLat([m.lng, m.lat]).addTo(map));
    });

    // نعيد ضبط الإطار فقط عند تغير مجموعة العلامات، لا عند تحرك مندوب
    const sig = markers.map((m) => m.id).sort().join('|');
    if (sig !== lastSig.current && markers.length > 0) {
      lastSig.current = sig;
      if (markers.length === 1) map.jumpTo({ center: [markers[0].lng, markers[0].lat], zoom: 15 });
      else {
        const b = new ml.LngLatBounds();
        markers.forEach((m) => b.extend([m.lng, m.lat]));
        map.fitBounds(b, { padding: 56, maxZoom: 16, duration: 0 });
      }
    }
  }, [markers, ready, mapRef, libRef]);

  const drawRoute = (ri: RouteInfo | null) => {
    const map = mapRef.current;
    if (!map) return;
  try {
    const data = { type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: ri?.coords ?? [] } };
    const src = map.getSource('route') as unknown as { setData: (d: unknown) => void } | undefined;
    if (src) { src.setData(data); return; }
    map.addSource('route', { type: 'geojson', data });
    map.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 9, 'line-opacity': 0.9 } });
    map.addLayer({ id: 'route-line', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#6b3fb0', 'line-width': 5 } });
  } catch { /* الخريطة لم تجهز بعد، تُعاد المحاولة عند التحديث التالي */ }
  };

  // يعيد رسم الخط بعد تبديل نوع الخريطة (خريطة/قمر صناعي)
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const again = () => drawRoute(routeRef.current);
    map.on('style.load', again);
    return () => { map.off('style.load', again); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const fx = route?.from.lat; const fy = route?.from.lng; const tx = route?.to.lat; const ty = route?.to.lng;
  useEffect(() => {
    if (!ready || fx == null || fy == null || tx == null || ty == null) {
      if (ready && !route) { routeRef.current = null; setInfo(null); drawRoute(null); lastTo.current = null; fitted.current = false; }
      return;
    }
    const from = { lat: fx, lng: fy }; const to = { lat: tx, lng: ty };
    const destChanged = !lastTo.current || haversineKm(lastTo.current, to) > 0.02;
    const moved = !lastFrom.current || haversineKm(lastFrom.current, from) > 0.15;
    const stale = Date.now() - lastAt.current > 30000;
    if (!destChanged && !(moved && stale)) return;
    lastFrom.current = from; lastTo.current = to; lastAt.current = Date.now();
    let dead = false;
    fetchRoute(from, to).then((ri) => {
      if (dead) return;
      routeRef.current = ri; setInfo(ri); drawRoute(ri);
      const map = mapRef.current; const ml = libRef.current;
      if (map && ml && (destChanged || !fitted.current)) {
        fitted.current = true;
        const b = new ml.LngLatBounds();
        ri.coords.forEach((c) => b.extend(c));
        map.fitBounds(b, { padding: 64, maxZoom: 16, duration: 0 });
      }
    });
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, fx, fy, tx, ty]);

  return (
    <div className="map-box" style={{ height }}>
      <div ref={box} className="map-canvas" />
      {hasKey && (
        <button type="button" className="map-layer" onClick={() => setKind(kind === 'streets' ? 'satellite' : 'streets')}>
          {kind === 'streets' ? 'قمر صناعي' : 'خريطة'}
        </button>
      )}
      {route && info && (
        <div className="route-chip" aria-live="polite">
          <b className="num">{info.km.toFixed(1)}</b> كم · <b className="num">{info.minutes}</b> دقيقة{!info.real && ' (تقريبي)'}
        </div>
      )}
      {notice && <div className="map-notice">{notice}</div>}
    </div>
  );
}
