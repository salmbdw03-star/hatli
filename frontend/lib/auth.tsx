'use client';

import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, tokenStore } from './api';

export type Role = 'ADMIN' | 'DRIVER' | 'COMPANY';

export interface SessionUser {
  id: string;
  role: Role;
  name: string;
  phone: string;
  photoUrl?: string | null;
  mustChangeSecret?: boolean;
  guest?: boolean;
}

interface LoginResult {
  token: string;
  user: SessionUser;
}

interface AuthState {
  user: SessionUser | null;
  loading: boolean;
  login: (phone: string, secret: string) => Promise<SessionUser>;
  setSession: (result: LoginResult) => void;
  enterAsGuest: (role: 'COMPANY' | 'DRIVER') => void;
  logout: () => void;
}

const GUEST_KEY = 'hatli_guest';
const Ctx = createContext<AuthState | null>(null);

export const homePath = (role: Role) =>
  role === 'ADMIN' ? '/admin' : role === 'DRIVER' ? '/driver' : '/company';

function readGuest(): SessionUser | null {
  try {
    const role = sessionStorage.getItem(GUEST_KEY);
    if (role !== 'COMPANY' && role !== 'DRIVER') return null;
    // وضع الزائر: بيانات وهمية فقط، ولا يتصل بالخادم ولا بقاعدة البيانات
    return { id: 'guest', role, name: role === 'COMPANY' ? 'شركة تجريبية' : 'مندوب تجريبي', phone: '', guest: true };
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const guest = readGuest();
    if (guest) {
      setUser(guest);
      setLoading(false);
      return;
    }
    if (!tokenStore.get()) {
      setLoading(false);
      return;
    }
    api<SessionUser>('/auth/me')
      .then(setUser)
      .catch(() => tokenStore.clear())
      .finally(() => setLoading(false));
  }, []);

  const logout = useCallback(() => {
    tokenStore.clear();
    try { sessionStorage.removeItem(GUEST_KEY); } catch { /* غير متاح */ }
    setUser(null);
  }, []);

  useEffect(() => {
    const onUnauthorized = () => logout();
    window.addEventListener('hatli:unauthorized', onUnauthorized);
    return () => window.removeEventListener('hatli:unauthorized', onUnauthorized);
  }, [logout]);

  const setSession = useCallback((result: LoginResult) => {
    tokenStore.set(result.token);
    setUser(result.user);
  }, []);

  const login = useCallback(async (phone: string, secret: string) => {
    const result = await api<LoginResult>('/auth/login', { method: 'POST', body: { phone, secret }, auth: false });
    setSession(result);
    return result.user;
  }, [setSession]);

  const enterAsGuest = useCallback((role: 'COMPANY' | 'DRIVER') => {
    tokenStore.clear();
    try { sessionStorage.setItem(GUEST_KEY, role); } catch { /* غير متاح */ }
    setUser(readGuest());
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, setSession, enterAsGuest, logout }),
    [user, loading, login, setSession, enterAsGuest, logout],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
