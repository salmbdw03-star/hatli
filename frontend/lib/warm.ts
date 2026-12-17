/** يحمّل كود الخريطة في الخلفية بعد ما تستقر الصفحة، فتفتح صفحة الخريطة فوراً بدل انتظار تحميل المكتبة (~700KB).
 *  لا يعمل على اتصال بطيء أو عند تفعيل «توفير البيانات». */
import { GOOGLE_KEY, MAPBOX_TOKEN } from './map';

let warmed = false;
export function warmMap() {
  if (warmed || typeof window === 'undefined' || (GOOGLE_KEY && !MAPBOX_TOKEN)) return;
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (c?.saveData || /(^|-)2g$/.test(c?.effectiveType ?? '')) return;
  warmed = true;
  const run = () => {
    void import('maplibre-gl').catch(() => undefined);
    void import('@/components/map/MapPicker').catch(() => undefined);
    void import('@/components/map/TrackMap').catch(() => undefined);
  };
  const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
  if (ric) ric(run, { timeout: 6000 }); else setTimeout(run, 3000);
}
