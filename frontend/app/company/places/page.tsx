'use client';

import { useState } from 'react';
import { CompanyPage } from '@/components/CompanyPage';
import { MapPicker } from '@/components/map/lazy';
import { ConfirmSheet, Field, Sheet } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';
import { SavedPlace } from '@/lib/types';

function Content() {
  const { data, error, reload } = useApi<SavedPlace[]>('/company/places');
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [del, setDel] = useState<SavedPlace | null>(null);
  const [pt, setPt] = useState<{ lat: number; lng: number; text?: string | null } | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const act = useAction();

  async function save() {
    if (!pt) return;
    const ok = await act.run(async () => {
      await api('/company/places', { method: 'POST', body: { name: name.trim(), text: text.trim() || undefined, lat: pt.lat, lng: pt.lng } });
      return true;
    });
    if (ok) { setOpen(false); setName(''); setText(''); setPt(null); reload(); }
  }
  async function remove() {
    if (!del) return;
    const ok = await act.run(() => api(`/company/places/${del.id}`, { method: 'DELETE' }));
    if (ok) { setDel(null); reload(); }
  }

  return (
    <>
      {error && <div className="alert">{error}</div>}
      <p className="small muted">احفظ الأماكن التي تتكرر (المحل، المخزن، عملاء ثابتين) لتختارها بلمسة عند الطلب.</p>
      {data && data.length === 0 && <div className="empty">لا توجد أماكن محفوظة</div>}
      <div className="list">
        {data?.map((p) => (
          <div key={p.id} className="item row between">
            <div><strong>{p.name}</strong>{p.text && <div className="small muted">{p.text}</div>}</div>
            <button className="link-btn danger" onClick={() => setDel(p)}>حذف</button>
          </div>
        ))}
      </div>
      <button className="btn primary" onClick={() => { act.setError(''); setPt(null); setName(''); setText(''); setMapOpen(true); }}>+ إضافة مكان من الخريطة</button>

      <Sheet open={open} onClose={() => setOpen(false)} title="حفظ مكان جديد">
        {pt && <div className="note">المكان المحدد: {pt.text || 'نقطة على الخريطة'}</div>}
        <Field label="الاسم" value={name} onChange={setName} placeholder="مثال: المحل الرئيسي" />
        <Field label="وصف (اختياري)" value={text} onChange={setText} placeholder="مثال: بجانب مصرف الجمهورية" />
        {act.error && <div className="alert">{act.error}</div>}
        <button className="btn primary" disabled={act.busy || !name.trim() || !pt} onClick={save}>{act.busy ? 'جارٍ الحفظ...' : 'حفظ'}</button>
        <button className="btn ghost" onClick={() => setOpen(false)}>إلغاء</button>
      </Sheet>
      {mapOpen && (
        <MapPicker
          title="حدّد المكان" saved={data ?? []} onClose={() => setMapOpen(false)}
          onPick={(p) => { setPt(p); setName(p.text && p.text !== 'نقطة على الخريطة' ? p.text : ''); setOpen(true); }}
        />
      )}
      <ConfirmSheet open={!!del} onClose={() => setDel(null)} onConfirm={remove} busy={act.busy} danger
        title="حذف المكان" text={`سيُحذف «${del?.name}» من أماكنك المحفوظة.`} confirmLabel="حذف" />
    </>
  );
}

export default function PlacesPage() {
  return <CompanyPage back="/company/more" title="الأماكن المحفوظة"><Content /></CompanyPage>;
}
