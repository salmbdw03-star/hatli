'use client';

import { STEPS, TRIP_LABEL, TRIP_STEP } from '@/lib/status';
import { formatMoney } from '@/lib/format';
import { Point, TripStatus } from '@/lib/types';

export function StatusPill({ status }: { status: TripStatus }) {
  return <span className={`pill s-${status.toLowerCase()}`}>{TRIP_LABEL[status]}</span>;
}

/** تفاصيل الطلب: الاستلام ثم التسليم بالأسماء التي اختارها الزبون فعلاً (من بيانات المشوار، لا أسماء ثابتة) */
export function Route({ pickup, drop }: { pickup: Point; drop: Point }) {
  return (
    <div className="route-card">
      <div className="rc-title">📦 تفاصيل الطلب</div>
      <div className="rc-stop">
        <span className="rc-ico" aria-hidden="true">📍</span>
        <div><small>الاستلام</small><strong>{pickup.text || 'نقطة الاستلام'}</strong></div>
      </div>
      <div className="rc-arrow" aria-hidden="true">⬇️</div>
      <div className="rc-stop">
        <span className="rc-ico" aria-hidden="true">🏁</span>
        <div><small>التسليم</small><strong>{drop.text || 'نقطة التسليم'}</strong></div>
      </div>
    </div>
  );
}

/** سطران مختصران للقوائم: 📍 من ... / 📍 إلى ... */
export function Legs({ from, to }: { from?: string | null; to?: string | null }) {
  return (
    <span className="legs">
      <span>📍 من {from || 'الاستلام'}</span>
      <span>📍 إلى {to || 'التسليم'}</span>
    </span>
  );
}

/** شريط تقدم المشوار */
export function Progress({ status }: { status: TripStatus }) {
  const step = TRIP_STEP[status];
  if (step < 0) return null;
  return (
    <ol className="progress" aria-label="تقدم المشوار">
      {STEPS.map((s, i) => (
        <li key={s} className={i < step ? 'done' : i === step ? 'now' : ''}>
          <i />
          <span>{s}</span>
        </li>
      ))}
    </ol>
  );
}

export function Price({ value }: { value: string | number }) {
  return <span className="num">{formatMoney(value)}</span>;
}

export function Stars({ value }: { value: number }) {
  return <span className="stars" aria-label={`${value} من 5`}>{'★'.repeat(value)}<em>{'★'.repeat(5 - value)}</em></span>;
}
