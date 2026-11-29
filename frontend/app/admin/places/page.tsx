'use client';

import { useState } from 'react';
import { AdminPage } from '@/components/AdminPage';
import { MapPicker } from '@/components/map/lazy';
import { Sheet } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';
import { Point } from '@/lib/types';

interface Known { id: string; name: string; lat: number; lng: number }

export default function AdminPlacesPage() {
  const { data, error, loading, reload } = useApi<Known[]>('/admin/places');
  const [picking, setPicking] = useState(false);
  const [point, setPoint] = useState<Point | null>(null);
  const [name, setName] = useState('');
  const [filter, setFilter] = useState('');
  const act = useAction();

  const save = async () => {
    if (!point) return;
    const ok = await act.run(() => api('/admin/places', { method: 'POST', body: { name: name.trim(), lat: point.lat, lng: point.lng } }));
    if (ok) { setPoint(null); setName(''); reload(); }
  };
  const remove = async (p: Known) => {
    if (!confirm(`حذف «${p.name}»؟`)) return;
    await act.run(() => api(`/admin/places/${p.id}`, { method: 'DELETE' }));
    reload();
  };

  const list = (data ?? []).filter((p) => !filter.trim() || p.name.includes(filter.trim()));

  return (
    <AdminPage back="/admin" title="الأماكن المعروفة">
      <p className="small muted">أي مكان تضيفه هنا يظهر في بحث كل الشركات عند اختيار الاستلام أو التسليم، مثل المولات والمستشفيات والميادين.</p>
      <button className="btn primary big" onClick={() => setPicking(true)}>+ إضافة مكان</button>
      {(data?.length ?? 0) > 6 && <input className="input" placeholder="بحث في القائمة" value={filter} onChange={(e) => setFilter(e.target.value)} />}

      {error && <div className="alert">{error}</div>}
      {act.error && <div className="alert">{act.error}</div>}
      {loading && <div className="empty">جارٍ التحميل...</div>}
      {data && data.length === 0 && <div className="empty">لم تضف أي مكان بعد</div>}
      <div className="list">
        {list.map((p) => (
          <div key={p.id} className="item row between">
            <div>
              <strong>{p.name}</strong>
              <div className="small muted num">{p.lat.toFixed(5)}, {p.lng.toFixed(5)}</div>
            </div>
            <button className="btn ghost" onClick={() => remove(p)}>حذف</button>
          </div>
        ))}
      </div>

      {picking && (
        <MapPicker
          title="حدد المكان على الخريطة"
          confirmLabel="تأكيد المكان"
          saved={(data ?? []).map((k) => ({ ...k, shared: true }))}
          onClose={() => setPicking(false)}
          onPick={(p) => { setPoint(p); setName(p.text && p.text !== 'نقطة على الخريطة' ? p.text : ''); }}
        />
      )}

      <Sheet open={!!point} onClose={() => setPoint(null)} title="اسم المكان">
        <label className="stack">
          <span className="label">الاسم كما يكتبه الناس في البحث</span>
          <input className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="مثال: مجمع الفويهات" autoFocus />
        </label>
        <button className="btn primary big" disabled={act.busy || name.trim().length < 2} onClick={save}>{act.busy ? 'جارٍ الحفظ...' : 'حفظ'}</button>
        <button className="btn ghost" onClick={() => setPoint(null)}>إلغاء</button>
      </Sheet>
    </AdminPage>
  );
}
