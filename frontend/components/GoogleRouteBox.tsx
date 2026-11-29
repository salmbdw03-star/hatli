'use client';

import { useEffect, useRef, useState } from 'react';
import { haversineKm } from '@/lib/route';

interface LL { lat: number; lng: number }

/** زر اختياري للمندوب: يفتح خريطة جوجل (المسار من موقعه للوجهة) في صندوق فوق الخريطة، بدون مغادرة هاتلي. يعمل بدون مفتاح جوجل */
export function GoogleRouteButton({ me, target }: { me: LL | null; target: LL }) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState<LL | null>(me);
  const lastAt = useRef(0);

  // نحدّث نقطة البداية تلقائياً لما يتحرك المندوب أكثر من ١٥٠ م (وبفاصل لا يقل عن ١٠ ثواني)
  useEffect(() => {
    if (!open || !me) return;
    const now = Date.now();
    if (!from || (haversineKm(from, me) * 1000 > 150 && now - lastAt.current > 10000)) {
      lastAt.current = now;
      setFrom(me);
    }
  }, [open, me, from]);

  const src = `https://www.google.com/maps?output=embed&hl=ar&${from ? `saddr=${from.lat},${from.lng}&` : ''}daddr=${target.lat},${target.lng}&dirflg=d`;

  return (
    <>
      <button type="button" className="btn ghost" style={{ flex: 1 }} onClick={() => { setFrom(me); setOpen(true); }}>🗺️ خريطة جوجل</button>
      {open && (
        <div className="gbox" role="dialog" aria-label="خريطة جوجل">
          <iframe key={`${from?.lat}-${from?.lng}`} className="gbox-frame" src={src} title="خريطة جوجل" loading="lazy" referrerPolicy="no-referrer-when-downgrade" allow="geolocation" />
          <button type="button" className="gbox-close" onClick={() => setOpen(false)}>✕ إغلاق خريطة جوجل</button>
        </div>
      )}
    </>
  );
}
