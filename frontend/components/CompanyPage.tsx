'use client';

import { ReactNode, useEffect } from 'react';
import { useApi } from '@/lib/hooks';
import { warmMap } from '@/lib/warm';
import { AppPage } from './AppPage';

export function CompanyPage({ children, back, title, action }: { children: ReactNode; back?: string; title?: string; action?: ReactNode }) {
  useEffect(() => { warmMap(); }, []);
  const unread = useApi<{ count: number }>('/me/messages/unread-count', 30000);
  return (
    <AppPage
      role="COMPANY" home="/company" back={back} title={title} action={action}
      items={[
        { href: '/company', label: 'الرئيسية', icon: <path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10" /> },
        { href: '/company/orders', label: 'طلباتي', icon: <><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6" /></> },
        { href: '/company/wallet', label: 'المحفظة', icon: <><rect x="3" y="6" width="18" height="13" rx="3" /><path d="M16 12.5h2M3 10h18" /></> },
        { href: '/company/more', label: 'المزيد', badge: unread.data?.count, icon: <><circle cx="5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="19" cy="12" r="1.2" /></> },
      ]}
    >
      {children}
    </AppPage>
  );
}
