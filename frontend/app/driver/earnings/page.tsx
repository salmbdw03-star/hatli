'use client';

import { DriverPage } from '@/components/DriverPage';
import { Legs, Stars } from '@/components/trip';
import { WalletView } from '@/components/WalletView';
import { formatDateTime, formatMoney } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { DriverHistoryRow, DriverStats } from '@/lib/types';

const DAYS = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];

function Content() {
  const stats = useApi<DriverStats>('/driver/stats', 20000);
  const history = useApi<DriverHistoryRow[]>('/driver/history');
  const custody = useApi<{ remaining: string; items: { id: string; label: string; to: string | null; amount: string; settled: string; createdAt: string }[] }>('/driver/custody', 20000);
  const s = stats.data;
  const max = Math.max(1, ...(s?.week.map((w) => w.amount) ?? [1]));

  return (
    <>
      {stats.error && <div className="alert">{stats.error}</div>}
      <section className="grid-2">
        <div className="tile"><span className="label">اليوم</span><span className="count num">{s ? formatMoney(s.earnings.today) : '—'}</span></div>
        <div className="tile"><span className="label">آخر 7 أيام</span><span className="count num">{s ? formatMoney(s.earnings.week) : '—'}</span></div>
        <div className="tile"><span className="label">آخر 30 يوماً</span><span className="count num">{s ? formatMoney(s.earnings.month) : '—'}</span></div>
        <div className="tile"><span className="label">إجمالي المشاوير</span><span className="count num">{s?.totalTrips ?? '—'}</span><span className="small muted">أيام عمل (30 يوماً): {s?.workDays30 ?? '—'}</span></div>
      </section>

      {s && (
        <section className="card stack">
          <div className="row between">
            <span className="section-title">أرباح آخر 7 أيام</span>
            {s.rating.avg != null && <span className="small">★ {s.rating.avg.toFixed(1)} <span className="muted">({s.rating.count})</span></span>}
          </div>
          <div className="bars" role="img" aria-label="أرباح الأيام السبعة الأخيرة">
            {s.week.map((w) => (
              <div key={w.day} className="bar">
                <i style={{ height: `${Math.max(4, (w.amount / max) * 100)}%` }} title={formatMoney(w.amount)} />
                <span>{DAYS[new Date(w.day).getUTCDay()]}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="card stack">
        <span className="section-title">آخر المشاوير</span>
        {history.data && history.data.length === 0 && <div className="empty">لا توجد مشاوير مكتملة بعد</div>}
        <ul className="ledger">
          {history.data?.map((h) => (
            <li key={h.id}>
              <div>
                <div>{h.company}</div>
                <div className="small muted"><Legs from={h.pickupText} to={h.dropText} /></div>
                <div className="small muted">{formatDateTime(h.deliveredAt)} {h.stars ? <Stars value={h.stars} /> : null}</div>
              </div>
              <span className="amount plus">+{formatMoney(h.net)}</span>
            </li>
          ))}
        </ul>
      </section>

      {custody.data && Number(custody.data.remaining) > 0 && (
        <section className="card stack">
          <span className="section-title">العهدة المستحقة للشركة</span>
          <div className="kv"><span className="k">المطلوب تسليمه للشركة</span><strong className="num" style={{ color: 'var(--accent)' }}>{formatMoney(custody.data.remaining)}</strong></div>
          <p className="small muted">قيمة توصيل استلمتها نقداً من المستلمين. منفصلة تماماً عن أرباحك، وتسلّمها للإدارة.</p>
          <ul className="ledger">
            {custody.data.items.filter((c) => Number(c.amount) > Number(c.settled)).map((c) => (
              <li key={c.id}><div><div>{c.label} · {c.to ?? '—'}</div><div className="small muted">{formatDateTime(c.createdAt)}</div></div><span className="amount">{formatMoney(Number(c.amount) - Number(c.settled))}</span></li>
            ))}
          </ul>
        </section>
      )}

      <span className="section-title">أرباح المندوب (محفظتي)</span>
      <WalletView driver />
    </>
  );
}

export default function EarningsPage() {
  return <DriverPage title="الأرباح"><Content /></DriverPage>;
}
