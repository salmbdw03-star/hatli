'use client';

import { Skeleton } from './ui';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { InboxMessage } from '@/lib/types';

export function MessagesView() {
  const { data, error, loading, setData } = useApi<InboxMessage[]>('/me/messages', 20000);

  async function read(m: InboxMessage) {
    if (m.read || !data) return;
    setData(data.map((x) => (x.id === m.id ? { ...x, read: true } : x)));
    try { await api(`/me/messages/${m.id}/read`, { method: 'POST' }); } catch { /* يُعاد عند التحديث */ }
  }

  return (
    <>
      {error && <div className="alert">{error}</div>}
      {loading && <Skeleton />}
      {data && data.length === 0 && <div className="empty">لا توجد رسائل</div>}
      <div className="list">
        {data?.map((m) => (
          <button key={m.id} className={`item msg${m.read ? '' : ' unread'}`} onClick={() => read(m)}>
            <div className="row between">
              <strong>{m.title || 'رسالة من الإدارة'}</strong>
              {!m.read && <i className="dot-new" aria-label="جديدة" />}
            </div>
            <p>{m.body}</p>
            <span className="small muted">{formatDateTime(m.createdAt)}</span>
          </button>
        ))}
      </div>
    </>
  );
}
