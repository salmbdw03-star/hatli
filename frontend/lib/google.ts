/* eslint-disable @typescript-eslint/no-explicit-any */
import { GOOGLE_KEY } from './map';

let loading: Promise<any> | null = null;
let authFailed = false;
const listeners = new Set<() => void>();

export const googleAuthFailed = () => authFailed;
export function onGoogleAuthFailure(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }

export const GOOGLE_AUTH_MESSAGE = 'تعذّر تشغيل خرائط جوجل: تأكد من المفتاح وتفعيل الفوترة والخدمات المطلوبة.';

/** يحمّل خرائط جوجل مرة واحدة ويعيد الكائن google */
export function loadGoogle(): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
  const w = window as any;
  if (w.google?.maps?.importLibrary) return Promise.resolve(w.google);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    w.gm_authFailure = () => { authFailed = true; listeners.forEach((f) => f()); };
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GOOGLE_KEY)}&v=weekly&loading=async&language=ar&region=LY`;
    s.async = true;
    s.onload = () => (w.google?.maps?.importLibrary ? resolve(w.google) : reject(new Error('google maps missing')));
    s.onerror = () => { loading = null; reject(new Error('google maps failed to load')); };
    document.head.appendChild(s);
  });
  return loading;
}

/** معرّف خريطة تجريبي يسمح بالعلامات المخصصة. يمكن استبداله لاحقاً بمعرّف من حسابك */
export const GOOGLE_MAP_ID = 'DEMO_MAP_ID';
