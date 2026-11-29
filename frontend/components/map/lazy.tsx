'use client';

import dynamic from 'next/dynamic';
import { GOOGLE_KEY, MAPBOX_TOKEN } from '@/lib/map';

const box = (h: number) => <div className="map-box" style={{ height: h }}><div className="map-loading">جارٍ تحميل الخريطة...</div></div>;

const LibreView = dynamic(() => import('./MapView'), { ssr: false, loading: () => box(260) });
const LibrePicker = dynamic(() => import('./MapPicker'), { ssr: false });
const LibreTrack = dynamic(() => import('./TrackMap'), { ssr: false, loading: () => box(300) });
const GoogleView = dynamic(() => import('./GoogleMapView'), { ssr: false, loading: () => box(260) });
const GooglePicker = dynamic(() => import('./GoogleMapPicker'), { ssr: false });

/** Mapbox إن وُجد مفتاحه، ثم Google، وإلا MapTiler/OpenStreetMap */
export const MapView = (GOOGLE_KEY && !MAPBOX_TOKEN) ? GoogleView : LibreView;
export const MapPicker = (GOOGLE_KEY && !MAPBOX_TOKEN) ? GooglePicker : LibrePicker;
export type { MapMarker } from './MapView';

/** خريطة التتبع (سيارة ناعمة + مسار + كاميرا تلقائية). تعمل بـ MapLibre دائماً */
export const TrackMap = LibreTrack;
export type { TrackStats } from './TrackMap';
