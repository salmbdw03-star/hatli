'use client';

import { useCallback, useEffect, useState } from 'react';
import { AdminPage } from './AdminPage';
import { SendMessageSheet } from './SendMessageSheet';
import { PhotoPicker } from './PhotoPicker';
import { ConfirmSheet, CopyButton, Field, Sheet, StatusBadge } from './ui';
import { api, ApiError } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { formatDateTime, formatMoney, LEDGER_LABELS, localPhone } from '@/lib/format';
import { AccountDetail as Detail, CreatedAccount, Kind, Statement } from '@/lib/types';

type Dialog = null | 'money' | 'suspend' | 'reset' | 'edit' | 'message' | 'code';

export function AccountDetail({ kind, id }: { kind: Kind; id: string }) {
  const isDriver = kind === 'DRIVER';
  const base = isDriver ? '/admin/drivers' : '/admin/companies';

  const [data, setData] = useState<Detail | null>(null);
  const minTopup = useApi<{ minTopup?: number }>('/me/support', 30000).data?.minTopup;
  const [statement, setStatement] = useState<Statement | null>(null);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const [newCode, setNewCode] = useState<CreatedAccount | null>(null);

  // نموذج المال
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  // نموذج التعديل
  const [form, setForm] = useState({ name: '', phone: '', vehicleType: '', plateNumber: '', locationText: '' });

  const load = useCallback(async () => {
    try {
      const [d, s] = await Promise.all([
        api<Detail>(`${base}/${id}`),
        api<Statement>(`/admin/users/${id}/statement`),
      ]);
      setData(d);
      setStatement(s);
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'تعذر التحميل');
    }
  }, [base, id]);

  useEffect(() => { load(); }, [load]);

  function open(d: Dialog) {
    setDialogError('');
    setAmount('');
    setNote('');
    if (d === 'edit' && data) {
      setForm({
        name: data.name, phone: localPhone(data.phone),
        vehicleType: data.driver?.vehicleType ?? '', plateNumber: data.driver?.plateNumber ?? '',
        locationText: data.company?.locationText ?? '',
      });
    }
    setDialog(d);
  }
  
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setDialogError('');
    try {
      await fn();
    } catch (e) {
      setDialogError(e instanceof ApiError ? e.message : 'تعذر تنفيذ العملية');
    } finally {
      setBusy(false);
    }
  }

  const submitMoney = () => run(async () => {
    await api(`${base}/${id}/${isDriver ? 'withdraw' : 'topup'}`, { method: 'POST', body: { amount: amount.trim(), note: note.trim() || undefined } });
    setDialog(null);
    await load();
  });

  const toggleStatus = () => run(async () => {
    await api(`/admin/users/${id}/status`, { method: 'POST', body: { status: data?.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE' } });
    setDialog(null);
    await load();
  });

  const resetCode = () => run(async () => {
    const res = await api<CreatedAccount>(`/admin/users/${id}/reset-code`, { method: 'POST' });
    setNewCode(res);
    setDialog('code');
  });

  const saveEdit = () => run(async () => {
    const body: Record<string, string> = { name: form.name, phone: form.phone };
    if (isDriver) { body.vehicleType = form.vehicleType; body.plateNumber = form.plateNumber; }
    else body.locationText = form.locationText;
    await api(`/admin/users/${id}`, { method: 'PATCH', body });
    setDialog(null);
    await load();
  });

  return (
    <AdminPage back={base} title={data?.name ?? ' '}>
      {error && <div className="alert">{error}</div>}

      {data && (
        <>
          <section className="card stack">
            <div className="row">
              <PhotoPicker name={data.name} photoUrl={data.photoUrl} endpoint={`/admin/users/${id}/photo`} onDone={load} />
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 18 }}>{data.name}</div>
                <div className="muted ltr-text">{localPhone(data.phone)}</div>
              </div>
              <StatusBadge status={data.status} />
            </div>
            {isDriver && data.driver && (
              <>
                <div className="kv"><span className="k">المركبة</span><span>{data.driver.vehicleType}</span></div>
                <div className="kv"><span className="k">رقم اللوحة</span><span>{data.driver.plateNumber}</span></div>
                <div className="kv"><span className="k">الحالة الآن</span><span>{data.driver.isAvailable ? 'متاح' : 'غير متاح'}</span></div>
                <div className="kv"><span className="k">التقييم</span><span>{data.rating?.avg != null ? `★ ${data.rating.avg.toFixed(1)} (${data.rating.count})` : 'لا تقييمات بعد'}</span></div>
              </>
            )}
            {!isDriver && data.company && (
              <div className="kv"><span className="k">الموقع</span><span>{data.company.locationText}</span></div>
            )}
            <div className="kv"><span className="k">تاريخ الإنشاء</span><span>{formatDateTime(data.createdAt)}</span></div>
          </section>

          <section className="card stack">
            <span className="label">رصيد المحفظة</span>
            <span className="big-number">{formatMoney(data.wallet?.balance)}</span>
            {data.wallet && Number(data.wallet.debt) > 0 && (
              <div className="alert">عليه اشتراك شهري غير مسدد: {formatMoney(data.wallet.debt)}. يُخصم عند الشحن القادم.</div>
            )}
            <button className="btn primary" onClick={() => open('money')}>{isDriver ? 'تسجيل سحب نقدي' : 'شحن رصيد'}</button>
          </section>

          <section className="stack">
            <button className="btn ghost" onClick={() => open('message')}>إرسال رسالة</button>
            <button className="btn ghost" onClick={() => open('edit')}>تعديل البيانات</button>
            <button className="btn ghost" onClick={() => open('reset')}>إعادة تعيين رمز الدخول</button>
            <button className="btn outline-danger" onClick={() => open('suspend')}>
              {data.status === 'ACTIVE' ? 'إيقاف الحساب مؤقتاً' : 'إعادة تفعيل الحساب'}
            </button>
          </section>

          <section className="card stack">
            <span className="section-title">كشف الحساب</span>
            {statement && statement.entries.length === 0 && <div className="empty">لا توجد حركات بعد</div>}
            <ul className="ledger">
              {statement?.entries.map((e) => {
                const plus = !e.amount.startsWith('-');
                return (
                  <li key={e.id}>
                    <div>
                      <div>{e.note || LEDGER_LABELS[e.type] || e.type}</div>
                      <div className="small muted">{formatDateTime(e.createdAt)} · الرصيد بعدها {formatMoney(e.balanceAfter)}</div>
                    </div>
                    <span className={`amount ${plus ? 'plus' : 'minus'}`}>{plus ? '+' : ''}{formatMoney(e.amount)}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}

      {/* المال */}
      <Sheet open={dialog === 'money'} onClose={() => setDialog(null)} title={isDriver ? 'تسجيل سحب نقدي' : 'شحن رصيد'}>
        {isDriver && <p className="muted small">لا يمكن سحب أكثر من رصيد المندوب الحالي ({formatMoney(data?.wallet?.balance)}).</p>}
        {!isDriver && <p className="muted small">{minTopup ? `أقل مبلغ للشحن ${minTopup} دينار (حسب الإعدادات).` : 'أقل مبلغ للشحن حسب الإعدادات.'}</p>}
        <Field label="المبلغ (دينار)" value={amount} onChange={setAmount} ltr inputMode="decimal" />
        <Field label="ملاحظة (اختياري)" value={note} onChange={setNote} />
        {dialogError && <div className="alert">{dialogError}</div>}
        <button className="btn primary" disabled={busy || !amount.trim()} onClick={submitMoney}>{busy ? 'جارٍ التنفيذ...' : 'تأكيد'}</button>
        <button className="btn ghost" onClick={() => setDialog(null)}>إلغاء</button>
      </Sheet>

      {/* الإيقاف */}
      <ConfirmSheet
        open={dialog === 'suspend'} onClose={() => setDialog(null)} onConfirm={toggleStatus} busy={busy}
        danger={data?.status === 'ACTIVE'}
        title={data?.status === 'ACTIVE' ? 'إيقاف الحساب مؤقتاً' : 'إعادة تفعيل الحساب'}
        text={data?.status === 'ACTIVE'
          ? 'سيُسجَّل خروجه فوراً ولن يستطيع الدخول أو العمل حتى تعيد تفعيله.'
          : 'سيستطيع الدخول والعمل من جديد.'}
        confirmLabel={data?.status === 'ACTIVE' ? 'إيقاف' : 'تفعيل'}
      />

      {/* إعادة الرمز */}
      <ConfirmSheet
        open={dialog === 'reset'} onClose={() => setDialog(null)} onConfirm={resetCode} busy={busy}
        title="إعادة تعيين الرمز"
        text="سيُنشأ رمز جديد، ويتوقف الرمز القديم فوراً، وتبقى بيانات الحساب والمحفظة كما هي."
        confirmLabel="إنشاء رمز جديد"
      />
      <Sheet open={dialog === 'code'} onClose={() => { setDialog(null); setNewCode(null); }} title="الرمز الجديد">
        {newCode && (
          <>
            <div className="code-box">{newCode.code}</div>
            <p className="small muted">يظهر مرة واحدة فقط. أرسله الآن.</p>
            <a className="btn primary" href={newCode.whatsappUrl} target="_blank" rel="noopener noreferrer">إرسال عبر واتساب</a>
            <CopyButton text={newCode.code} label="نسخ الرمز" />
          </>
        )}
        <button className="btn ghost" onClick={() => { setDialog(null); setNewCode(null); }}>تم</button>
      </Sheet>

      {/* التعديل */}
      <Sheet open={dialog === 'edit'} onClose={() => setDialog(null)} title="تعديل البيانات">
        <Field label="الاسم" value={form.name} onChange={(v) => setForm({ ...form, name: v })} />
        <Field label="رقم الهاتف" value={form.phone} onChange={(v) => setForm({ ...form, phone: v })} ltr inputMode="tel" />
        {isDriver ? (
          <>
            <Field label="نوع المركبة" value={form.vehicleType} onChange={(v) => setForm({ ...form, vehicleType: v })} />
            <Field label="رقم اللوحة" value={form.plateNumber} onChange={(v) => setForm({ ...form, plateNumber: v })} />
          </>
        ) : (
          <Field label="وصف الموقع" value={form.locationText} onChange={(v) => setForm({ ...form, locationText: v })} />
        )}
        {dialogError && <div className="alert">{dialogError}</div>}
        <button className="btn primary" disabled={busy} onClick={saveEdit}>{busy ? 'جارٍ الحفظ...' : 'حفظ'}</button>
        <button className="btn ghost" onClick={() => setDialog(null)}>إلغاء</button>
      </Sheet>

      {/* رسالة */}
      <SendMessageSheet
        key={dialog === 'message' ? 'open' : 'closed'}
        open={dialog === 'message'} onClose={() => setDialog(null)} kind={kind}
        people={[]} targetId={id} targetName={data?.name}
      />
    </AdminPage>
  );
}
