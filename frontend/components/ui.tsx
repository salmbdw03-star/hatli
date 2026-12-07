'use client';

import { ReactNode, useState } from 'react';
import { assetUrl } from '@/lib/api';

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet stack" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="grab" />
        <h2 style={{ fontSize: 20 }}>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function ConfirmSheet({
  open, onClose, onConfirm, title, text, confirmLabel, danger = false, busy = false,
}: {
  open: boolean; onClose: () => void; onConfirm: () => void; title: string; text: string;
  confirmLabel: string; danger?: boolean; busy?: boolean;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <p className="muted">{text}</p>
      <button className={`btn ${danger ? 'danger' : 'primary'}`} onClick={onConfirm} disabled={busy}>
        {busy ? 'جارٍ التنفيذ...' : confirmLabel}
      </button>
      <button className="btn ghost" onClick={onClose} disabled={busy}>إلغاء</button>
    </Sheet>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <div className="row between">
      <div>
        <div>{label}</div>
        {hint && <div className="small muted">{hint}</div>}
      </div>
      <button
        type="button" role="switch" aria-checked={checked} aria-label={label}
        className={`switch${checked ? ' on' : ''}`} onClick={() => onChange(!checked)}
      >
        <span />
      </button>
    </div>
  );
}

export function Field({
  label, value, onChange, type = 'text', ltr = false, placeholder, inputMode, hint,
}: {
  label: string; value: string; onChange: (v: string) => void; type?: string; ltr?: boolean;
  placeholder?: string; inputMode?: 'text' | 'tel' | 'decimal' | 'numeric'; hint?: string;
}) {
  const id = `f-${label}`;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id} className={`input${ltr ? ' ltr' : ''}`} type={type} inputMode={inputMode}
        placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)}
      />
      {hint && <span className="small muted">{hint}</span>}
    </div>
  );
}

export function CopyButton({ text, label = 'نسخ' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button" className="btn ghost"
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1800); } catch { /* غير متاح */ }
      }}
    >
      {done ? 'تم النسخ' : label}
    </button>
  );
}

export function Avatar({ name, photoUrl }: { name: string; photoUrl?: string | null }) {
  // eslint-disable-next-line @next/next/no-img-element
  if (photoUrl) return <img className="avatar" src={assetUrl(photoUrl) ?? undefined} alt="" />;
  return <span className="avatar" aria-hidden="true">{name.trim().charAt(0)}</span>;
}

export function StatusBadge({ status }: { status: 'ACTIVE' | 'SUSPENDED' }) {
  return status === 'SUSPENDED'
    ? <span className="badge danger">موقوف مؤقتاً</span>
    : <span className="badge ok">نشط</span>;
}

/** هيكل تحميل بدل النص الجامد: يعطي إحساس السرعة ويمنع قفز الصفحة */
export function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="skeleton-list" role="status" aria-busy="true" aria-label="جارٍ التحميل">
      {Array.from({ length: rows }, (_, i) => <i key={i} />)}
    </div>
  );
}
