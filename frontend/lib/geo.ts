export interface Position { lat: number; lng: number }

const OK_KEY = 'hatli_loc_ok';
let okInMemory = false;

/** نتذكر أن الموقع اشتغل بنجاح، لأن بعض المتصفحات (سفاري) تُرجع «prompt» حتى بعد السماح، فتظهر بطاقة التفعيل بلا داعٍ */
export function markLocationOk() {
  okInMemory = true;
  try { sessionStorage.setItem(OK_KEY, '1'); } catch { /* غير متاح */ }
}
export function locationWasOk(): boolean {
  if (okInMemory) return true;
  try { return sessionStorage.getItem(OK_KEY) === '1'; } catch { return false; }
}

const LAST_KEY = 'hatli_last_pos';
/** آخر موقع معروف (يُحفظ بدقة تقريبية ~100م) ليبدأ الخريطة قريبة منك فوراً بدل انتظار GPS */
export function lastKnownPosition(): Position | null {
  try {
    const j = JSON.parse(localStorage.getItem(LAST_KEY) || 'null') as Position | null;
    return j && Number.isFinite(j.lat) && Number.isFinite(j.lng) ? j : null;
  } catch { return null; }
}
function rememberPosition(p: Position) {
  try { localStorage.setItem(LAST_KEY, JSON.stringify({ lat: Math.round(p.lat * 1000) / 1000, lng: Math.round(p.lng * 1000) / 1000 })); } catch { /* غير متاح */ }
}

/** موقع الجهاز الحالي. يرفض برسالة عربية مفهومة */
export function getPosition(): Promise<Position> {
  try { if (sessionStorage.getItem('hatli_guest')) return Promise.resolve({ lat: 32.1167, lng: 20.0667 }); } catch { /* غير متاح */ }
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('جهازك لا يدعم تحديد الموقع'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => { markLocationOk(); const pos = { lat: p.coords.latitude, lng: p.coords.longitude }; rememberPosition(pos); resolve(pos); },
      (err) => reject(new Error(
        err.code === err.PERMISSION_DENIED ? 'فعّل إذن الموقع للموقع من إعدادات المتصفح ثم حاول مرة أخرى' : 'تعذر تحديد موقعك، تأكد من تشغيل GPS',
      )),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 },
    );
  });
}

export function navigateUrl(p: { lat: number; lng: number }): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
}
