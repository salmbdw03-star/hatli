'use client';

import { useState } from 'react';
import { AdminPage } from '@/components/AdminPage';
import { Sheet } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';

interface Row { driverId: string; name: string; phone: string; total: string; settled: string; remaining: string; trips: number }
interface Detail {
  remaining: string; earnings: string;
  items: { id: string; label: string; from: string | null; to: string | null; recipientName: string | null; recipientPhone: string | null; amount: string; settled: string; createdAt: string }[];
  settlements: { id: string; amount: string; method: 'CASH' | 'OFFSET'; note: string | null; createdAt: string }[];
}
interface DuesRow { companyId: string; name: string; phone: string; balance: string }
interface Sponsored { total: string; count: number; trips: { id: string; label: string; company: string; driver: string | null; price: string; status: string; from: string | null; to: string | null; sponsoredAt: string }[] }

function DriverSheet({ row, onClose, onDone }: { row: Row; onClose: () => void; onDone: () => void }) {
  const d = useApi<Detail>(`/admin/custody/${row.driverId}`);
  const act = useAction();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'CASH' | 'OFFSET'>('CASH');
  const [note, setNote] = useState('');
  const remaining = Number(d.data?.remaining ?? row.remaining);
  const ok = Number(amount) > 0 && Number(amount) <= remaining;

  const settle = async () => {
    if (method === 'OFFSET' && !window.confirm('خصم المبلغ من أرباح المندوب مقابل العهدة؟ هذا قرار منك ولا يتم تلقائياً.')) return;
    const res = await act.run(() => api(`/admin/custody/${row.driverId}/settle`, { method: 'POST', body: { amount: amount.trim(), method, note: note.trim() || undefined } }));
    if (res) { setAmount(''); setNote(''); d.reload(); onDone(); }
  };

  return (
    <Sheet open onClose={onClose} title={`عهدة ${row.name}`}>
      <div className="grid-2">
        <div className="tile"><span className="label">العهدة المتبقية</span><span className="count num">{formatMoney(d.data?.remaining ?? row.remaining)}</span></div>
        <div className="tile"><span className="label">أرباحه (منفصلة)</span><span className="count num">{d.data ? formatMoney(d.data.earnings) : '—'}</span></div>
      </div>
      {remaining > 0 && (
        <div className="stack">
          <div className="field">
            <label htmlFor="cs-a">المبلغ اللي سلّمه المندوب</label>
            <input id="cs-a" className="input" dir="ltr" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={`حتى ${remaining}`} />
            <button className="link-btn" onClick={() => setAmount(String(remaining))}>تسليم الكل ({formatMoney(remaining)})</button>
          </div>
          <div className="row">
            <button className={`btn ${method === 'CASH' ? 'primary' : 'ghost'}`} style={{ flex: 1 }} onClick={() => setMethod('CASH')}>سلّم نقداً</button>
            <button className={`btn ${method === 'OFFSET' ? 'primary' : 'ghost'}`} style={{ flex: 1 }} onClick={() => setMethod('OFFSET')}>مقاصة من أرباحه</button>
          </div>
          <input className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="ملاحظة (اختياري)" />
          {act.error && <div className="alert">{act.error}</div>}
          <button className="btn primary big" disabled={!ok || act.busy} onClick={settle}>{act.busy ? 'جارٍ التسجيل...' : 'تسجيل التسوية'}</button>
        </div>
      )}
      <span className="section-title">تفاصيل العهدة</span>
      {d.data?.items.length === 0 && <div className="empty">لا توجد عهدة</div>}
      <ul className="ledger">
        {d.data?.items.map((c) => (
          <li key={c.id}>
            <div>
              <div>{c.label} · {c.to ?? '—'}</div>
              <div className="small muted">{formatDateTime(c.createdAt)}{c.recipientPhone ? <> · <span dir="ltr">{c.recipientPhone}</span></> : null}</div>
              <div className="small muted">سُدّد {formatMoney(c.settled)} من {formatMoney(c.amount)}</div>
            </div>
            <span className="amount">{formatMoney(Number(c.amount) - Number(c.settled))}</span>
          </li>
        ))}
      </ul>
      <span className="section-title">سجل التسويات</span>
      {d.data?.settlements.length === 0 && <div className="empty">لا توجد تسويات</div>}
      <ul className="ledger">
        {d.data?.settlements.map((s) => (
          <li key={s.id}>
            <div><div>{s.method === 'CASH' ? 'سلّم نقداً' : 'مقاصة من الأرباح'}</div><div className="small muted">{formatDateTime(s.createdAt)}{s.note ? ` · ${s.note}` : ''}</div></div>
            <span className="amount plus">{formatMoney(s.amount)}</span>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

function DuesSheet({ row, onClose, onDone }: { row: DuesRow; onClose: () => void; onDone: () => void }) {
  const d = useApi<{ balance: string; entries: { id: string; kind: string; amount: string; note: string | null; createdAt: string }[] }>(`/admin/dues/${row.companyId}`);
  const act = useAction();
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const balance = Number(d.data?.balance ?? row.balance);
  const ok = Number(amount) > 0 && Number(amount) <= balance;
  const pay = async () => {
    const res = await act.run(() => api(`/admin/dues/${row.companyId}/payout`, { method: 'POST', body: { amount: amount.trim(), note: note.trim() || undefined } }));
    if (res) { setAmount(''); setNote(''); d.reload(); onDone(); }
  };
  return (
    <Sheet open onClose={onClose} title={`مستحقات ${row.name}`}>
      <div className="tile"><span className="label">المستحق للمتجر</span><span className="count num">{formatMoney(d.data?.balance ?? row.balance)}</span></div>
      {balance > 0 && (
        <div className="stack">
          <div className="field">
            <label htmlFor="du-a">المبلغ اللي سلّمته للمتجر</label>
            <input id="du-a" className="input" dir="ltr" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={`حتى ${balance}`} />
            <button className="link-btn" onClick={() => setAmount(String(balance))}>تسليم الكل ({formatMoney(balance)})</button>
          </div>
          <input className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="ملاحظة (اختياري)" />
          {act.error && <div className="alert">{act.error}</div>}
          <button className="btn primary big" disabled={!ok || act.busy} onClick={pay}>{act.busy ? 'جارٍ التسجيل...' : 'تسجيل التسليم للمتجر'}</button>
        </div>
      )}
      <span className="section-title">السجل</span>
      <ul className="ledger">
        {d.data?.entries.map((e) => (
          <li key={e.id}>
            <div><div>{e.kind === 'ACCRUAL' ? 'بضاعة حُصّلت' : 'سُلّمت للمتجر'}</div><div className="small muted">{formatDateTime(e.createdAt)}{e.note ? ` · ${e.note}` : ''}</div></div>
            <span className={`amount ${Number(e.amount) > 0 ? 'plus' : 'minus'}`}>{formatMoney(e.amount)}</span>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

export default function CustodyPage() {
  const dues = useApi<{ companies: DuesRow[]; total: string }>('/admin/dues', 15000);
  const [duesSel, setDuesSel] = useState<DuesRow | null>(null);
  const list = useApi<{ drivers: Row[]; totalRemaining: string }>('/admin/custody', 15000);
  const sp = useApi<Sponsored>('/admin/reports/sponsored');
  const [sel, setSel] = useState<Row | null>(null);

  return (
    <AdminPage title="العهدة والتقارير">
      {list.error && <div className="alert">{list.error}</div>}
      <section className="card stack">
        <span className="section-title">العهدة على المندوبين</span>
        <div className="kv"><span className="k">إجمالي المتبقي للشركة</span><strong className="num">{list.data ? formatMoney(list.data.totalRemaining) : '—'}</strong></div>
        {list.data?.drivers.length === 0 && <div className="empty">لا توجد عهدة بعد</div>}
        <div className="list">
          {list.data?.drivers.map((r) => (
            <button key={r.driverId} className="item row between" onClick={() => setSel(r)}>
              <span><strong>{r.name}</strong><br /><span className="small muted">{r.trips} مشوار · مُسدّد {formatMoney(r.settled)}</span></span>
              <strong className="num" style={{ color: Number(r.remaining) > 0 ? 'var(--accent)' : 'var(--ok)' }}>{formatMoney(r.remaining)}</strong>
            </button>
          ))}
        </div>
      </section>

      <section className="card stack">
        <span className="section-title">مستحقات المتاجر عند هاتلي</span>
        <div className="kv"><span className="k">إجمالي المستحق للمتاجر</span><strong className="num">{dues.data ? formatMoney(dues.data.total) : '—'}</strong></div>
        {dues.data?.companies.length === 0 && <div className="empty">لا توجد مستحقات</div>}
        <div className="list">
          {dues.data?.companies.map((r) => (
            <button key={r.companyId} className="item row between" onClick={() => setDuesSel(r)}>
              <span><strong>{r.name}</strong></span>
              <strong className="num" style={{ color: 'var(--accent)' }}>{formatMoney(r.balance)}</strong>
            </button>
          ))}
        </div>
      </section>

      <section className="card stack">
        <span className="section-title">توصيل على حساب هاتلي</span>
        <div className="kv"><span className="k">إجمالي التكلفة ({sp.data?.count ?? 0} مشوار)</span><strong className="num">{sp.data ? formatMoney(sp.data.total) : '—'}</strong></div>
        <p className="small muted">للتقارير فقط، ولا تنقص من رصيد الأدمن.</p>
        <ul className="ledger">
          {sp.data?.trips.map((t) => (
            <li key={t.id}>
              <div><div>{t.company} · {t.label}</div><div className="small muted">{t.driver ?? 'بدون مندوب'} · {formatDateTime(t.sponsoredAt)}</div></div>
              <span className="amount">{formatMoney(t.price)}</span>
            </li>
          ))}
        </ul>
      </section>
      {duesSel && <DuesSheet row={duesSel} onClose={() => setDuesSel(null)} onDone={dues.reload} />}
      {sel && <DriverSheet row={sel} onClose={() => setSel(null)} onDone={list.reload} />}
    </AdminPage>
  );
}
