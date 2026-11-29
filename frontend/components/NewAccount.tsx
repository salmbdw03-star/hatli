'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';
import { AdminPage } from './AdminPage';
import { CopyButton, Field } from './ui';
import { api, ApiError } from '@/lib/api';
import { CreatedAccount, Kind } from '@/lib/types';

export function NewAccount({ kind }: { kind: Kind }) {
  const isDriver = kind === 'DRIVER';
  const base = isDriver ? '/admin/drivers' : '/admin/companies';
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [vehicleType, setVehicleType] = useState('');
  const [plateNumber, setPlateNumber] = useState('');
  const [locationText, setLocationText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<CreatedAccount | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = isDriver
        ? { name, phone, vehicleType, plateNumber }
        : { name, phone, locationText };
      setCreated(await api<CreatedAccount>(base, { method: 'POST', body }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر الإنشاء');
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    return (
      <AdminPage title="تم إنشاء الحساب">
        <div className="card stack">
          <p>رمز الدخول لـ <strong>{name}</strong>:</p>
          <div className="code-box">{created.code}</div>
          <p className="small muted">يظهر هذا الرمز <strong>مرة واحدة فقط</strong>. أرسله الآن عبر واتساب. وإن ضاع، تقدر تعيّن رمزاً جديداً من صفحة الحساب.</p>
          <a className="btn primary" href={created.whatsappUrl} target="_blank" rel="noopener noreferrer">إرسال عبر واتساب</a>
          <CopyButton text={created.code} label="نسخ الرمز" />
          <Link href={`${base}/${created.id}`} className="btn ghost">فتح صفحة الحساب</Link>
          <Link href={base} className="btn ghost">العودة للقائمة</Link>
        </div>
      </AdminPage>
    );
  }

  return (
    <AdminPage back={base} title={isDriver ? 'إضافة مندوب' : 'إضافة شركة'}>
      <form className="card stack" onSubmit={submit} noValidate>
        <Field label={isDriver ? 'اسم المندوب' : 'اسم الشركة'} value={name} onChange={setName} />
        <Field label="رقم الهاتف" value={phone} onChange={setPhone} ltr inputMode="tel" placeholder="09XXXXXXXX" />
        {isDriver ? (
          <>
            <Field label="نوع المركبة" value={vehicleType} onChange={setVehicleType} placeholder="مثال: دراجة نارية" />
            <Field label="رقم اللوحة" value={plateNumber} onChange={setPlateNumber} />
          </>
        ) : (
          <Field label="وصف الموقع" value={locationText} onChange={setLocationText} placeholder="مثال: شارع جمال عبد الناصر، قرب ..." />
        )}
        {error && <div className="alert" role="alert">{error}</div>}
        <button className="btn primary" type="submit" disabled={busy || !name.trim() || !phone.trim() || (isDriver ? !vehicleType.trim() || !plateNumber.trim() : !locationText.trim())}>
          {busy ? 'جارٍ الإنشاء...' : 'إنشاء الحساب'}
        </button>
      </form>
    </AdminPage>
  );
}
