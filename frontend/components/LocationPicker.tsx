'use client';

import { useState } from 'react';
import { useApi } from '@/lib/hooks';
import { getPosition } from '@/lib/geo';
import { Point, SavedPlace } from '@/lib/types';
import { MapPicker } from './map/lazy';
import { Sheet } from './ui';

/**
 * اختيار نقطة: موقعي الحالي، موقع الشركة، أو مكان محفوظ.
 * الاختيار من الخريطة سيُضاف هنا لاحقاً بدون تغيير باقي الصفحات.
 */
export function LocationPicker({
  open, onClose, onPick, title, companyPoint, companyText,
}: {
  open: boolean; onClose: () => void; onPick: (p: Point) => void; title: string;
  companyPoint?: { lat: number; lng: number } | null; companyText?: string | null;
}) {
  const places = useApi<SavedPlace[]>(open ? '/company/places' : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [mapOpen, setMapOpen] = useState(false);

  async function here() {
    setBusy(true);
    setError('');
    try {
      const p = await getPosition();
      onPick({ ...p, text: 'موقعي الحالي' });
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally { setBusy(false); }
  }

  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {error && <div className="alert">{error}</div>}
      <button className="choice" onClick={here} disabled={busy}>
        <span className="icon" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /><circle cx="12" cy="12" r="7" /></svg>
        </span>
        <span><strong>{busy ? 'جارٍ تحديد موقعك...' : 'موقعي الحالي'}</strong><span className="sub">حسب GPS الجهاز</span></span>
      </button>
      <button className="choice" onClick={() => setMapOpen(true)}>
        <span className="icon" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21s7-6.2 7-11a7 7 0 10-14 0c0 4.8 7 11 7 11z" /><circle cx="12" cy="10" r="2.5" /></svg>
        </span>
        <span><strong>اختيار من الخريطة</strong><span className="sub">ابحث بالاسم أو حدّد المكان بنفسك</span></span>
      </button>
      {companyPoint && (
        <button className="choice" onClick={() => { onPick({ ...companyPoint, text: companyText || 'موقع الشركة' }); onClose(); }}>
          <span className="icon" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 21V8l8-5 8 5v13M9 21v-6h6v6" /></svg>
          </span>
          <span><strong>موقع الشركة</strong><span className="sub">{companyText}</span></span>
        </button>
      )}
      {places.data && places.data.length > 0 && <span className="section-title">أماكنك المحفوظة</span>}
      {places.data?.map((p) => (
        <button key={p.id} className="choice" onClick={() => { onPick({ lat: p.lat, lng: p.lng, text: p.name }); onClose(); }}>
          <span className="icon" aria-hidden="true">★</span>
          <span><strong>{p.name}</strong>{p.text && <span className="sub">{p.text}</span>}</span>
        </button>
      ))}
      <button className="btn ghost" onClick={onClose}>إلغاء</button>
      {mapOpen && (
        <MapPicker
          title={title} start={companyPoint} saved={places.data ?? []}
          onClose={() => setMapOpen(false)}
          onPick={(pt) => { onPick(pt); onClose(); }}
        />
      )}
    </Sheet>
  );
}
