'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ReactNode } from 'react';
import { Role } from '@/lib/auth';
import { RoleGate } from './RoleGate';
import { Shell } from './Shell';

export interface NavItem { href: string; label: string; icon: ReactNode; badge?: number }

/** قالب صفحة مشترك: حماية الدور، الشريط العلوي، التنقل السفلي */
export function AppPage({
  role, items, children, back, title, home, action,
}: {
  role: Role; items: NavItem[]; children: ReactNode; back?: string; title?: string; home: string; action?: ReactNode;
}) {
  const path = usePathname();
  return (
    <RoleGate role={role}>
      <Shell>
        {(back || title) && (
          <div className="row">
            {back && <Link href={back} className="back" aria-label="رجوع">‹</Link>}
            {title && <h1 style={{ fontSize: 22, flex: 1 }}>{title}</h1>}
            {action}
          </div>
        )}
        {children}
      </Shell>
      <nav className="bottom-nav" aria-label="التنقل">
        {items.map((it) => {
          const active = it.href === home ? path === home : path.startsWith(it.href);
          return (
            <Link key={it.href} href={it.href} className={active ? 'active' : ''} aria-current={active ? 'page' : undefined}>
              <span className="nav-ico">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{it.icon}</svg>
                {!!it.badge && <i className="nav-badge">{it.badge > 9 ? '9+' : it.badge}</i>}
              </span>
              <span>{it.label}</span>
            </Link>
          );
        })}
      </nav>
    </RoleGate>
  );
}
