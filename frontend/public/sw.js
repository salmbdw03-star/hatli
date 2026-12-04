/* هاتلي — Service Worker
   وظائفه: صفحة «لا يوجد اتصال» عند انقطاع الشبكة، واستقبال الإشعارات الخارجية.
   لا يخزّن كود التطبيق (HTML/JS/CSS) ولا الـ API أبداً، فلا يوجد «كاش قديم» يمكن أن يعلق عليه المستخدم:
   كل فتح للتطبيق يجلب الصفحات من الخادم، وملفات _next/static لها بصمة في اسمها فتتجدد وحدها.
   لذلك التفعيل الفوري (skipWaiting + claim) آمن هنا، ولا يمكن أن يخلط نسخة قديمة بجديدة.
   النسخة الجديدة من التطبيق تكتشفها الصفحة نفسها (lib/updater.ts) وتطبّقها في لحظة آمنة. */
const CACHE = 'hatli-shell-v4'; // ارفع الرقم عند تغيير ملفات الهيكل أدناه
const SHELL = ['/offline.html', '/icons/icon-192.png', '/icons/badge-96.png'];

self.addEventListener('install', (e) => {
  // reload: نجلب الملفات من الخادم مباشرة، لا من كاش المتصفح
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => (self.registration.navigationPreload ? self.registration.navigationPreload.enable().catch(() => {}) : null))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.mode !== 'navigate') return;
  // الصفحات دائماً من الشبكة (بدون كاش). صفحة «لا اتصال» فقط عند انقطاع الإنترنت
  // navigationPreload: الطلب يخرج للشبكة بالتوازي مع إقلاع الـ Service Worker (يوفّر ثواني على iOS)
  e.respondWith((async () => {
    try {
      const pre = e.preloadResponse ? await e.preloadResponse : null;
      return pre || await fetch(req, { cache: 'no-store' });
    } catch {
      return (await caches.match('/offline.html')) || Response.error();
    }
  })());
});

self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch { data = { title: 'هاتلي', body: e.data ? e.data.text() : '' }; }
  const urgent = !!data.urgent;
  e.waitUntil(
    self.registration.showNotification(data.title || 'هاتلي', {
      body: data.body || '',
      icon: '/icons/icon-192.png?v=4',
      badge: '/icons/badge-96.png?v=4',
      tag: data.tag || undefined,
      renotify: !!data.tag,
      dir: 'rtl',
      lang: 'ar',
      requireInteraction: urgent,
      vibrate: urgent ? [250, 120, 250, 120, 400] : [120],
      data: { url: data.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) {
          c.focus();
          if ('navigate' in c) return c.navigate(url);
          return;
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
