const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;

/** المسافة بالمتر بين نقطتين (خط مستقيم) */
export function distanceMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** تقدير مسافة الطريق: الخط المستقيم × معامل. يُستبدل بمسافة الخريطة عند ربطها */
export const ROAD_FACTOR = 1.3;
