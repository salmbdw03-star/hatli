// الافتراضي /api (نفس عنوان الموقع، ويحوّله Next للخادم). عنوان خارجي يُستعمل فقط إن ضُبط صراحةً وليس localhost
import { updateGuard } from './updateGuard';

const ENV_BASE = process.env.NEXT_PUBLIC_API_URL;
const BASE = ENV_BASE && !/localhost|127\.0\.0\.1/.test(ENV_BASE) ? ENV_BASE : '/api';
const TOKEN_KEY = 'hatli_token';

export const tokenStore = {
  get(): string | null {
    try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
  },
  set(token: string) {
    try { localStorage.setItem(TOKEN_KEY, token); } catch { /* التخزين غير متاح */ }
  },
  clear() {
    try { localStorage.removeItem(TOKEN_KEY); } catch { /* التخزين غير متاح */ }
  },
};

/** رابط ملف مرفوع (صورة) يخدمه الخادم. الروابط النسبية تُكمَّل بعنوان الخادم */
export function assetUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (/^https?:/i.test(url)) return url;
  return BASE.replace(/\/api\/?$/, '') + url;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

interface Options {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  auth?: boolean;
}

function isGuest(): boolean {
  try { return typeof window !== 'undefined' && !!sessionStorage.getItem('hatli_guest'); } catch { return false; }
}

export async function api<T>(path: string, { method = 'GET', body, auth = true }: Options = {}): Promise<T> {
  // وضع الزائر: بيانات وهمية داخل المتصفح، ولا اتصال بالخادم أبداً
  if (auth && isGuest()) {
    const { demoApi } = await import('./demo');
    return (await demoApi(path, method, body)) as T;
  }
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth) {
    const token = tokenStore.get();
    if (token) headers['Authorization'] = `Bearer ${token}`;
  }

  // العمليات التي تغيّر بيانات (غير GET) تمنع تحديث التطبيق التلقائي حتى تنتهي
  const mutating = method !== 'GET';
  if (mutating) updateGuard.begin();
  let res!: Response;
  let data: { message?: string | string[] } | null;
  try {
    try {
      res = await fetch(`${BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch {
      throw new ApiError(0, 'تعذر الاتصال بالخادم. تأكد من الإنترنت وحاول مرة أخرى.');
    }
    data = await res.json().catch(() => null);
  } finally {
    if (mutating) updateGuard.end();
  }
  if (!res.ok) {
    if (res.status === 401 && auth && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('hatli:unauthorized'));
    }
    const raw = data?.message;
    const message = Array.isArray(raw) ? raw.join('، ') : raw || 'حدث خطأ غير متوقع';
    throw new ApiError(res.status, message);
  }
  return data as T;
}
