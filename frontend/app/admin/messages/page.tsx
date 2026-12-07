'use client';

import { Skeleton } from '@/components/ui';
import { useState } from 'react';
import { AdminPage } from '@/components/AdminPage';
import { SendMessageSheet } from '@/components/SendMessageSheet';
import { formatDateTime } from '@/lib/format';
import { useApi } from '@/lib/hooks';

interface Sent {
  id: string; audience: 'ALL_DRIVERS' | 'ALL_COMPANIES' | 'SINGLE'; title: string | null; body: string;
  createdAt: string; _count: { receipts: number };
}

const AUDIENCE = { ALL_DRIVERS: 'كل المناديب', ALL_COMPANIES: 'كل الشركات', SINGLE: 'شخص محدد' } as const;

export default function AdminMessagesPage() {
  const { data, error, loading, reload } = useApi<Sent[]>('/admin/messages');
  const drivers = useApi<{ id: string; name: string }[]>('/admin/drivers');
  const companies = useApi<{ id: string; name: string }[]>('/admin/companies');
  const [kind, setKind] = useState<'DRIVER' | 'COMPANY' | null>(null);

  return (
    <AdminPage title="الرسائل">
      <div className="row">
        <button className="btn primary" style={{ flex: 1 }} onClick={() => setKind('DRIVER')}>رسالة للمناديب</button>
        <button className="btn primary" style={{ flex: 1 }} onClick={() => setKind('COMPANY')}>رسالة للشركات</button>
      </div>

      {error && <div className="alert">{error}</div>}
      {loading && <Skeleton />}
      {data && data.length === 0 && <div className="empty">لم ترسل أي رسالة بعد</div>}
      <div className="list">
        {data?.map((m) => (
          <div key={m.id} className="item stack">
            <div className="row between">
              <strong>{m.title || 'رسالة من الإدارة'}</strong>
              <span className="badge">{AUDIENCE[m.audience]} · {m._count.receipts}</span>
            </div>
            <p style={{ whiteSpace: 'pre-wrap' }}>{m.body}</p>
            <span className="small muted">{formatDateTime(m.createdAt)}</span>
          </div>
        ))}
      </div>

      {kind && (
        <SendMessageSheet
          key={kind} open onClose={() => { setKind(null); reload(); }} kind={kind}
          people={(kind === 'DRIVER' ? drivers.data : companies.data) ?? []}
        />
      )}
    </AdminPage>
  );
}
