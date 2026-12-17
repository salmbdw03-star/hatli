'use client';

import 'maplibre-gl/dist/maplibre-gl.css'; // يُحمَّل مع الخريطة فقط، لا مع كل صفحة
import type { Map as MLMap } from 'maplibre-gl';
import { RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { BaseKind, DEFAULT_CENTER, MAPBOX_TOKEN, MAPTILER_KEY, OSM_STYLE, styleFor } from './map';

type ML = typeof import('maplibre-gl');

/** الافتراضي الخريطة العادية لأنها أخف بكثير وتظهر أسرع (القمر الصناعي صور ثقيلة). الزر في الخريطة يبدّل للقمر الصناعي.
 *  لإرجاع القمر الصناعي كافتراضي: غيّر 'streets' إلى (MAPBOX_TOKEN || MAPTILER_KEY) ? 'satellite' : 'streets' */
const DEFAULT_KIND: BaseKind = 'streets';

/** ينشئ خريطة MapLibre داخل عنصر، مع أسماء عربية ودعم الاتجاه من اليمين لليسار وبديل عند رفض المفتاح */
export function useMapLibre(container: RefObject<HTMLDivElement | null>, opts: { center?: [number, number]; zoom?: number; interactive?: boolean } = {}) {
  const mapRef = useRef<MLMap | null>(null);
  const libRef = useRef<ML | null>(null);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState('');
  const [kind, setKindState] = useState<BaseKind>(DEFAULT_KIND);
  const optsRef = useRef(opts);
  const failedKey = useRef(false);

  useEffect(() => {
    let disposed = false;
    let map: MLMap | undefined;
    // نبدأ تحميل ملف الستايل بالتوازي مع تحميل مكتبة الخريطة (بدل الانتظار واحداً بعد الآخر)
    const styleUrl = styleFor(DEFAULT_KIND);
    if (typeof styleUrl === 'string') { try { void fetch(styleUrl); } catch { /* تجاهل */ } }
    // لو الخريطة لم تجهز خلال 10 ثوان نعرض رسالة واضحة ونعيد المحاولة مرة واحدة
    const slow = setTimeout(() => {
      if (disposed || !map || map.loaded()) return;
      setNotice('الخريطة بطيئة أو الإنترنت ضعيف. نعيد المحاولة...');
      try { map.setStyle(styleFor(DEFAULT_KIND, !failedKey.current)); } catch { /* تجاهل */ }
    }, 10000);
    (async () => {
      const mod = await import('maplibre-gl');
      const ml = ((mod as unknown as { default?: ML }).default ?? mod) as ML;
      if (disposed || !container.current) return;
      libRef.current = ml;
      try {
        if (ml.getRTLTextPluginStatus() === 'unavailable') {
          ml.setRTLTextPlugin('https://unpkg.com/@mapbox/mapbox-gl-rtl-text@0.2.3/mapbox-gl-rtl-text.min.js', true);
        }
      } catch { /* الأسماء العربية قد تظهر متقطعة فقط */ }

      map = new ml.Map({
        container: container.current,
        style: styleFor(DEFAULT_KIND),
        center: optsRef.current.center ?? DEFAULT_CENTER,
        zoom: optsRef.current.zoom ?? 13,
        maxZoom: 19,
        interactive: optsRef.current.interactive ?? true,
        attributionControl: { compact: true },
      });
      if (optsRef.current.interactive !== false) map.addControl(new ml.NavigationControl({ showCompass: false }), 'top-left');

      let failed = false;
      map.on('error', (ev) => {
        const st = (ev as unknown as { error?: { status?: number } }).error?.status;
        if ((st === 401 || st === 403) && (MAPBOX_TOKEN || MAPTILER_KEY) && !failed) {
          failed = true; failedKey.current = true;
          setNotice(MAPTILER_KEY ? 'مفتاح MapTiler مرفوض. تظهر خريطة بديلة مؤقتة.' : 'مفتاح Mapbox مرفوض. تظهر خريطة بديلة مؤقتة.');
          map?.setStyle(MAPTILER_KEY ? styleFor(DEFAULT_KIND, false) : OSM_STYLE);
        }
      });
      map.on('style.load', () => {
        map?.getStyle().layers.forEach((ly) => {
          if (ly.type === 'symbol' && (ly.layout as Record<string, unknown> | undefined)?.['text-field']) {
            try { map?.setLayoutProperty(ly.id, 'text-field', ['coalesce', ['get', 'name:ar'], ['get', 'name'], ['get', 'name:latin']]); } catch { /* تجاهل */ }
          }
        });
      });
      map.on('load', () => { clearTimeout(slow); if (!disposed) { setReady(true); setNotice((n) => (n.startsWith('الخريطة بطيئة') ? '' : n)); } });
      mapRef.current = map;
    })();

    return () => {
      disposed = true;
      clearTimeout(slow);
      mapRef.current = null;
      setReady(false);
      map?.remove();
    };
  }, [container]);

  const setKind = useCallback((k: BaseKind) => {
    setKindState(k);
    mapRef.current?.setStyle(styleFor(k, !notice));
  }, [notice]);

  return { mapRef, libRef, ready, notice, kind, setKind, hasKey: !!(MAPBOX_TOKEN || MAPTILER_KEY) };
}
