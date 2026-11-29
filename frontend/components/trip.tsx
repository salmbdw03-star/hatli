'use client';

import { STEPS, TRIP_LABEL, TRIP_STEP } from '@/lib/status';
import { formatMoney } from '@/lib/format';
import { Point, TripStatus } from '@/lib/types';

export function StatusPill({ status }: { status: TripStatus }) {
  return <span className={`pill s-${status.toLowerCase()}`}>{TRIP_LABEL[status]}</span>;
}

/** مسار: نقطة الاستلام ثم التسليم */
export function Route({ pickup, drop }: { pickup: Point; drop: Point }) {
  return (
    <div className="route">
      <div className="stop"><i className="pin a" /><span>{pickup.text || 'نقطة الاستلام'}</span></div>
      <div className="stop"><i className="pin b" /><span>{drop.text || 'نقطة التسليم'}</span></div>
    </div>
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
