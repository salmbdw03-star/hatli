'use client';

import { ReactNode, useState } from 'react';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';
import { Sheet } from './ui';

const DRIVER_REASONS: [string, string][] = [
  ['BREAKDOWN', '🔧 تعطلت سيارتي'], ['ACCIDENT', '⚠️ حادث'], ['CLIENT', '🏢 مشكلة مع الشركة'], ['ORDER', '📦 مشكلة في الطلب'], ['OTHER', '💬 شي آخر'],
];
const COMPANY_REASONS: [string, string][] = [['ORDER', '📦 مشكلة في طلب'], ['OTHER', '💬 استفسار أو شي آخر']];

/** زر واضح يفتح نافذة: اختر المشكلة، اكتب ملاحظة، تصل الإدارة داخل التطبيق، مع اتصال وواتساب كبديل */
export function ContactSupport({ kind, tripId, tripInfo, label = 'تواصل مع الدعم', className = 'btn ghost', renderButton }: {
  kind: 'driver' | 'company'; tripId?: string; tripInfo?: string; label?: string; className?: string;
  /** زر مخصص بدل الزر الافتراضي (مثلاً زر الشريط العلوي) */
  renderButton?: (open: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  const act = useAction();
  const { data } = useApi<{ phone: string }>('/me/support');
  const reasons = kind === 'driver' ? DRIVER_REASONS : COMPANY_REASONS;
  const phone = (data?.phone ?? '').replace(/\D/g, '');
  const intl = phone ? (phone.startsWith('218') ? phone : `218${phone.replace(/^0/, '')}`) : '';
  const msg = encodeURIComponent(`مرحباً${tripInfo ? `، بخصوص مشوار: ${tripInfo}` : ''}`);
  const chosen = reasons.find(([k]) => k === reason)?.[1].replace(/^\S+\s/, '') ?? '';

  const close = () => { setOpen(false); setSent(false); setReason(''); setText(''); act.setError(''); };
  const send = async () => {
    const body = (text.trim() || chosen).slice(0, 500);
    if (body.length < 2) return;
    const ok = await act.run(() => api('/me/support-message', { method: 'POST', body: { reason: reason || 'OTHER', text: body, ...(tripId ? { tripId } : {}) } }));
    if (ok) setSent(true);
  };

  return (
    <>
      {renderButton ? renderButton(() => setOpen(true)) : <button type="button" className={className} onClick={() => setOpen(true)}>{label}</button>}
      <Sheet open={open} onClose={close} title="التواصل مع الدعم">
        {sent ? (
          <>
            <div className="note"><b>وصلت رسالتك ✓</b><br />الإدارة تشوفها الآن وتتواصل معك. لو الموضوع عاجل اتصل بنا مباشرة:</div>
          </>
        ) : (
          <>
            <p className="small muted">اختر ما يناسب، وتوصل رسالتك للإدارة مباشرة داخل التطبيق.</p>
            <div className="stack" role="radiogroup" aria-label="نوع المشكلة">
              {reasons.map(([k, l]) => (
                <button key={k} type="button" role="radio" aria-checked={reason === k} className={`btn ${reason === k ? 'primary' : 'ghost'}`} onClick={() => setReason(k)}>{l}</button>
              ))}
            </div>
            <div className="field">
              <label htmlFor="sm">ملاحظة (اختياري لو اخترت نوع المشكلة)</label>
              <input id="sm" className="input" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder="اكتب التفاصيل هنا" />
            </div>
            {act.error && <div className="alert">{act.error}</div>}
            <button className="btn primary" disabled={act.busy || (!reason && text.trim().length < 2)} onClick={send}>{act.busy ? 'جارٍ الإرسال...' : 'إرسال للدعم'}</button>
          </>
        )}
        {intl && (
          <div className="row">
            <a className="btn ghost" style={{ flex: 1 }} href={`tel:+${intl}`}>اتصال بالدعم</a>
            <a className="btn ghost" style={{ flex: 1 }} href={`https://wa.me/${intl}?text=${msg}`} target="_blank" rel="noopener noreferrer">واتساب الدعم</a>
          </div>
        )}
        <button className="btn ghost" onClick={close}>{sent ? 'تمام' : 'إغلاق'}</button>
      </Sheet>
    </>
  );
}
