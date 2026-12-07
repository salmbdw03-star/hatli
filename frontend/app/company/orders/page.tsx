'use client';

import { Skeleton } from '@/components/ui';
import Link from 'next/link';
import { useState } from 'react';
import { CompanyPage } from '@/components/CompanyPage';
import { Legs, Price, StatusPill } from '@/components/trip';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { ORDER_LABEL } from '@/lib/status';
import { OrderRow } from '@/lib/types';

interface Page { items: OrderRow[]; nextCursor: string | null }

function Content() {
  const { data, error, loading, setData } = useApi<Page>('/company/orders');
  const [busy, setBusy] = useState(false);

  async function more() {
    if (!data?.nextCursor) return;
    setBusy(true);
    try {
      const next = await api<Page>(`/company/orders?cursor=${data.nextCursor}`);
      setData({ items: [...data.items, ...next.items], nextCursor: next.nextCursor });
    } finally { setBusy(false); }
  }

  return (
    <>
      {error && <div className="alert">{error}</div>}
      {loading && <Skeleton />}
      {data && data.items.length === 0 && <div className="empty">لا توجد طلبات بعد</div>}
      <div className="list">
        {data?.items.map((o) => (
          <Link key={o.id} href={`/company/orders/${o.id}`} className="item stack">
            <div className="row between">
              <strong>{ORDER_LABEL[o.status]}</strong>
              <Price value={o.total} />
            </div>
            {o.trips.map((t, i) => (
              <div key={i} className="row between small">
                <span className="muted"><Legs from={t.pickupText} to={t.dropText} /></span>
                <StatusPill status={t.status} />
              </div>
            ))}
            <span className="small muted">{formatDateTime(o.createdAt)}</span>
          </Link>
        ))}
      </div>
      {data?.nextCursor && <button className="btn ghost" onClick={more} disabled={busy}>{busy ? 'جارٍ التحميل...' : 'عرض المزيد'}</button>}
    </>
  );
}

export default function OrdersPage() {
  return <CompanyPage title="طلباتي"><Content /></CompanyPage>;
}
