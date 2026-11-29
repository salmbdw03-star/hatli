'use client';

import { FormEvent, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { SessionUser, useAuth } from '@/lib/auth';

/** حساب الأدمن: تغيير رقم الدخول وكلمة السر، كل واحد يتطلب كلمة السر الحالية */
export function AdminAccount() {
  const { user, setSession } = useAuth();
  const [curP, setCurP] = useState('');
  const [phone, setPhone] = useState('');
  const [curS, setCurS] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [msgP, setMsgP] = useState<{ ok: boolean; text: string } | null>(null);
  const [msgS, setMsgS] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState('');

  async function savePhone(e: FormEvent) {
    e.preventDefault();
    setMsgP(null); setBusy('p');
    try {
      const r = await api<{ token: string; user: SessionUser }>('/auth/change-phone', { method: 'POST', body: { current: curP, phone } });
      setSession(r);
      setMsgP({ ok: true, text: 'تم تغيير الرقم. استعمله في الدخول من الآن.' });
      setCurP(''); setPhone('');
    } catch (err) { setMsgP({ ok: false, text: err instanceof ApiError ? err.message : 'تعذر الحفظ' }); }
    setBusy('');
  }

  async function saveSecret(e: FormEvent) {
    e.preventDefault();
    setMsgS(null);
    if (next.length < 12) return setMsgS({ ok: false, text: 'كلمة السر يجب ألا تقل عن 12 حرفاً' });
    if (next !== again) return setMsgS({ ok: false, text: 'تأكيد كلمة السر غير مطابق' });
    setBusy('s');
    try {
      const r = await api<{ token: string; user: SessionUser }>('/auth/change-secret', { method: 'POST', body: { current: curS, next } });
      setSession(r);
      setMsgS({ ok: true, text: 'تم تغيير كلمة السر.' });
      setCurS(''); setNext(''); setAgain('');
    } catch (err) { setMsgS({ ok: false, text: err instanceof ApiError ? err.message : 'تعذر الحفظ' }); }
    setBusy('');
  }

  return (
    <>
      <form className="card stack" onSubmit={savePhone} noValidate>
        <span className="section-title">رقم الدخول (الإدارة)</span>
        <p className="small muted">رقمك الحالي: <b className="num ltr">{user?.phone}</b></p>
        <div className="field"><label htmlFor="ap-new">الرقم الجديد</label>
          <input id="ap-new" className="input ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="09XXXXXXXX" /></div>
        <div className="field"><label htmlFor="ap-cur">كلمة السر الحالية</label>
          <input id="ap-cur" className="input ltr" type="password" autoComplete="current-password" value={curP} onChange={(e) => setCurP(e.target.value)} /></div>
        {msgP && <div className={msgP.ok ? 'notice' : 'alert'} role="status">{msgP.text}</div>}
        <button className="btn primary" type="submit" disabled={busy === 'p' || !phone || !curP}>{busy === 'p' ? 'جارٍ الحفظ...' : 'تغيير الرقم'}</button>
      </form>

      <form className="card stack" onSubmit={saveSecret} noValidate>
        <span className="section-title">كلمة سر الأدمن</span>
        <div className="field"><label htmlFor="as-cur">كلمة السر الحالية</label>
          <input id="as-cur" className="input ltr" type="password" autoComplete="current-password" value={curS} onChange={(e) => setCurS(e.target.value)} /></div>
        <div className="field"><label htmlFor="as-new">كلمة السر الجديدة (12 حرفاً على الأقل)</label>
          <input id="as-new" className="input ltr" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></div>
        <div className="field"><label htmlFor="as-again">تأكيد كلمة السر</label>
          <input id="as-again" className="input ltr" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></div>
        {msgS && <div className={msgS.ok ? 'notice' : 'alert'} role="status">{msgS.text}</div>}
        <button className="btn primary" type="submit" disabled={busy === 's' || !curS || !next || !again}>{busy === 's' ? 'جارٍ الحفظ...' : 'تغيير كلمة السر'}</button>
      </form>
    </>
  );
}
