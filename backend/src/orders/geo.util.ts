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

/** مشوارا نفس الطلب يُعدّان «نفس المكان» إن تقاربت نقطتا الاستلام (أو التسليم) داخل هذه المسافة بالمتر */
export const GROUP_RADIUS_M = 100;

/**
 * يقسّم مشاوير الطلب إلى مجموعات: مشوارا الاستلام المتقارب أو التسليم المتقارب يدخلان نفس المجموعة (وتنتقل العلاقة بالسلسلة).
 * يرجع رقم المجموعة لكل مشوار، بنفس ترتيب المدخلات.
 */
export function clusterTrips(items: { pickup: { lat: number; lng: number }; drop: { lat: number; lng: number } }[]): number[] {
  const parent = items.map((_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      const samePickup = distanceMeters(a.pickup.lat, a.pickup.lng, b.pickup.lat, b.pickup.lng) <= GROUP_RADIUS_M;
      const sameDrop = distanceMeters(a.drop.lat, a.drop.lng, b.drop.lat, b.drop.lng) <= GROUP_RADIUS_M;
      if (samePickup || sameDrop) parent[find(j)] = find(i);
    }
  }
  return items.map((_, i) => find(i));
}
