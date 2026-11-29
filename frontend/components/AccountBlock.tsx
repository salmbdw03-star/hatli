'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { localPhone } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { ContactSupport } from './ContactSupport';
import { PhotoPicker } from './PhotoPicker';
import { InstallCard, PushCard } from './PwaCards';
import { Field, Sheet } from './ui';

/** بطاقة الحساب: الاسم والهاتف، رقم الدعم، تغيير الرمز، الخروج */
export function AccountBlock() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState('');
  const [place, setPlace] = useState('');
  const act = useAction();
  const support = useApi<{ phone: string }>(user?.guest ? null : '/me/support');

  return (
    <>
    <PushCard />
    <InstallCard />
    <section className="card stack">
      <div className="row">
        {user?.guest ? <span className="avatar" aria-hidden="true">{user.name.charAt(0)}</span>
          : <PhotoPicker name={user?.name ?? ''} photoUrl={user?.photoUrl} endpoint="/me/photo" withButtons onDone={() => window.location.reload()} />}
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 700, fontSize: 18 }}>{user?.name}</div>
          {user?.phone && <div className="muted ltr-text">{localPhone(user.phone)}</div>}
        </div>
      </div>
      {support.data?.phone && (
        <a className="btn ghost" href={`tel:${support.data.phone}`}>اتصل بالدعم · <span className="ltr-text">{support.data.phone}</span></a>
      )}
      {!user?.guest && (user?.role === 'DRIVER' || user?.role === 'COMPANY') && (
        <ContactSupport kind={user.role === 'DRIVER' ? 'driver' : 'company'} label="راسل الدعم داخل التطبيق" />
      )}
      {!user?.guest && <button className="btn ghost" onClick={() => { setName(user?.name ?? ''); setPlace(''); act.setError(''); setEdit(true); }}>تعديل بياناتي</button>}
      {!user?.guest && <Link className="btn ghost" href="/change-secret">تغيير الرمز</Link>}
      <button className="btn outline-danger" onClick={() => { logout(); router.replace('/login'); }}>
        {user?.guest ? 'خروج من التجربة' : 'تسجيل الخروج'}
      </button>
    </section>

    <Sheet open={edit} onClose={() => setEdit(false)} title="تعديل بياناتي">
      <Field label="الاسم" value={name} onChange={setName} />
      {user?.role === 'COMPANY' && <Field label="وصف موقع الشركة (اتركه فارغاً بدون تغيير)" value={place} onChange={setPlace} />}
      <p className="small muted">لتغيير رقم الهاتف تواصل مع الإدارة.</p>
      {act.error && <div className="alert">{act.error}</div>}
      <button className="btn primary" disabled={act.busy || name.trim().length < 2} onClick={async () => {
        const ok = await act.run(() => api('/me/profile', { method: 'PATCH', body: { name: name.trim(), ...(place.trim() ? { locationText: place.trim() } : {}) } }));
        if (ok) window.location.reload();
      }}>{act.busy ? 'جارٍ الحفظ...' : 'حفظ'}</button>
      <button className="btn ghost" onClick={() => setEdit(false)}>إلغاء</button>
    </Sheet>
    </>
  );
}
