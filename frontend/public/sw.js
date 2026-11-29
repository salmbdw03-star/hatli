/* هاتلي — Service Worker
   وظيفتان فقط: صفحة «لا يوجد اتصال» عند انقطاع الشبكة، واستقبال الإشعارات الخارجية.
   لا نخزّن بيانات التطبيق ولا الـ API، حتى لا يرى المستخدم معلومات قديمة (أرصدة، حالات مشاوير). */
const CACHE = 'hatli-shell-v1';
const SHELL = ['/offline.html', '/icons/icon-192.png', '/icons/badge-96.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.mode !== 'navigate') return;
  e.respondWith(fetch(req).catch(() => caches.match('/offline.html')));
});

self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch { data = { title: 'هاتلي', body: e.data ? e.data.text() : '' }; }
  const urgent = !!data.urgent;
  e.waitUntil(
    self.registration.showNotification(data.title || 'هاتلي', {
      body: data.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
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
