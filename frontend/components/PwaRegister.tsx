'use client';

import { useEffect } from 'react';
import { initPwa } from '@/lib/pwa';

export function PwaRegister() {
  useEffect(() => {
    // التطبيق جاهز: نخفي شاشة الإقلاع المضمّنة بعد أول رسمة (وبحد أقصى 3 ثوان احتياطاً)
    const done = () => document.documentElement.classList.add('ready');
    const raf = requestAnimationFrame(() => requestAnimationFrame(done));
    const t = setTimeout(done, 3000);
    const stop = initPwa();
    return () => { cancelAnimationFrame(raf); clearTimeout(t); stop(); };
  }, []);
  return null;
}
