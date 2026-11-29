'use client';

import { useEffect, useState } from 'react';

interface Props {
  phase: 'SEARCH' | 'ADMIN' | null | undefined;
  secondsLeft: number | null | undefined;
}

const R = 34;
const C = 2 * Math.PI * R;

/** عداد البحث عن مندوب. القيمة تأتي من الخادم وتنزل كل ثانية محلياً، وتُصحَّح مع كل تحديث */
export function SearchCountdown({ phase, secondsLeft }: Props) {
  const [left, setLeft] = useState(secondsLeft ?? 0);
  const [total, setTotal] = useState(Math.max(secondsLeft ?? 0, 1));

  useEffect(() => {
    if (secondsLeft == null) return;
    setLeft(secondsLeft);
    setTotal((t) => Math.max(t, secondsLeft, 1));
  }, [secondsLeft]);

  // عند تبدّل المرحلة نبدأ مقياس الحلقة من جديد
  useEffect(() => { setTotal(Math.max(secondsLeft ?? 0, 1)); }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const id = setInterval(() => setLeft((v) => (v > 0 ? v - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, []);

  if (!phase || secondsLeft == null) return null;

  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  const frac = Math.min(1, left / total);

  const title = phase === 'SEARCH'
    ? (left > 0 ? 'نبحث عن أقرب مندوب' : 'ننهي البحث...')
    : (left > 0 ? 'لم يتوفر مندوب قريب' : 'لا يوجد مندوب جاهز');
  const sub = phase === 'SEARCH'
    ? 'يصل طلبك لأقرب مندوب متاح، وسنخبرك فور قبوله.'
    : (left > 0 ? 'الإدارة تحاول تعيين مندوب لك الآن.' : 'سيُلغى الطلب ويرجع مبلغه كاملاً إلى محفظتك.');

  return (
    <div className="countdown" role="timer" aria-live="off">
      <svg width="84" height="84" viewBox="0 0 84 84" aria-hidden="true">
        <circle cx="42" cy="42" r={R} className="cd-track" />
        <circle cx="42" cy="42" r={R} className="cd-bar" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} transform="rotate(-90 42 42)" />
        <text x="42" y="48" textAnchor="middle" className="cd-text">{mm}:{ss}</text>
      </svg>
      <div>
        <strong>{title}</strong>
        <p className="small muted">{sub}</p>
      </div>
    </div>
  );
}
