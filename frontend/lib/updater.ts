'use client';

import { BUILD_ID as GENERATED_ID } from './build-id.generated';
import { updateGuard } from './updateGuard';

/**
 * التحديث التلقائي الآمن.
 * - كل نسخة مبنية لها بصمة (BUILD_ID) مدمجة في الكود، والخادم يعرض بصمته على /app-version.
 * - إذا اختلفت البصمتان يعني نُشرت نسخة جديدة: نعيد تحميل التطبيق في لحظة آمنة فقط.
 * - جلسة الدخول (localStorage) وبيانات الطلبات في الخادم، فإعادة التحميل لا تفقد شيئاً.
 *
 * اللحظة الآمنة: لا طلب إرسال جارٍ، ولا مربع حوار/خريطة اختيار مفتوحة، ولا يوجد نص كتبه المستخدم في الصفحة ولم يُحفظ،
 * ولسنا في صفحة إنشاء طلب. ونطبّق عند: العودة للتطبيق بعد غيابه، أو التنقل لصفحة أخرى، أو خمول دقيقتين.
 */

/** نوع string عادي (لا حرفي) حتى تصح المقارنة مع 'dev' مهما كانت البصمة المولَّدة */
const BUILD_ID: string = GENERATED_ID;

const CHECK_MS = 5 * 60_000;     // فحص دوري (والتطبيق ظاهر)
const IDLE_MS = 2 * 60_000;      // خمول يسمح بالتطبيق
const TICK_MS = 15_000;
const LOOP_KEY = 'hatli_upd';    // يمنع حلقة إعادة تحميل لو بقيت النسخة القديمة تصل من كاش وسيط
const NO_RELOAD_PATHS = [/^\/company\/new/];

let pendingId: string | null = null;
let dirty = false;               // كتب المستخدم شيئاً في الصفحة الحالية
let lastTouch = Date.now();
let lastPath = '';

function recentlyReloadedFor(tag: string): boolean {
  try {
    const v = JSON.parse(sessionStorage.getItem(LOOP_KEY) || 'null') as { tag: string; at: number } | null;
    return !!v && v.tag === tag && Date.now() - v.at < 2 * 60_000;
  } catch { return false; }
}

function reloadNow(tag: string) {
  try { sessionStorage.setItem(LOOP_KEY, JSON.stringify({ tag, at: Date.now() })); } catch { /* غير متاح */ }
  window.location.reload();
}

function safeNow(): boolean {
  if (updateGuard.busy()) return false;
  if (dirty) return false;
  if (NO_RELOAD_PATHS.some((r) => r.test(location.pathname))) return false;
  const ae = document.activeElement as HTMLElement | null;
  if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return false;
  if (document.querySelector('.map-overlay, [role="dialog"], [role="alertdialog"]')) return false;
  return true;
}

function evaluate(reason: 'visible' | 'route' | 'tick') {
  if (!pendingId || !safeNow()) return;
  if (recentlyReloadedFor(pendingId)) return;
  if (reason === 'tick' && Date.now() - lastTouch < IDLE_MS) return;
  reloadNow(pendingId);
}

async function checkVersion() {
  if (BUILD_ID === 'dev' || !navigator.onLine) return;
  try {
    const r = await fetch('/app-version', { cache: 'no-store' });
    if (!r.ok) return;
    const { id } = (await r.json()) as { id?: string };
    if (id && id !== BUILD_ID) pendingId = id;
  } catch { /* لا اتصال الآن، نعيد لاحقاً */ }
}

async function checkSw(reg?: ServiceWorkerRegistration) {
  try { await reg?.update(); } catch { /* تجاهل */ }
}

/** ملفات الواجهة القديمة اختفت من الخادم بعد نشر جديد: نعيد التحميل مرة واحدة بدل شاشة معطلة */
function isChunkFailure(reason: unknown): boolean {
  const msg = String((reason as { message?: string } | null)?.message ?? reason ?? '');
  const name = String((reason as { name?: string } | null)?.name ?? '');
  return name === 'ChunkLoadError' || /Loading chunk|Loading CSS chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(msg);
}

export function startUpdater(reg?: ServiceWorkerRegistration): () => void {
  lastPath = location.pathname;
  const cleanups: (() => void)[] = [];
  const on = <K extends keyof WindowEventMap>(t: K, fn: (e: WindowEventMap[K]) => void, opts?: boolean | AddEventListenerOptions) => {
    window.addEventListener(t, fn as EventListener, opts);
    cleanups.push(() => window.removeEventListener(t, fn as EventListener, opts));
  };

  const touch = () => { lastTouch = Date.now(); };
  on('pointerdown', touch, { passive: true });
  on('keydown', touch);
  on('touchstart', touch, { passive: true });
  on('input', () => { dirty = true; touch(); }, true);

  const check = async () => { await Promise.all([checkVersion(), checkSw(reg)]); evaluate('tick'); };
  const onVisible = async () => {
    if (document.visibilityState !== 'visible') return;
    await Promise.all([checkVersion(), checkSw(reg)]);
    evaluate('visible');
  };
  document.addEventListener('visibilitychange', onVisible);
  cleanups.push(() => document.removeEventListener('visibilitychange', onVisible));
  on('online', () => { void check(); });

  const timers = [
    setInterval(() => { if (document.visibilityState === 'visible') void check(); }, CHECK_MS),
    setInterval(() => {
      // تغيّر الصفحة داخل التطبيق = لحظة مناسبة (المستخدم أنهى ما كان فيه)
      if (location.pathname !== lastPath) { lastPath = location.pathname; dirty = false; evaluate('route'); }
      else evaluate('tick');
    }, 1000 * 1),
  ];
  cleanups.push(() => timers.forEach(clearInterval));
  void checkVersion();

  // أخطاء تحميل الملفات بعد نشر نسخة جديدة
  on('error', (e) => {
    const t = e.target as HTMLElement | null;
    const src = t && 'src' in t ? String((t as HTMLScriptElement).src) : '';
    const href = t && 'href' in t ? String((t as HTMLLinkElement).href) : '';
    if ((src || href).includes('/_next/static/') && !recentlyReloadedFor('chunk')) reloadNow('chunk');
    else if (isChunkFailure(e.error) && !recentlyReloadedFor('chunk')) reloadNow('chunk');
  }, true);
  on('unhandledrejection', (e) => { if (isChunkFailure(e.reason) && !recentlyReloadedFor('chunk')) reloadNow('chunk'); });

  return () => cleanups.forEach((c) => c());
}
