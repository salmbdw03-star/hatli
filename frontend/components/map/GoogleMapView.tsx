'use client';
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useEffect, useRef, useState } from 'react';
import { DEFAULT_CENTER } from '@/lib/map';
import { GOOGLE_AUTH_MESSAGE, GOOGLE_MAP_ID, loadGoogle, onGoogleAuthFailure } from '@/lib/google';
import type { MapMarker } from './MapView';

/** نسخة جوجل من خريطة العرض: نفس العلامات ونفس الواجهة */
export default function GoogleMapView({ markers, height = 260 }: { markers: MapMarker[]; height?: number | string; route?: unknown }) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const gRef = useRef<any>(null);
  const live = useRef(new Map<string, any>());
  const lastSig = useRef('');
  const [ready, setReady] = useState(false);
  const [satellite, setSatellite] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let off = false;
    const unsub = onGoogleAuthFailure(() => setNotice(GOOGLE_AUTH_MESSAGE));
    (async () => {
      try {
        const g = await loadGoogle();
        const { Map } = await g.maps.importLibrary('maps');
        await g.maps.importLibrary('marker');
        if (off || !box.current) return;
        gRef.current = g;
        mapRef.current = new Map(box.current, {
          center: { lat: DEFAULT_CENTER[1], lng: DEFAULT_CENTER[0] }, zoom: 13, mapId: GOOGLE_MAP_ID,
          disableDefaultUI: true, zoomControl: true, gestureHandling: 'greedy', clickableIcons: false,
        });
        setReady(true);
      } catch { setNotice(GOOGLE_AUTH_MESSAGE); }
    })();
    return () => { off = true; unsub(); live.current.forEach((m) => { m.map = null; }); live.current.clear(); };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const g = gRef.current;
    if (!ready || !map || !g) return;
    const keep = new Set(markers.map((m) => m.id));
    live.current.forEach((mk, id) => { if (!keep.has(id)) { mk.map = null; live.current.delete(id); } });
    markers.forEach((m) => {
      const pos = { lat: m.lat, lng: m.lng };
      const existing = live.current.get(m.id);
      if (existing) { existing.position = pos; return; }
      const el = document.createElement('div');
      el.className = `map-pin ${m.kind}`;
      if (m.label) { const s = document.createElement('span'); s.textContent = m.label; el.appendChild(s); }
      live.current.set(m.id, new g.maps.marker.AdvancedMarkerElement({ map, position: pos, content: el }));
    });
    const sig = markers.map((m) => m.id).sort().join('|');
    if (sig !== lastSig.current && markers.length > 0) {
      lastSig.current = sig;
      if (markers.length === 1) { map.setCenter({ lat: markers[0].lat, lng: markers[0].lng }); map.setZoom(15); }
      else {
        const b = new g.maps.LatLngBounds();
        markers.forEach((m) => b.extend({ lat: m.lat, lng: m.lng }));
        map.fitBounds(b, 56);
      }
    }
  }, [markers, ready]);

  useEffect(() => { mapRef.current?.setMapTypeId(satellite ? 'hybrid' : 'roadmap'); }, [satellite, ready]);

  return (
    <div className="map-box" style={{ height }}>
      <div ref={box} className="map-canvas" />
      <button type="button" className="map-layer" onClick={() => setSatellite(!satellite)}>{satellite ? 'خريطة' : 'قمر صناعي'}</button>
      {notice && <div className="map-notice">{notice}</div>}
    </div>
  );
}
