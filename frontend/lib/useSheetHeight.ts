import { useEffect, useRef } from 'react';

/** يقيس ارتفاع الكرت السفلي ويضعه متغيراً CSS (--sheet-h) حتى يبقى زر «العودة» فوقه دائماً */
export function useSheetHeight(active: boolean) {
  const root = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const r = root.current; const s = sheet.current;
    if (!active || !r || !s) return;
    const set = () => r.style.setProperty('--sheet-h', `${s.offsetHeight}px`);
    set();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(set);
    ro.observe(s);
    return () => ro.disconnect();
  });
  return { root, sheet };
}
