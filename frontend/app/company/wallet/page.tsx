'use client';

import { CompanyPage } from '@/components/CompanyPage';
import { WalletView } from '@/components/WalletView';
import { Skeleton } from '@/components/ui';
import { formatDateTime, formatMoney } from '@/lib/format';
import { useApi } from '@/lib/hooks';

interface Dues { balance: string; entries: { id: string; kind: 'ACCRUAL' | 'PAYOUT'; amount: string; note: string | null; createdAt: string }[] }

/** مستحقاتك من هاتلي: قيمة بضاعة حصّلها المندوب لصالحك. منفصلة عن رصيد المحفظة ولا تُصرف على الطلبات */
function DuesCard() {
  const { data, loading } = useApi<Dues>('/company/dues', 30000);
  if (loading && !data) return <Skeleton rows={1} />;
  if (!data || (data.entries.length === 0 && Number(data.balance) === 0)) return null;
  return (
    <section className="card stack dues-card">
      <span className="section-title">مستحقاتك من هاتلي</span>
      <div className="dues-amount num">{formatMoney(data.balance)}</div>
      <p className="small muted">قيمة بضاعة استلمها المندوب من عملائك نيابةً عنك. هاتلي تسلّمها لك، وما تدخل في رصيد الشحن.</p>
      {data.entries.length > 0 && (
        <ul className="ledger">
          {data.entries.slice(0, 10).map((e) => (
            <li key={e.id}>
              <div><div>{e.kind === 'ACCRUAL' ? 'بضاعة حُصّلت' : 'تم تسليمها لك'}</div><div className="small muted">{formatDateTime(e.createdAt)}</div></div>
              <span className={`amount ${Number(e.amount) > 0 ? 'plus' : 'minus'}`}>{Number(e.amount) > 0 ? '+' : ''}{formatMoney(e.amount)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function WalletPage() {
  return <CompanyPage title="المحفظة"><DuesCard /><WalletView /></CompanyPage>;
}
