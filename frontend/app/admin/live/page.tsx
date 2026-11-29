'use client';

import { useMemo } from 'react';
import { AdminPage } from '@/components/AdminPage';
import { MapMarker, MapView } from '@/components/map/lazy';
import { StatusPill } from '@/components/trip';
import { useApi } from '@/lib/hooks';
import { useLiveDrivers } from '@/lib/useLive';
import { TripStatus } from '@/lib/types';

interface Live {
  drivers: { id: string; name: string; lat: number; lng: number; available: boolean; busy: boolean }[];
  trips: { id: string; status: TripStatus; company: string; pickup: { lat: number; lng: number }; drop: { lat: number; lng: number } }[];
}

export default function LivePage() {
  const { data, error } = useApi<Live>('/admin/live', 5000);
  const live = useLiveDrivers();

  const markers = useMemo<MapMarker[]>(() => {
    if (!data) return [];
    return [
      ...data.drivers.map((d) => ({ id: `d${d.id}`, lat: live.byDriver[d.id]?.lat ?? d.lat, lng: live.byDriver[d.id]?.lng ?? d.lng, kind: (d.busy ? 'driverBusy' : 'driver') as MapMarker['kind'], label: d.name })),
      ...data.trips.filter((t) => t.status === 'PENDING').map((t) => ({ id: `p${t.id}`, lat: t.pickup.lat, lng: t.pickup.lng, kind: 'pickup' as const, label: t.company })),
    ];
  }, [data, live.byDriver]);

  return (
    <AdminPage back="/admin" title="الخريطة الحية">
      {error && <div className="alert">{error}</div>}
      <MapView height={520} markers={markers} />
      <div className="row small muted" style={{ flexWrap: 'wrap', gap: 14 }}>
        <span><i className="dot-key" style={{ background: '#3b8cff' }} /> مندوب متاح</span>
        <span><i className="dot-key" style={{ background: '#8b5cf6' }} /> مندوب في مشوار</span>
        <span><i className="dot-key" style={{ background: '#2fb585' }} /> طلب ينتظر مندوباً</span>
      </div>
      <section className="card stack">
        <span className="section-title">المناديب المتصلون الآن: {data?.drivers.length ?? 0}</span>
        {data && data.drivers.length === 0 && <div className="empty">لا يوجد مندوب متصل. يظهر المندوب هنا عندما يفعّل «متاح» ويكون تطبيقه مفتوحاً.</div>}
        {data?.trips.map((t) => (
          <div key={t.id} className="row between small"><span>{t.company}</span><StatusPill status={t.status} /></div>
        ))}
      </section>
    </AdminPage>
  );
}
