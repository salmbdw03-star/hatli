'use client';

import { useRouter } from 'next/navigation';
import { ReactNode } from 'react';
import { useAuth } from '@/lib/auth';
import { ContactSupport } from './ContactSupport';
import { InstallBar } from './InstallBar';
import { NotifyBar } from './NotifyBar';
import { Wordmark } from './Wordmark';

export function Shell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const router = useRouter();

  const leave = () => {
    logout();
    router.replace('/login');
  };

  return (
    <>
      {user?.guest && <div className="banner-demo">نسخة تجريبية، البيانات وهمية ولا تؤثر على النظام</div>}
      <header className="topbar">
        <InstallBar />
        <NotifyBar />
        <div className="inner">
          <div className="row" style={{ gap: 10 }}>
            <Wordmark />
            {!user?.guest && (user?.role === 'DRIVER' || user?.role === 'COMPANY') && (
              <ContactSupport kind={user.role === 'DRIVER' ? 'driver' : 'company'}
                renderButton={(open) => (
                  <button type="button" className="support-pill" onClick={open} aria-label="الدعم والمساعدة">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" /></svg>
                    الدعم
                  </button>
                )} />
            )}
          </div>
          <div className="row">
            <span className="small muted">{user?.name}</span>
            <button className="btn ghost sm" onClick={leave}>{user?.guest ? 'خروج من التجربة' : 'خروج'}</button>
          </div>
        </div>
      </header>
      <main className="page stack">{children}</main>
    </>
  );
}
