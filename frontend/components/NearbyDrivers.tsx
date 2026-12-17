'use client';

import { useMemo } from 'react';
import { MapView } from '@/components/map/lazy';
import { useApi } from '@/lib/hooks';
import { lastKnownPosition } from '@/lib/geo';

/** مندوبون متاحون قريباً منك: سيارات تتحرك على الخريطة (بلا أسماء ولا مواقع دقيقة) */
export function NearbyDrivers({ point }: { point: { lat: number; lng: number } | null }) {
  const p = useMemo(() => point ?? lastKnownPosition() ?? { lat: 32.1167, lng: 20.0667 }, [point]);
  const { data, error } = useApi<{ count: number; drivers: { id: string; lat: number; lng: number }[] }>(`/company/nearby-drivers?lat=${p.lat}&lng=${p.lng}`, 10000);
  if (error && !data) return null; // الميزة اختيارية: لا نزعج الزبون بخطأ
  const markers = [
    ...(data?.drivers ?? []).map((d) => ({ id: d.id, lat: d.lat, lng: d.lng, kind: 'driver' as const })),
    { id: 'me', lat: p.lat, lng: p.lng, kind: 'me' as const },
  ];
  return (
    <section className="stack reveal" style={{ '--d': '40ms' } as React.CSSProperties}>
      <div className="row between">
        <span className="section-title">المندوبون المتاحون قريباً منك</span>
        {data && <span className="small muted">{data.count > 0 ? `${data.count} متاح الآن` : 'لا يوجد حالياً'}</span>}
      </div>
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <MapView markers={markers} height={200} />
      </div>
      {data && data.count === 0 && <p className="small muted">ما فيه مندوب متاح قريب الحين، وقد ياخذ طلبك وقت أطول من المعتاد.</p>}
    </section>
  );
}
