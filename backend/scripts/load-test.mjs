// اختبار ضغط بسيط لهاتلي: يحاكي N مستخدماً في نفس الوقت (بدون أي حزم إضافية، يحتاج Node 18+)
// الاستعمال:
//   node scripts/load-test.mjs                       (70 مستخدماً، 30 ثانية، على localhost:4000)
//   node scripts/load-test.mjs 100 60                (100 مستخدم، 60 ثانية)
// لاختبار مستخدم مسجّل (اختياري): اضبط TEST_PHONE و TEST_SECRET في نفس نافذة PowerShell قبل التشغيل
const USERS = Number(process.argv[2] ?? 70);
const SECONDS = Number(process.argv[3] ?? 30);
const BASE = process.env.BASE_URL ?? 'http://localhost:4000/api';
const PHONE = process.env.TEST_PHONE, SECRET = process.env.TEST_SECRET;

const lat = [], codes = {};
let total = 0, netErr = 0;
const stop = Date.now() + SECONDS * 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function hit(path, ip, opt = {}) {
  const t0 = performance.now();
  try {
    const res = await fetch(BASE + path, { ...opt, headers: { 'x-forwarded-for': ip, 'content-type': 'application/json', ...(opt.headers ?? {}) } });
    lat.push(performance.now() - t0); total++;
    codes[res.status] = (codes[res.status] ?? 0) + 1;
    return res;
  } catch { netErr++; total++; return null; }
}

async function user(i) {
  const ip = `10.${(i >> 8) & 255}.${i & 255}.9`; // عنوان وهمي لكل مستخدم، حتى لا يحسبهم الخادم جهازاً واحداً
  let token = null;
  if (PHONE && SECRET) {
    const r = await hit('/auth/login', ip, { method: 'POST', body: JSON.stringify({ phone: PHONE, secret: SECRET }) });
    if (r && r.ok) token = (await r.json()).token ?? null;
  }
  while (Date.now() < stop) {
    await hit('/auth/pricing', ip);
    await hit('/auth/support', ip);
    if (token) await hit('/auth/me', ip, { headers: { authorization: `Bearer ${token}` } });
    await sleep(1000 + Math.random() * 2000); // المستخدم الحقيقي يتوقف بين الطلبات
  }
}

console.log(`نبدأ: ${USERS} مستخدماً لمدة ${SECONDS} ثانية على ${BASE}`);
await Promise.all(Array.from({ length: USERS }, (_, i) => sleep(i * 20).then(() => user(i + 1))));
lat.sort((a, b) => a - b);
const p = (q) => (lat.length ? lat[Math.min(lat.length - 1, Math.floor(lat.length * q))].toFixed(0) : '-');
console.log('\n=== النتيجة ===');
console.log(`الطلبات: ${total} | في الثانية: ${(total / SECONDS).toFixed(1)} | أخطاء اتصال: ${netErr}`);
console.log('رموز الاستجابة:', codes);
console.log(`زمن الاستجابة (مللي ثانية): متوسط الحالات ${p(0.5)} | 95% ${p(0.95)} | 99% ${p(0.99)} | الأبطأ ${lat.length ? lat[lat.length - 1].toFixed(0) : '-'}`);
const bad = Object.entries(codes).filter(([c]) => Number(c) >= 400).reduce((a, [, n]) => a + n, 0) + netErr;
console.log(bad === 0 ? 'الحكم: ممتاز، لا أخطاء.' : `الحكم: فيه ${bad} طلب فشل. ابعت لي النتيجة كاملة.`);
