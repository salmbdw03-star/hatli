'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { startUpdater } from './updater';

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallEvent | null = null;
let justInstalled = false; // تم التثبيت للتو والصفحة ما زالت في المتصفح
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/** يُستدعى مرة واحدة عند تحميل التطبيق: يسجل الـ Service Worker ويلتقط حدث التثبيت */
export function initPwa(): () => void {
  let stopUpdater: () => void = () => {};
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => { deferred = null; justInstalled = true; notify(); });
  // الـ Service Worker يُفحص من الخادم في كل مرة (بدون كاش المتصفح)، والتحديث التلقائي يعمل حتى لو لم يتوفر
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => { stopUpdater = startUpdater(reg); })
      .catch(() => { stopUpdater = startUpdater(); });
  } else {
    stopUpdater = startUpdater();
  }
  return () => { stopUpdater(); };
}

const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true);

const isIOS = () => typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent);

export interface DeviceInfo {
  os: 'ios' | 'android' | 'desktop';
  browser: 'safari' | 'chrome' | 'samsung' | 'firefox' | 'edge' | 'other';
  /** متصفح داخل تطبيق (واتساب، فيسبوك...) لا يدعم التثبيت */
  inApp: boolean;
}

export function getDevice(): DeviceInfo {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const ipadOS = typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  const os = /iphone|ipad|ipod/i.test(ua) || ipadOS ? 'ios' : /android/i.test(ua) ? 'android' : 'desktop';
  const inApp = /FBAN|FBAV|Instagram|Snapchat|Line\/|MicroMessenger|TikTok|Telegram|; wv\)|WhatsApp/i.test(ua);
  let browser: DeviceInfo['browser'] = 'other';
  if (/SamsungBrowser/i.test(ua)) browser = 'samsung';
  else if (/EdgA|EdgiOS|Edg\//i.test(ua)) browser = 'edge';
  else if (/FxiOS|Firefox/i.test(ua)) browser = 'firefox';
  else if (/CriOS|Chrome/i.test(ua)) browser = 'chrome';
  else if (/Safari/i.test(ua)) browser = 'safari';
  return { os, browser, inApp };
}

export function useInstall() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);

  const install = useCallback(async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    deferred = null;
    notify();
  }, []);

  return { installed: isStandalone() || justInstalled, canPrompt: !!deferred, ios: isIOS(), install, device: getDevice() };
}

// ---------- الإشعارات الخارجية ----------

export type PushState = 'unsupported' | 'need-install' | 'denied' | 'off' | 'on' | 'server-off';

function keyToBytes(b64: string): Uint8Array {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function getPushState(): Promise<PushState> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('Notification' in window)) {
    return isIOS() && !isStandalone() ? 'need-install' : 'unsupported';
  }
  if (!('PushManager' in window)) return isIOS() && !isStandalone() ? 'need-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub && Notification.permission === 'granted') return 'on';
  } catch { /* تجاهل */ }
  return 'off';
}

export async function enablePush(): Promise<void> {
  const { publicKey } = await api<{ publicKey: string | null }>('/me/push/key');
  if (!publicKey) throw new Error('الإشعارات غير مفعّلة على الخادم بعد. تواصل مع الإدارة.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('لم يتم السماح بالإشعارات. فعّلها من إعدادات المتصفح للموقع.');
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) as BufferSource });
  const json = sub.toJSON();
  await api('/me/push/subscribe', { method: 'POST', body: { endpoint: json.endpoint, keys: json.keys } });
}

export async function disablePush(): Promise<void> {
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return;
  await api('/me/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }).catch(() => { /* نكمل الإلغاء محلياً */ });
  await sub.unsubscribe();
}

export function usePush() {
  const [state, setState] = useState<PushState | null>(null);
  const refresh = useCallback(async () => {
    const s = await getPushState();
    if (s === 'off' || s === 'on') {
      try {
        const { publicKey } = await api<{ publicKey: string | null }>('/me/push/key');
        if (!publicKey) return setState('server-off');
      } catch { /* نكمل بالحالة المحلية */ }
    }
    setState(s);
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  return { state, refresh };
}
