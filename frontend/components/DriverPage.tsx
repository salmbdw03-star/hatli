'use client';

import { ReactNode, useEffect } from 'react';
import { useApi } from '@/lib/hooks';
import { warmMap } from '@/lib/warm';
import { AppPage } from './AppPage';

export function DriverPage({ children, back, title }: { children: ReactNode; back?: string; title?: string }) {
  useEffect(() => { warmMap(); }, []);
  const unread = useApi<{ count: number }>('/me/messages/unread-count', 30000);
  return (
    <AppPage
      role="DRIVER" home="/driver" back={back} title={title}
      items={[
        { href: '/driver', label: 'الرئيسية', icon: <path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10" /> },
        { href: '/driver/earnings', label: 'الأرباح', icon: <><rect x="3" y="6" width="18" height="13" rx="3" /><path d="M16 12.5h2M3 10h18" /></> },
        { href: '/driver/messages', label: 'الرسائل', badge: unread.data?.count, icon: <path d="M4 5h16v11H9l-5 4z" /> },
        { href: '/driver/account', label: 'حسابي', icon: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4-6 8-6s7 2 8 6" /></> },
      ]}
    >
      {children}
    </AppPage>
  );
}
