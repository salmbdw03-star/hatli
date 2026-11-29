'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ReactNode } from 'react';
import { RoleGate } from './RoleGate';
import { Shell } from './Shell';

const ITEMS = [
  { href: '/admin', label: 'الرئيسية', icon: <path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10" /> },
  { href: '/admin/orders', label: 'الطلبات', icon: <><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6" /></> },
  { href: '/admin/drivers', label: 'المندوبون', icon: <><circle cx="6" cy="17" r="3" /><circle cx="18" cy="17" r="3" /><path d="M9 17h6M6 14l3-6h4l3 6M13 8l2-3h3" /></> },
  { href: '/admin/companies', label: 'الشركات', icon: <path d="M4 21V8l8-5 8 5v13M9 21v-6h6v6" /> },
  { href: '/admin/settings', label: 'الإعدادات', icon: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" /></> },
];

export function AdminPage({ children, back, title }: { children: ReactNode; back?: string; title?: string }) {
  const path = usePathname();
  return (
    <RoleGate role="ADMIN">
      <Shell>
        {(back || title) && (
          <div className="row">
            {back && <Link href={back} className="back" aria-label="رجوع">‹</Link>}
            {title && <h1 style={{ fontSize: 22 }}>{title}</h1>}
          </div>
        )}
        {children}
      </Shell>
      <nav className="bottom-nav" aria-label="التنقل">
        {ITEMS.map((it) => {
          const active = it.href === '/admin' ? path === '/admin' : path.startsWith(it.href);
          return (
            <Link key={it.href} href={it.href} className={active ? 'active' : ''} aria-current={active ? 'page' : undefined}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{it.icon}</svg>
              <span>{it.label}</span>
            </Link>
          );
        })}
      </nav>
    </RoleGate>
  );
}
