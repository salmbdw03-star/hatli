'use client';

import { Skeleton } from './ui';
import { useState } from 'react';
import { useApi } from '@/lib/hooks';
import { api } from '@/lib/api';
import { formatDateTime, formatMoney, LEDGER_LABELS } from '@/lib/format';
import { Statement } from '@/lib/types';

/** المحفظة: الرصيد وكشف الحساب بسبب كل سطر. تُستخدم للشركة والمندوب */
export function WalletView({ driver = false }: { driver?: boolean }) {
  const { data, error, loading, setData } = useApi<Statement>('/me/wallet');
  const [busy, setBusy] = useState(false);
  const cfg = useApi<{ minTopup?: number }>('/me/support', 30000);

  async function more() {
    if (!data?.nextCursor) return;
    setBusy(true);
    try {
      const next = await api<Statement>(`/me/wallet?cursor=${data.nextCursor}`);
      setData({ ...next, entries: [...data.entries, ...next.entries] });
    } finally { setBusy(false); }
  }

  return (
    <>
      {error && <div className="alert">{error}</div>}
      <section className="card hero stack">
        <span className="label">{driver ? 'رصيدك المستحق' : 'رصيد المحفظة'}</span>
        <span className="big-number">{data ? formatMoney(data.balance) : '—'}</span>
        {!driver && data && Number(data.reserved) > 0 && <span className="small muted">محجوز لمشاوير جارية: {formatMoney(data.reserved)}</span>}
        {data && Number(data.debt) > 0 && <div className="alert">عليك اشتراك شهري غير مسدد: {formatMoney(data.debt)}. يُخصم عند الشحن القادم.</div>}
        <p className="small muted">
          {driver ? 'تستلم مستحقاتك نقداً من الإدارة، ويُسجَّل كل سحب هنا.' : 'لشحن الرصيد تواصل مع الإدارة. ' + (cfg.data?.minTopup ? ` أقل مبلغ للشحن ${cfg.data.minTopup} دينار.` : '')}
        </p>
      </section>

      <section className="card stack">
        <span className="section-title">كشف الحساب</span>
        {loading && <Skeleton />}
        {data && data.entries.length === 0 && <div className="empty">لا توجد حركات بعد</div>}
        <ul className="ledger">
          {data?.entries.map((e) => {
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
        {data?.nextCursor && <button className="btn ghost" onClick={more} disabled={busy}>{busy ? 'جارٍ التحميل...' : 'عرض المزيد'}</button>}
      </section>
    </>
  );
}
