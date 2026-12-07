'use client';

import { useState } from 'react';
import { useAuth } from '@/lib/auth';
import { enablePush, usePush } from '@/lib/pwa';

/** شريط «فعّل الإشعارات» في أعلى الصفحة. يظهر فقط لو الإشعارات مدعومة ومطفأة، ويختفي بعد التفعيل */
export function NotifyBar() {
  const { user } = useAuth();
  const { state, refresh } = usePush();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!user || user.guest || state !== 'off') return null;

  const enable = async () => {
    setBusy(true);
    setError('');
    try { await enablePush(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); refresh(); }
  };

  return (
    <div className="install-bar notify-bar" role="region" aria-label="تفعيل الإشعارات">
      <div className="inner">
        <span aria-hidden style={{ fontSize: 22 }}>🔔</span>
        <span className="txt">{error || (user.role === 'DRIVER' ? 'فعّل الإشعارات حتى لا يفوتك طلب' : 'فعّل الإشعارات لتصلك تحديثات طلباتك')}</span>
        <button className="btn primary" style={{ minHeight: 40, padding: '0 14px' }} onClick={enable} disabled={busy}>{busy ? '...' : 'تفعيل الإشعارات'}</button>
      </div>
    </div>
  );
}
