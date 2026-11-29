import { MAPBOX_TOKEN } from './map';

export interface LL { lat: number; lng: number }
export interface RouteInfo { coords: [number, number][]; km: number; minutes: number; real: boolean }

/** المسافة بخط مستقيم بالكيلومتر */
export function haversineKm(a: LL, b: LL): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** مسار القيادة بين نقطتين من Mapbox Directions. بدون مفتاح أو عند الفشل: خط مستقيم وتقدير تقريبي */
export async function fetchRoute(from: LL, to: LL): Promise<RouteInfo> {
  const straight = (): RouteInfo => {
    const km = haversineKm(from, to) * 1.3;
    return { coords: [[from.lng, from.lat], [to.lng, to.lat]], km, minutes: Math.max(1, Math.round((km / 30) * 60)), real: false };
  };
  if (!MAPBOX_TOKEN) return straight();
  try {
    const u = `https://api.mapbox.com/directions/v5/mapbox/driving/${from.lng},${from.lat};${to.lng},${to.lat}` +
      `?geometries=geojson&overview=full&access_token=${MAPBOX_TOKEN}`;
    const j = await (await fetch(u)).json();
    const r = j.routes?.[0];
    if (!r) return straight();
    return { coords: r.geometry.coordinates, km: r.distance / 1000, minutes: Math.max(1, Math.round(r.duration / 60)), real: true };
  } catch {
    return straight();
  }
}
