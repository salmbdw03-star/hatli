'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertsPanel } from '@/components/AlertsPanel';
import { AdminPage } from '@/components/AdminPage';
import { InstallCard, PushCard } from '@/components/PwaCards';
import { api, ApiError } from '@/lib/api';
import { Field, Sheet } from '@/components/ui';
import { useAction, useApi } from '@/lib/hooks';
import { formatDateTime, formatMoney, LEDGER_LABELS } from '@/lib/format';

interface Entry { id: string; type: string; amount: string; balanceAfter: string; note: string | null; createdAt: string }
interface Overview {
  wallet: { balance: string; entries: Entry[] };
  drivers: number;
  companies: number;
  availableDrivers: number;
}

function AdminContent() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const inbox = useApi<{ count: number }>('/admin/inbox/count', 15000);
  const unread = inbox.data?.count ?? 0;

  const [drawOpen, setDrawOpen] = useState(false);
  const [partner, setPartner] = useState<'IBRAHIM' | 'SALEM' | ''>('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const act = useAction();

  const load = () => api<Overview>('/admin/overview').then(setData).catch((e) => setError(e instanceof ApiError ? e.message : 'تعذر التحميل'));
  useEffect(() => { load(); }, []);

  const closeDraw = () => { setDrawOpen(false); setPartner(''); setAmount(''); setNote(''); act.setError(''); };
  const draw = async () => {
    if (!partner || !amount.trim()) return;
    const ok = await act.run(() => api('/admin/wallet/profit-withdraw', { method: 'POST', body: { partner, amount: amount.trim(), note: note.trim() || undefined } }));
    if (ok) { closeDraw(); load(); }
  };

  return (
      <AdminPage>
        {error && <div className="alert">{error}</div>}

        <PushCard />
        <InstallCard dismissible />

        {unread > 0 && (
          <Link href="/admin/inbox" className="card row between" style={{ borderColor: 'var(--danger, #ff7a8a)' }}>
            <strong>📩 {unread} {unread === 1 ? 'بلاغ أو رسالة جديدة' : 'بلاغات ورسائل جديدة'}</strong>
            <span className="small">افتح ‹</span>
          </Link>
        )}

        <AlertsPanel />

        <section className="card stack" aria-label="محفظة الإدارة">
          <span className="label">محفظتي</span>
          <span className="big-number">{data ? formatMoney(data.wallet.balance) : '—'}</span>
          <button type="button" className="btn ghost" onClick={() => setDrawOpen(true)}>تسجيل سحب أرباح</button>
          {data && data.wallet.entries.length > 0 && (
            <ul className="ledger">
              {data.wallet.entries.map((e) => {
                const plus = !e.amount.startsWith('-');
                return (
                  <li key={e.id}>
                    <div>
                      <div>{e.note || LEDGER_LABELS[e.type] || e.type}</div>
                      <div className="small muted">{formatDateTime(e.createdAt)}</div>
                    </div>
                    <span className={`amount ${plus ? 'plus' : 'minus'}`}>{plus ? '+' : ''}{formatMoney(e.amount)}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="grid-2" aria-label="الأقسام">
          <Link href="/admin/drivers" className="tile">
            <span className="label">المندوبون</span>
            <span className="count">{data?.drivers ?? '—'}</span>
            <span className="small muted">متاح الآن: {data?.availableDrivers ?? '—'}</span>
          </Link>
          <Link href="/admin/companies" className="tile">
            <span className="label">الشركات</span>
            <span className="count">{data?.companies ?? '—'}</span>
          </Link>
          <Link href="/admin/live" className="tile">
            <span className="label">الخريطة الحية</span>
            <span className="small muted">أين المناديب الآن</span>
          </Link>
          <Link href="/admin/custody" className="tile">
            <span className="label">العهدة والتقارير</span>
            <span className="small muted">عهدة المناديب وتوصيل هاتلي</span>
          </Link>
          <Link href="/admin/inbox" className="tile">
            <span className="label">البلاغات والرسائل</span>
            <span className="count">{unread || '0'}</span>
            <span className="small muted">من الشركات والمندوبين</span>
          </Link>
          <Link href="/admin/messages" className="tile">
            <span className="label">إرسال رسالة</span>
            <span className="small muted">للمناديب والشركات</span>
          </Link>
          <Link href="/admin/places" className="tile">
            <span className="label">الأماكن المعروفة</span>
            <span className="small muted">تظهر في بحث كل الشركات</span>
          </Link>
          <Link href="/admin/audit" className="tile">
            <span className="label">سجل العمليات</span>
            <span className="small muted">من فعل ماذا ومتى</span>
          </Link>
          <Link href="/admin/settings" className="tile wide">
            <span className="label">الإعدادات</span>
            <span className="small muted">الأسعار والعمولة والاشتراك الشهري ومدد البحث</span>
          </Link>
        </section>

        <Sheet open={drawOpen} onClose={closeDraw} title="تسجيل سحب أرباح">
          <p className="small muted">اختر من سحب، واكتب المبلغ. يُخصم من محفظتك ويُسجَّل باسمه في الكشف وسجل العمليات.</p>
          <div className="stack" role="radiogroup" aria-label="من سحب؟">
            {([['IBRAHIM', 'إبراهيم الجروشي'], ['SALEM', 'سالم الفرجاني']] as const).map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={partner === k} className={`btn ${partner === k ? 'primary' : 'ghost'}`} onClick={() => setPartner(k)}>{l}</button>
            ))}
          </div>
          <Field label="المبلغ (دينار)" value={amount} onChange={setAmount} ltr inputMode="decimal" />
          <Field label="ملاحظة (اختياري)" value={note} onChange={setNote} />
          {act.error && <div className="alert">{act.error}</div>}
          <button className="btn primary" disabled={act.busy || !partner || !amount.trim()} onClick={draw}>{act.busy ? 'جارٍ التسجيل...' : 'تأكيد السحب'}</button>
          <button className="btn ghost" onClick={closeDraw}>إلغاء</button>
        </Sheet>
      </AdminPage>
  );
}

export default function AdminHome() {
  return <AdminContent />;
}
