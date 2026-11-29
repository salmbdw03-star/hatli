'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { AdminPage } from './AdminPage';
import { SendMessageSheet } from './SendMessageSheet';
import { Avatar, StatusBadge } from './ui';
import { api, ApiError } from '@/lib/api';
import { formatMoney, localPhone } from '@/lib/format';
import { AccountRow, Kind } from '@/lib/types';

export function AccountList({ kind }: { kind: Kind }) {
  const isDriver = kind === 'DRIVER';
  const base = isDriver ? '/admin/drivers' : '/admin/companies';
  const [rows, setRows] = useState<AccountRow[] | null>(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [msgOpen, setMsgOpen] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (status) params.set('status', status);
      api<AccountRow[]>(`${base}?${params}`)
        .then((r) => { setRows(r); setError(''); })
        .catch((e) => setError(e instanceof ApiError ? e.message : 'تعذر التحميل'));
    }, 250);
    return () => clearTimeout(t);
  }, [q, status, base]);

  const people = useMemo(() => (rows ?? []).map((r) => ({ id: r.id, name: r.name })), [rows]);

  return (
    <AdminPage title={isDriver ? 'المندوبون' : 'الشركات'}>
      <div className="toolbar">
        <input className="input" type="search" placeholder="بحث بالاسم أو الهاتف" value={q} onChange={(e) => setQ(e.target.value)} aria-label="بحث" />
        <select className="select" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="تصفية">
          <option value="">الكل</option>
          <option value="ACTIVE">نشط</option>
          <option value="SUSPENDED">موقوف</option>
        </select>
      </div>

      {error && <div className="alert">{error}</div>}
      {rows && rows.length === 0 && <div className="empty">{q || status ? 'لا نتائج مطابقة' : `لا يوجد ${isDriver ? 'مندوبون' : 'شركات'} بعد. اضغط + للإضافة.`}</div>}

      <div className="list">
        {rows?.map((r) => (
          <Link key={r.id} href={`${base}/${r.id}`} className="item">
            <Avatar name={r.name} photoUrl={r.photoUrl} />
            <div className="grow">
              <div className="title">{r.name}</div>
              <div className="meta">
                <span className="ltr-text">{localPhone(r.phone)}</span>
                {isDriver && r.driver && <span>{r.driver.vehicleType}</span>}
                {!isDriver && r.company && <span>{r.company.locationText}</span>}
              </div>
              <div className="meta" style={{ marginTop: 4 }}>
                <StatusBadge status={r.status} />
                {isDriver && r.driver?.isAvailable && <span className="badge warm">متاح الآن</span>}
                {isDriver && r.rating?.avg != null && <span>★ {r.rating.avg.toFixed(1)} ({r.rating.count})</span>}
              </div>
            </div>
            <div className="side">{formatMoney(r.balance)}</div>
          </Link>
        ))}
      </div>

      <div className="fab-stack">
        <button className="fab secondary" onClick={() => setMsgOpen(true)} aria-label="إرسال رسالة">✉</button>
        <Link href={`${base}/new`} className="fab" aria-label="إضافة">+</Link>
      </div>

      <SendMessageSheet key={String(msgOpen)} open={msgOpen} onClose={() => setMsgOpen(false)} kind={kind} people={people} />
    </AdminPage>
  );
}
