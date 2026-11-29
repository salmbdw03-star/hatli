'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { Wordmark } from '@/components/Wordmark';
import { api, ApiError } from '@/lib/api';
import { homePath, SessionUser, useAuth } from '@/lib/auth';

export default function ChangeSecretPage() {
  const { user, loading, setSession, logout } = useAuth();
  const router = useRouter();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!user || user.guest) router.replace('/login');
  }, [loading, user, router]);

  const minLength = user?.role === 'ADMIN' ? 12 : 8;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (next.length < minLength) return setError(`الرمز الجديد يجب ألا يقل عن ${minLength} أحرف`);
    if (next !== again) return setError('تأكيد الرمز غير مطابق');
    setBusy(true);
    try {
      const result = await api<{ token: string; user: SessionUser }>('/auth/change-secret', {
        method: 'POST', body: { current, next },
      });
      setSession(result);
      router.replace(homePath(result.user.role));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'حدث خطأ غير متوقع');
      setBusy(false);
    }
  }

  if (!user) return <div className="splash"><Wordmark big /></div>;

  return (
    <main className="page">
      <div className="login-top">
        <Wordmark />
        <h1 style={{ fontSize: 26 }}>اختر رمزك الخاص</h1>
        <p>الرمز الذي وصلك مؤقت. اختر رمزاً جديداً لا يعرفه غيرك.</p>
      </div>
      <form className="card stack" onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="cur">الرمز الحالي</label>
          <input id="cur" className="input ltr" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="new">الرمز الجديد ({minLength} أحرف على الأقل)</label>
          <input id="new" className="input ltr" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="again">تأكيد الرمز الجديد</label>
          <input id="again" className="input ltr" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} required />
        </div>
        {error && <div className="alert" role="alert">{error}</div>}
        <button className="btn primary" type="submit" disabled={busy || !current || !next || !again}>
          {busy ? 'جارٍ الحفظ...' : 'حفظ ومتابعة'}
        </button>
        <button className="btn ghost" type="button" onClick={() => { logout(); router.replace('/login'); }}>
          خروج
        </button>
      </form>
    </main>
  );
}
