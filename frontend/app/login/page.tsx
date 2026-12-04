'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { InstallBar } from '@/components/InstallBar';
import { Wordmark } from '@/components/Wordmark';
import { api, ApiError } from '@/lib/api';
import { homePath, useAuth } from '@/lib/auth';
import { SUPPORT_PHONE } from '@/lib/config';

export default function LoginPage() {
  const { user, loading, login, enterAsGuest } = useAuth();
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [supportPhone, setSupportPhone] = useState(SUPPORT_PHONE);
  // رقم الدعم من إعدادات الأدمن، وإن لم يتوفر نبقى على الرقم الافتراضي
  useEffect(() => { api<{ phone: string }>('/auth/support', { auth: false }).then((r) => { if (r.phone) setSupportPhone(r.phone); }).catch(() => undefined); }, []);
  const [secret, setSecret] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [guestOpen, setGuestOpen] = useState(false);

  useEffect(() => {
    if (!loading && user) router.replace(homePath(user.role));
  }, [loading, user, router]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const u = await login(phone, secret);
      router.replace(u.mustChangeSecret ? '/change-secret' : homePath(u.role));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'حدث خطأ غير متوقع');
      setBusy(false);
    }
  }

  function guest(role: 'COMPANY' | 'DRIVER') {
    enterAsGuest(role);
    router.replace(homePath(role));
  }

  return (
    <>
      <div className="top-safe"><InstallBar /></div>
    <main className="page login">
      <div className="login-bg" aria-hidden="true">
        <span className="orb a" />
        <span className="orb b" />
      </div>

      <div className="login-top">
        <div className="reveal" style={{ '--d': '0ms' } as React.CSSProperties}><Wordmark big /></div>
        <p className="reveal" style={{ '--d': '120ms' } as React.CSSProperties}>توصيل سريع، وبنظام مرتب.</p>
      </div>

      <form className="card stack reveal" style={{ '--d': '240ms' } as React.CSSProperties} onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="phone">رقم الهاتف</label>
          <input
            id="phone" className="input ltr" type="tel" inputMode="tel" autoComplete="username"
            placeholder="09XXXXXXXX" value={phone} onChange={(e) => setPhone(e.target.value)} required
          />
        </div>

        <div className="field">
          <label htmlFor="secret">الرمز أو كلمة السر</label>
          <div className="input-wrap">
            <input
              id="secret" className="input ltr has-action" type={show ? 'text' : 'password'}
              autoComplete="current-password" autoCapitalize="off" autoCorrect="off" spellCheck={false}
              value={secret} onChange={(e) => setSecret(e.target.value)} required
            />
            <button type="button" className="input-action" onClick={() => setShow((v) => !v)}>
              {show ? 'إخفاء' : 'إظهار'}
            </button>
          </div>
        </div>

        {error && <div className="alert" role="alert">{error}</div>}

        <button className="btn primary" type="submit" disabled={busy || !phone.trim() || !secret}>
          {busy ? 'جارٍ الدخول...' : 'دخول'}
        </button>

        <div className="divider">أو</div>

        <button type="button" className="btn ghost" onClick={() => setGuestOpen(true)}>
          دخول كزائر
        </button>
      </form>

      <div className="support small muted reveal" style={{ '--d': '380ms' } as React.CSSProperties}>
        <span>الحسابات تُنشأ من الإدارة فقط.</span>
        <span>للاشتراك أو الدعم تواصل معنا:</span>
        <a href={`tel:${supportPhone}`}>{supportPhone}</a>
      </div>

      {guestOpen && (
        <div className="sheet-backdrop" onClick={() => setGuestOpen(false)}>
          <div className="sheet stack" role="dialog" aria-modal="true" aria-label="الدخول كزائر" onClick={(e) => e.stopPropagation()}>
            <div className="grab" />
            <div>
              <h2 style={{ fontSize: 20 }}>الدخول كزائر</h2>
              <p className="muted small">تجربة كاملة ببيانات وهمية، لا تؤثر على النظام الحقيقي.</p>
            </div>
            <button className="choice" onClick={() => guest('COMPANY')}>
              <span className="icon" aria-hidden="true">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 21V8l8-5 8 5v13"/><path d="M9 21v-6h6v6"/></svg>
              </span>
              <span><strong>زائر كشركة</strong><span className="sub">اطلب مشاوير وتابع المندوب والمحفظة</span></span>
            </button>
            <button className="choice" onClick={() => guest('DRIVER')}>
              <span className="icon" aria-hidden="true">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M9 17h6M6 14l3-6h4l3 6M13 8l2-3h3"/></svg>
              </span>
              <span><strong>زائر كمندوب</strong><span className="sub">استقبل الطلبات وتابع الأرباح</span></span>
            </button>
            <button className="btn ghost" onClick={() => setGuestOpen(false)}>إلغاء</button>
          </div>
        </div>
      )}
    </main>
    </>
  );
}
