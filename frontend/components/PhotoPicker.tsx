'use client';

import { useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { resizeToAvatar } from '@/lib/image';
import { Avatar } from './ui';

/** تغيير الصورة الشخصية. endpoint: '/me/photo' لنفسك، أو '/admin/users/:id/photo' للأدمن */
export function PhotoPicker({
  name, photoUrl, endpoint, onDone, withButtons,
}: { name: string; photoUrl?: string | null; endpoint: string; onDone: () => void; withButtons?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function pick(file?: File) {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const image = await resizeToAvatar(file);
      await api(endpoint, { method: 'POST', body: { image } });
      onDone();
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : 'تعذر رفع الصورة');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  async function remove() {
    setBusy(true);
    setError('');
    try {
      await api(endpoint, { method: 'DELETE' });
      onDone();
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : 'تعذر حذف الصورة');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="photo-picker">
      <button type="button" className="photo-btn" onClick={() => input.current?.click()} disabled={busy} aria-label="تغيير الصورة">
        <Avatar name={name} photoUrl={photoUrl} />
        <span className="cam">{busy ? '…' : '✎'}</span>
      </button>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
      {withButtons && (
        <div className="row" style={{ gap: 8, marginTop: 6 }}>
          <button type="button" className="btn ghost" style={{ padding: '4px 10px', fontSize: 13 }} onClick={() => input.current?.click()} disabled={busy}>
            {busy ? 'جارٍ الرفع...' : photoUrl ? 'تغيير الصورة' : 'إضافة صورة'}
          </button>
          {photoUrl && endpoint === '/me/photo' && (
            <button type="button" className="btn ghost" style={{ padding: '4px 10px', fontSize: 13 }} onClick={remove} disabled={busy}>حذف</button>
          )}
        </div>
      )}
      {error && <span className="small danger-text">{error}</span>}
    </div>
  );
}
