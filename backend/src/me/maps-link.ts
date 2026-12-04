/**
 * قراءة موقع من رابط Google Maps بأشكاله المختلفة (طويل، مختصر، مشاركة من الجوال، Place ID...).
 * دوال نقية قدر الإمكان حتى يسهل اختبارها. الاتصال بالإنترنت (لفك المختصر) يقتصر على نطاقات جوجل
 * وعبر https فقط، بحد أقصى للتحويلات والمهلة وحجم الصفحة (حماية من SSRF).
 */

export interface MapsPlace { lat: number; lng: number; name?: string; address?: string }

/** نطاقات مسموحة فقط (لا نتصل بأي نطاق آخر مهما كان الرابط) */
const GOOGLE_HOST = /^(?:[a-z0-9-]+\.)*google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/i;
const SHORT_HOST = /^(?:maps\.app\.goo\.gl|goo\.gl|g\.co|share\.google|g\.page)$/i;
export const isAllowedHost = (h: string) => GOOGLE_HOST.test(h) || SHORT_HOST.test(h);

const NUM = '-?\\d{1,3}(?:\\.\\d+)?';
const valid = (lat: number, lng: number) =>
  Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);

function pair(a: string, b: string): { lat: number; lng: number } | null {
  const lat = parseFloat(a); const lng = parseFloat(b);
  return valid(lat, lng) ? { lat, lng } : null;
}

function safeDecode(s: string): string {
  let t = s.replace(/\+/g, ' ');
  for (let i = 0; i < 2; i++) { try { const d = decodeURIComponent(t); if (d === t) break; t = d; } catch { break; } }
  return t;
}

/** إحداثيات مكتوبة مباشرة في نص الرابط (الأدق أولاً: موقع المكان نفسه ثم مركز الخريطة) */
export function coordsFromText(raw: string): { lat: number; lng: number } | null {
  const t = safeDecode(raw);
  const pats: RegExp[] = [
    new RegExp(`!3d(${NUM})!4d(${NUM})`),                                      // موقع المكان الدقيق
    new RegExp(`[?&#](?:q|ll|query|destination|daddr|saddr|center|sll|viewpoint)=(?:loc:)?\\s*(${NUM})\\s*[, ]\\s*(${NUM})(?:[&#]|$)`),
    new RegExp(`/maps/(?:place|search|dir)/(?:[^/]*/)*?(?:loc:)?(${NUM}),\\s*(${NUM})(?:[/?#,]|$)`),
    new RegExp(`@(${NUM}),(${NUM})`),                                          // مركز الخريطة
    new RegExp(`[?&]center=(${NUM})[,%](?:2C)?(${NUM})`),
    new RegExp(`[?&]ll=(${NUM}),(${NUM})`),
  ];
  for (const p of pats) {
    const m = t.match(p);
    if (m) { const r = pair(m[1], m[2]); if (r) return r; }
  }
  return null;
}

/** اسم المكان من الرابط إن وُجد (…/maps/place/اسم/… أو q=اسم) */
export function nameFromUrl(raw: string): string | undefined {
  const t = safeDecode(raw);
  let name: string | undefined;
  const m = t.match(/\/maps\/place\/([^/@?#]+)/);
  if (m) name = m[1];
  if (!name) {
    const q = t.match(/[?&](?:q|query)=([^&#]+)/);
    if (q) name = q[1];
  }
  if (!name) return undefined;
  name = name.replace(/^place_id:\S+$/, '').replace(/^loc:/, '').trim();
  if (!name || new RegExp(`^${NUM}\\s*[, ]\\s*${NUM}$`).test(name)) return undefined;
  return name.slice(0, 120);
}

/** من صفحة جوجل نفسها (بعد فك الرابط): مركز الخريطة والعنوان إن ظهرا */
export function placeFromHtml(html: string): Partial<MapsPlace> & { lat?: number; lng?: number } {
  const out: Partial<MapsPlace> = {};
  const c = coordsFromText(html.replace(/&amp;/g, '&').replace(/\\u003d/g, '=').replace(/\\u0026/g, '&'));
  if (c) Object.assign(out, c);
  if (!out.lat) {
    const j = html.match(new RegExp(`\\[null,null,(${NUM}),(${NUM})\\]`));
    if (j) { const r = pair(j[1], j[2]); if (r) Object.assign(out, r); }
  }
  const og = html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i);
  if (og) { const n = og[1].replace(/&amp;/g, '&').replace(/ - Google Maps$/i, '').trim(); if (n && !/^google maps$/i.test(n)) out.name = n.slice(0, 120); }
  const desc = html.match(/<meta[^>]+(?:itemprop="name"|property="og:description")[^>]+content="([^"]+)"/i);
  if (desc && !out.name) out.name = desc[1].slice(0, 120);
  return out;
}

export type Fetcher = (url: string) => Promise<{ status: number; location?: string | null; body?: string }>;

const MAX_HOPS = 7;

/** يتبع التحويلات يدوياً: كل خطوة تتحقق أنها https ونطاق جوجل (يمنع التحويل لعنوان داخلي أو غريب) */
export async function resolveMapsLink(raw: string, fetcher: Fetcher): Promise<MapsPlace> {
  let url: URL;
  try { url = new URL(String(raw ?? '').trim()); } catch { throw new MapsLinkError('الرابط غير صالح'); }
  let name: string | undefined; let address: string | undefined;
  let best: { lat: number; lng: number } | null = null;

  for (let hop = 0; hop < MAX_HOPS; hop++) {
    if (url.protocol !== 'https:' || url.port || url.username || !isAllowedHost(url.hostname)) {
      throw new MapsLinkError('ضع رابطاً من Google Maps');
    }
    const full = url.toString();
    name = name ?? nameFromUrl(full);
    // صفحة الموافقة تحمل الرابط الأصلي في continue
    const cont = url.searchParams.get('continue');
    if (cont) { try { url = new URL(cont); continue; } catch { /* نكمل */ } }
    const hit = coordsFromText(full);
    if (hit && !/[?&]q=place_id:|[?&]query_place_id=/.test(full)) return { ...hit, name, address };
    if (hit) best = hit;

    let r;
    try { r = await fetcher(full); } catch { break; }
    if (r.status >= 300 && r.status < 400 && r.location) {
      try { url = new URL(r.location, url); continue; } catch { break; }
    }
    if (r.body) {
      const p = placeFromHtml(r.body);
      name = name ?? p.name; address = address ?? p.address;
      if (p.lat !== undefined && p.lng !== undefined) return { lat: p.lat, lng: p.lng, name, address };
    }
    break;
  }
  if (best) return { ...best, name, address };
  throw new MapsLinkError('ما قدرنا نستخرج الموقع من هذا الرابط. افتحه في خرائط جوجل ثم اضغط «مشاركة» وانسخ الرابط من جديد، أو اكتب الإحداثيات');
}

export class MapsLinkError extends Error {}
