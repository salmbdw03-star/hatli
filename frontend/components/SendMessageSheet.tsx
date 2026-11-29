'use client';

import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { Sheet } from './ui';

interface Person { id: string; name: string }

/** نافذة إرسال رسالة من الأدمن: للكل أو لشخص محدد. إن مُرّر targetId فهي لشخص واحد مباشرة */
export function SendMessageSheet({
  open, onClose, kind, people, targetId, targetName,
}: {
  open: boolean; onClose: () => void; kind: 'DRIVER' | 'COMPANY'; people: Person[]; targetId?: string; targetName?: string;
}) {
  const all = kind === 'DRIVER' ? 'كل المناديب' : 'كل الشركات';
  const [mode, setMode] = useState<'ALL' | 'ONE'>(targetId ? 'ONE' : 'ALL');
  const [pick, setPick] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');

  const recipient = targetId ?? pick;
  const canSend = body.trim().length > 0 && (mode === 'ALL' || !!recipient);

  async function send() {
    setBusy(true);
    setError('');
    try {
      const payload = mode === 'ALL'
        ? { audience: kind === 'DRIVER' ? 'ALL_DRIVERS' : 'ALL_COMPANIES', title: title.trim() || undefined, body: body.trim() }
        : { audience: 'SINGLE', userId: recipient, title: title.trim() || undefined, body: body.trim() };
      const res = await api<{ recipients: number }>('/admin/messages', { method: 'POST', body: payload });
      setSent(`تم الإرسال إلى ${res.recipients} ${res.recipients === 1 ? 'مستلم' : 'مستلمين'}`);
      setTitle('');
      setBody('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'تعذر الإرسال');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="إرسال رسالة">
      {!targetId && (
        <div className="grid-2f">
          <button className={`btn sm ${mode === 'ALL' ? 'primary' : 'ghost'}`} onClick={() => setMode('ALL')}>{all}</button>
          <button className={`btn sm ${mode === 'ONE' ? 'primary' : 'ghost'}`} onClick={() => setMode('ONE')}>شخص محدد</button>
        </div>
      )}
      {targetId && <p className="muted">إلى: {targetName}</p>}
      {mode === 'ONE' && !targetId && (
        <select className="select" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="المستلم">
          <option value="">اختر المستلم</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      )}
      <div className="field">
        <label htmlFor="mt">العنوان (اختياري)</label>
        <input id="mt" className="input" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="mb">الرسالة</label>
        <textarea id="mb" className="input" style={{ height: 110, padding: 12, resize: 'vertical' }} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} />
      </div>
      {error && <div className="alert">{error}</div>}
      {sent && <div className="success">{sent}</div>}
      <button className="btn primary" disabled={busy || !canSend} onClick={send}>{busy ? 'جارٍ الإرسال...' : 'إرسال'}</button>
      <button className="btn ghost" onClick={onClose}>إغلاق</button>
    </Sheet>
  );
}
