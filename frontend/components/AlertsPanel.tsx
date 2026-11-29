'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { localPhone } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { AlertTrip } from '@/lib/types';
import { Price } from './trip';
import { ConfirmSheet } from './ui';

/** مشاوير لم يقبلها أحد: الأدمن يعيّن مندوباً يدوياً أو يلغي ويُرجع المبلغ */
export function AlertsPanel() {
  const { data, reload } = useApi<AlertTrip[]>('/admin/trips/alerts', 5000);
  const act = useAction();
  const [cancel, setCancel] = useState<AlertTrip | null>(null);

  if (!data || data.length === 0) return null;

  const assign = async (tripId: string, driverId: string) => {
    if (await act.run(() => api(`/admin/trips/${tripId}/assign`, { method: 'POST', body: { driverId } }))) reload();
  };
  const doCancel = async () => {
    if (cancel && (await act.run(() => api(`/admin/trips/${cancel.id}/cancel`, { method: 'POST', body: {} })))) { setCancel(null); reload(); }
  };

  return (
    <section className="stack alerts">
      <span className="section-title warn">⚠ مشاوير بلا مندوب ({data.length})</span>
      {act.error && <div className="alert">{act.error}</div>}
      {data.map((t) => (
        <div key={t.id} className="card stack">
          <div className="row between"><strong>{t.company}</strong><Price value={t.price} /></div>
          <div className="small muted">{t.pickupText || 'استلام'} ← {t.dropText || 'تسليم'}</div>
          <a className="small" href={`tel:${t.companyPhone}`}>اتصال بالشركة · <span className="ltr-text">{localPhone(t.companyPhone)}</span></a>
          {t.drivers.length === 0 && <div className="small muted">لا يوجد مندوب متاح الآن.</div>}
          {t.drivers.map((d) => (
            <div key={d.id} className="row between driver-row">
              <div><strong>{d.name}</strong><div className="small muted">{d.km != null ? `يبعد ${d.km} كم` : 'الموقع غير معروف'}</div></div>
              <button className="btn sm primary" disabled={act.busy} onClick={() => assign(t.id, d.id)}>تعيين</button>
            </div>
          ))}
          <button className="btn outline-danger" onClick={() => setCancel(t)}>إلغاء وإرجاع المبلغ</button>
        </div>
      ))}
      <ConfirmSheet open={!!cancel} onClose={() => setCancel(null)} onConfirm={doCancel} busy={act.busy} danger
        title="إلغاء المشوار" text="سيُرجع المبلغ إلى محفظة الشركة، وتظهر لها رسالة بأنه لا يوجد مندوب جاهز." confirmLabel="إلغاء وإرجاع" />
    </section>
  );
}
