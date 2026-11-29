export interface Position { lat: number; lng: number }

/** موقع الجهاز الحالي. يرفض برسالة عربية مفهومة */
export function getPosition(): Promise<Position> {
  try { if (sessionStorage.getItem('hatli_guest')) return Promise.resolve({ lat: 32.1167, lng: 20.0667 }); } catch { /* غير متاح */ }
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('جهازك لا يدعم تحديد الموقع'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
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
