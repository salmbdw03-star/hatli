'use client';

import { Skeleton } from '@/components/ui';
import Link from 'next/link';
import { useState } from 'react';
import { AdminPage } from '@/components/AdminPage';
import { api } from '@/lib/api';
import { formatDateTime, localPhone } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Legs } from '@/components/trip';

interface Party { name: string; phone: string }
interface Item {
  id: string; kind: 'TRIP_PROBLEM' | 'SUPPORT_MESSAGE'; createdAt: string;
  from: Party & { id: string; role: 'DRIVER' | 'COMPANY' | 'ADMIN' };
  reason: string | null; text: string | null;
  trip: { id: string; pickupText: string | null; dropText: string | null; status: string; driver: Party | null; company: Party } | null;
}

const REASONS: Record<string, string> = {
  NOT_RECEIVED: 'لم يصل الطلب', DAMAGED: 'تلف أو نقص في الطلب', LATE: 'تأخر كثيراً', DRIVER_BEHAVIOR: 'مشكلة في تعامل المندوب',
  BREAKDOWN: 'تعطلت السيارة', ACCIDENT: 'حادث', CLIENT: 'مشكلة مع الشركة', ORDER: 'مشكلة في الطلب', OTHER: 'مشكلة أخرى',
};
const ROLE: Record<string, string> = { DRIVER: 'مندوب', COMPANY: 'شركة', ADMIN: 'إدارة' };

function Contact({ p, label }: { p: Party; label: string }) {
  const intl = p.phone.replace(/\D/g, '');
  return (
    <div className="row between" style={{ gap: 8 }}>
      <div><span className="small muted">{label}: </span><strong>{p.name}</strong> <span className="small muted ltr-text">{localPhone(p.phone)}</span></div>
      <div className="row" style={{ gap: 6 }}>
        <a className="btn sm ghost" href={`tel:+${intl}`}>اتصال</a>
        <a className="btn sm ghost" href={`https://wa.me/${intl}`} target="_blank" rel="noopener noreferrer">واتساب</a>
      </div>
    </div>
  );
}

export default function InboxPage() {
  const [tab, setTab] = useState<'open' | 'done'>('open');
  const { data, error, loading, reload } = useApi<Item[]>(`/admin/inbox?status=${tab}`, 15000);
  const act = useAction();
  const toggle = async (id: string) => {
    if (await act.run(() => api(`/admin/inbox/${id}/${tab === 'open' ? 'done' : 'reopen'}`, { method: 'POST' }))) reload();
  };

  return (
    <AdminPage back="/admin" title="البلاغات والرسائل">
      <div className="row" style={{ gap: 8 }}>
        <button className={`btn ${tab === 'open' ? 'primary' : 'ghost'}`} style={{ flex: 1 }} onClick={() => setTab('open')}>جديدة</button>
        <button className={`btn ${tab === 'done' ? 'primary' : 'ghost'}`} style={{ flex: 1 }} onClick={() => setTab('done')}>تم حلها</button>
      </div>
      {error && <div className="alert">{error}</div>}
      {act.error && <div className="alert">{act.error}</div>}
      {loading && !data && <Skeleton />}
      {data && data.length === 0 && <div className="empty">{tab === 'open' ? 'لا توجد بلاغات أو رسائل جديدة 👌' : 'لا يوجد شي هنا بعد'}</div>}

      {data?.map((it) => {
        const problem = it.kind === 'TRIP_PROBLEM';
        const other = it.trip ? (it.from.role === 'DRIVER' ? { p: it.trip.company, l: 'الشركة' } : it.trip.driver ? { p: it.trip.driver, l: 'المندوب' } : null) : null;
        return (
          <section key={it.id} className="card stack">
            <div className="row between">
              <span className={`badge ${problem ? 'danger' : ''}`}>{problem ? 'بلاغ مشكلة' : `رسالة من ${ROLE[it.from.role]}`}</span>
              <span className="small muted">{formatDateTime(it.createdAt)}</span>
            </div>
            {it.reason && <strong>{REASONS[it.reason] ?? it.reason}</strong>}
            {it.text && <p style={{ margin: 0 }}>{it.text}</p>}
            <Contact p={it.from} label={ROLE[it.from.role]} />
            {it.trip && (
              <div className="note stack" style={{ gap: 6 }}>
                <span className="small"><Legs from={it.trip.pickupText} to={it.trip.dropText} /></span>
                {other && <Contact p={other.p} label={other.l} />}
                <Link className="small" href="/admin/orders">فتح الطلبات</Link>
              </div>
            )}
            <button className={`btn ${tab === 'open' ? 'primary' : 'ghost'}`} disabled={act.busy} onClick={() => toggle(it.id)}>
              {tab === 'open' ? 'تم الحل ✓' : 'إعادة فتح'}
            </button>
          </section>
        );
      })}
    </AdminPage>
  );
}
