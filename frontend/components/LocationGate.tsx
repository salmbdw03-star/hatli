'use client';

import { useCallback, useEffect, useState } from 'react';
import { locationWasOk, markLocationOk } from '@/lib/geo';

type Perm = 'checking' | 'granted' | 'prompt' | 'denied' | 'insecure' | 'unsupported';

function device(): 'ios' | 'android' | 'desktop' {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

const STEPS: Record<'ios' | 'android' | 'desktop', string[]> = {
  ios: [
    'افتح الإعدادات في الآيفون ← الخصوصية والأمان ← خدمات الموقع، وتأكد أنها مفعّلة.',
    'انزل إلى Safari (أو التطبيق المثبّت) واختر «أثناء استخدام التطبيق».',
    'ارجع إلى هاتلي وحدّث الصفحة.',
  ],
  android: [
    'اضغط على أيقونة القفل أو الإعدادات يسار عنوان الموقع.',
    'اختر الأذونات ← الموقع ← السماح.',
    'تأكد أن GPS مفعّل في الجوال، ثم حدّث الصفحة.',
  ],
  desktop: [
    'اضغط على أيقونة القفل 🔒 يسار عنوان الموقع.',
    'اختر الموقع ← السماح.',
    'حدّث الصفحة.',
  ],
};

/** يشرح للمندوب لماذا نحتاج الموقع، ويطلب الإذن بضغطة، ويرشده بخطوات واضحة إن رفضه */
export function LocationGate({ role = 'driver' }: { role?: 'driver' | 'company' }) {
  const company = role === 'company';
  const [perm, setPerm] = useState<Perm>('checking');
  const [dev, setDev] = useState<'ios' | 'android' | 'desktop'>('desktop');
  const [busy, setBusy] = useState(false);

  const check = useCallback(async () => {
    try { if (sessionStorage.getItem('hatli_guest')) { setPerm('granted'); return; } } catch { /* تجاهل */ }
    setDev(device());
    if (!navigator.geolocation) { setPerm('unsupported'); return; }
    if (!window.isSecureContext) { setPerm('insecure'); return; }
    try {
      const st = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
      // سفاري يُرجع «prompt» حتى بعد السماح: إن سبق أن اشتغل الموقع فلا نزعج المستخدم من جديد (إلا لو حُظر فعلاً)
      const apply = () => setPerm(st.state === 'prompt' && locationWasOk() ? 'granted' : (st.state as Perm));
      apply();
      st.onchange = apply;
    } catch {
      setPerm(locationWasOk() ? 'granted' : 'prompt'); // متصفح لا يدعم الاستعلام عن الإذن (مثل بعض إصدارات سفاري)
    }
  }, []);

  useEffect(() => { void check(); }, [check]);

  function ask() {
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      () => { markLocationOk(); setBusy(false); setPerm('granted'); },
      (err) => { setBusy(false); setPerm(err.code === err.PERMISSION_DENIED ? 'denied' : 'prompt'); },
      { enableHighAccuracy: true, timeout: 20000 },
    );
  }

  if (perm === 'checking' || perm === 'granted') return null;

  if (perm === 'insecure') {
    return (
      <section className="card stack loc-gate">
        <strong>الموقع يحتاج رابطاً آمناً</strong>
        <p className="small muted">افتح التطبيق من الرابط الرسمي (يبدأ بـ https) حتى يعمل تحديد الموقع.</p>
      </section>
    );
  }
  if (perm === 'unsupported') {
    return (
      <section className="card stack loc-gate">
        <strong>جهازك لا يدعم تحديد الموقع</strong>
        <p className="small muted">جرّب متصفحاً آخر مثل كروم أو سفاري.</p>
      </section>
    );
  }
  if (perm === 'denied') {
    return (
      <section className="card stack loc-gate warn">
        <strong>الموقع محظور</strong>
        <p className="small muted">{company ? 'لن نستطيع تحديد موقعك تلقائياً، وسيصعب على المندوب الوصول إليك. اتبع هذه الخطوات:' : 'لن تصلك طلبات حتى تسمح بالموقع. اتبع هذه الخطوات:'}</p>
        <ol className="loc-steps">{STEPS[dev].map((s) => <li key={s}>{s}</li>)}</ol>
        <button type="button" className="btn ghost" onClick={() => location.reload()}>سمحت، حدّث الصفحة</button>
      </section>
    );
  }
  return (
    <section className="card stack loc-gate">
      <strong>{company ? 'افتح موقعك ليصلك المندوب بسهولة' : 'نحتاج موقعك لتصلك الطلبات القريبة'}</strong>
      <p className="small muted">{company
        ? 'نحدد موقعك تلقائياً عند طلب مندوب، فيجد نقطة الاستلام بدقة ويصلك أسرع. نستخدم موقعك فقط عند إنشاء الطلب.'
        : 'نرسل الطلبات لأقرب مندوب، ونتأكد من وصولك لنقطة الاستلام والتسليم. لا نستخدم موقعك إلا وأنت متاح.'}</p>
      <button type="button" className="btn primary" disabled={busy} onClick={ask}>{busy ? 'بانتظار موافقتك...' : 'تفعيل الموقع'}</button>
      <p className="small muted">سيظهر مربع من المتصفح، اضغط «سماح».</p>
    </section>
  );
}
