'use client';

import Link from 'next/link';
import { AccountBlock } from '@/components/AccountBlock';
import { CompanyPage } from '@/components/CompanyPage';
import { useApi } from '@/lib/hooks';

function Content() {
  const unread = useApi<{ count: number }>('/me/messages/unread-count', 30000);
  return (
    <>
      <div className="list">
        <Link href="/company/messages" className="item row between">
          <span>رسائل الإدارة</span>
          {!!unread.data?.count && <span className="badge-count">{unread.data.count}</span>}
        </Link>
        <Link href="/company/places" className="item row between"><span>الأماكن المحفوظة</span><span className="muted">‹</span></Link>
      </div>
      <AccountBlock />
    </>
  );
}

export default function MorePage() {
  return <CompanyPage title="المزيد"><Content /></CompanyPage>;
}
