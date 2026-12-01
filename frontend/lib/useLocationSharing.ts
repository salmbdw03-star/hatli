'use client';

import { useEffect, useState } from 'react';
import { api } from './api';
import { markLocationOk } from './geo';

/** يرسل موقع المندوب للخادم كل ~4 ثوان ما دام متاحاً والصفحة مفتوحة */
export function useLocationSharing(enabled: boolean) {
  const [error, setError] = useState('');
  const [last, setLast] = useState<{ lat: number; lng: number; heading?: number | null } | null>(null);
  const [tick, setTick] = useState(0);
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [sendError, setSendError] = useState('');

  useEffect(() => {
    if (!enabled) return;
    try { if (sessionStorage.getItem('hatli_guest')) return; } catch { /* غير متاح */ }
    if (!navigator.geolocation) { setError('جهازك لا يدعم تحديد الموقع'); return; }
    let lastSent = 0;
    const id = navigator.geolocation.watchPosition(
      (p) => {
        markLocationOk();
        setError('');
        const pos = { lat: p.coords.latitude, lng: p.coords.longitude };
        const h = p.coords.heading;
        setLast({ ...pos, heading: typeof h === 'number' && Number.isFinite(h) ? h : null });
        const now = Date.now();
        if (now - lastSent < 4000) return;
        lastSent = now;
        api('/driver/location', { method: 'POST', body: pos })
          .then(() => { setSentAt(Date.now()); setSendError(''); })
          .catch((e) => setSendError(e instanceof Error ? e.message : 'تعذر الإرسال'));
      },
      (err) => setError(err.code === err.PERMISSION_DENIED
        ? 'فعّل إذن الموقع من إعدادات المتصفح حتى تصلك الطلبات'
        : 'تعذر تحديد موقعك، تأكد من تشغيل GPS'),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [enabled, tick]);

  /** يعيد بدء التتبع بعد أن يسمح المستخدم بالإذن */
  const restart = () => setTick((t) => t + 1);

  return { error, last, restart, sentAt, sendError };
}
