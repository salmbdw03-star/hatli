'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CompanyPage } from '@/components/CompanyPage';
import { NearbyDrivers } from '@/components/NearbyDrivers';
import { LocationGate } from '@/components/LocationGate';
import { InstallCard } from '@/components/PwaCards';
import { SearchCountdown } from '@/components/SearchCountdown';
import { Price, Progress, Route, StatusPill } from '@/components/trip';
import { formatMoney } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { CompanyHome, UsualTrip } from '@/lib/types';

const PREFILL_KEY = 'hatli_prefill';

function Content() {
  const { data, error } = useApi<CompanyHome>('/company/home', 5000);
  const router = useRouter();

  function useUsual(u: UsualTrip) {
    try { sessionStorage.setItem(PREFILL_KEY, JSON.stringify([{ pickup: u.pickup, drop: u.drop }])); } catch { /* غير متاح */ }
    router.push('/company/new');
  }

  return (
    <>
      {error && <div className="alert">{error}</div>}

      <LocationGate role="company" />

      <InstallCard dismissible />

      <section className="hero card stack reveal">
        <div className="row between">
          <div>
            <span className="label">أهلاً بك</span>
            <h1 style={{ fontSize: 22 }}>{data?.name ?? ' '}</h1>
          </div>
          <div className="balance">
            <span className="label">رصيدك</span>
            <strong className="num">{data ? formatMoney(data.wallet.balance) : '—'}</strong>
          </div>
        </div>
        {data && Number(data.wallet.debt) > 0 && <div className="alert">عليك اشتراك شهري غير مسدد، يُخصم عند شحن الرصيد.</div>}
        <Link href="/company/new" className="btn primary big">+ طلب مشوار جديد</Link>
      </section>

      <NearbyDrivers point={data?.locationPoint ?? null} />

      <section className="stack reveal" style={{ '--d': '80ms' } as React.CSSProperties}>
        <span className="section-title">مشاويرك الجارية</span>
        {data && data.active.length === 0 && <div className="card empty">لا توجد مشاوير جارية الآن</div>}
        {data?.active.map((t) => (
          <Link key={t.id} href={`/company/orders/${t.orderId}`} className="card trip-card stack">
            <div className="row between"><StatusPill status={t.status} /><Price value={t.price} /></div>
            <Route pickup={t.pickup} drop={t.drop} />
            <Progress status={t.status} />
            {t.status === 'PENDING' && t.searchPhase && <SearchCountdown phase={t.searchPhase} secondsLeft={t.searchSecondsLeft} />}
            {t.driver && <div className="small muted">المندوب: {t.driver.name}</div>}
          </Link>
        ))}
      </section>

      {data && data.usualTrips.length > 0 && (
        <section className="stack reveal" style={{ '--d': '160ms' } as React.CSSProperties}>
          <span className="section-title">مشاويرك المعتادة</span>
          <div className="chips">
            {data.usualTrips.map((u) => (
              <button key={u.id} className="chip" onClick={() => useUsual(u)}>
                {u.pinned && <span aria-hidden="true">📌 </span>}
                <strong>{u.pickup.text || 'استلام'}</strong> ← {u.drop.text || 'تسليم'}
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

export default function CompanyHomePage() {
  return <CompanyPage><Content /></CompanyPage>;
}
