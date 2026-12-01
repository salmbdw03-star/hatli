import { haversineKm } from './route';
import { DriverActiveTrip, Point } from './types';

/** نفس مسافة «نفس المكان» في الخادم (100 متر) */
const SAME_PLACE_M = 100;

/** محطة واحدة على طريق المندوب: استلام أو تسليم لمشوار أو أكثر في نفس المكان */
export interface Stop {
  kind: 'pickup' | 'drop';
  trips: DriverActiveTrip[];
  target: Point;
}

/**
 * المحطة التالية: كل الاستلامات أولاً (الأقرب فالأقرب)، وبعدها التسليمات (الأقرب فالأقرب).
 * مشاوير نفس المجموعة في نفس المكان (داخل 100 م) تصير محطة واحدة بزر واحد.
 * prefer: المحطة المختارة سابقاً تبقى حتى تنتهي، حتى لا تتبدل أثناء حركة المندوب.
 */
export function nextStop(all: DriverActiveTrip[], me: { lat: number; lng: number } | null, prefer?: string | null): Stop | null {
  const heading = all.filter((t) => t.status === 'HEADING_TO_PICKUP');
  const kind: 'pickup' | 'drop' = heading.length > 0 ? 'pickup' : 'drop';
  const pool = kind === 'pickup' ? heading : all.filter((t) => t.status === 'PICKED_UP');
  if (pool.length === 0) return null;
  const at = (t: DriverActiveTrip) => (kind === 'pickup' ? t.pickup : t.drop);

  const groups: DriverActiveTrip[][] = [];
  for (const t of pool) {
    const g = groups.find((x) => x[0].groupId !== null && x[0].groupId === t.groupId
      && haversineKm(at(x[0]), at(t)) * 1000 <= SAME_PLACE_M);
    if (g) g.push(t); else groups.push([t]);
  }

  let pick = prefer ? groups.find((g) => g[0].id === prefer) : undefined;
  if (!pick) {
    pick = groups[0];
    if (me) {
      let best = Infinity;
      for (const g of groups) {
        const d = haversineKm(me, at(g[0]));
        if (d < best) { best = d; pick = g; }
      }
    }
  }
  return { kind, trips: pick as DriverActiveTrip[], target: at((pick as DriverActiveTrip[])[0]) };
}
