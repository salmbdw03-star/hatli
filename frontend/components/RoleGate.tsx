'use client';

import { useRouter } from 'next/navigation';
import { ReactNode, useEffect } from 'react';
import { homePath, Role, useAuth } from '@/lib/auth';
import { Wordmark } from './Wordmark';

/** يحمي الصفحة: يحتاج تسجيل دخول بالدور المطلوب، ويحوّل لتغيير الرمز لو كان إجبارياً */
export function RoleGate({ role, children }: { role: Role; children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace('/login');
    else if (user.role !== role) router.replace(homePath(user.role));
    else if (user.mustChangeSecret && !user.guest) router.replace('/change-secret');
  }, [loading, user, role, router]);

  if (loading || !user || user.role !== role || (user.mustChangeSecret && !user.guest)) {
    return <div className="splash"><Wordmark big /></div>;
  }
  return <>{children}</>;
}
