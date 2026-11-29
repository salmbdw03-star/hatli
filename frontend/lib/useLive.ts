'use client';

import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { tokenStore } from './api';

export interface LivePos { lat: number; lng: number }

/**
 * اتصال Socket.IO لاستقبال موقع المندوب لحظياً.
 * يرجع مواقع حسب tripId (للشركة) أو driverId (للأدمن). إن فشل الاتصال نبقى على التحديث الدوري العادي.
 */
export function useLiveDrivers(): { byTrip: Record<string, LivePos>; byDriver: Record<string, LivePos>; connected: boolean } {
  const [byTrip, setByTrip] = useState<Record<string, LivePos>>({});
  const [byDriver, setByDriver] = useState<Record<string, LivePos>>({});
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    try { if (sessionStorage.getItem('hatli_guest')) return; } catch { /* تجاهل */ }
    const token = tokenStore.get();
    if (!token) return;
    const socket = io({ path: '/api/socket.io', auth: { token }, reconnectionDelayMax: 10000 });
    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('driver:location', (m: { tripId?: string; driverId?: string; lat: number; lng: number }) => {
      const pos = { lat: m.lat, lng: m.lng };
      if (m.tripId) setByTrip((p) => ({ ...p, [m.tripId as string]: pos }));
      if (m.driverId) setByDriver((p) => ({ ...p, [m.driverId as string]: pos }));
    });
    return () => { socket.close(); };
  }, []);

  return { byTrip, byDriver, connected };
}
