/** إعدادات الخريطة وخدمات البحث. المفتاح يوضع في .env.local باسم NEXT_PUBLIC_MAPTILER_KEY */
export const MAPTILER_KEY = process.env.NEXT_PUBLIC_MAPTILER_KEY ?? '';
/** مفتاح Mapbox العام (يبدأ بـ pk.). إن وُجد يُستعمل قبل MapTiler. يوضع في .env.local باسم NEXT_PUBLIC_MAPBOX_TOKEN */
export const MAPBOX_TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? '';

/** [خط الطول، خط العرض]: وسط بنغازي */
export const DEFAULT_CENTER: [number, number] = [20.0667, 32.1167];

export type BaseKind = 'streets' | 'satellite';

const OSM_STYLE = {
  version: 8 as const,
  sources: {
    osm: { type: 'raster' as const, tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: '© OpenStreetMap' },
  },
  layers: [{ id: 'osm', type: 'raster' as const, source: 'osm' }],
};

function mapboxStyle(kind: BaseKind) {
  const name = kind === 'streets' ? 'streets-v12' : 'satellite-streets-v12';
  return {
    version: 8 as const,
    sources: {
      mb: {
        type: 'raster' as const,
        tiles: [`https://api.mapbox.com/styles/v1/mapbox/${name}/tiles/512/{z}/{x}/{y}@2x?access_token=${MAPBOX_TOKEN}`],
        tileSize: 512, maxzoom: 22, attribution: '© Mapbox © OpenStreetMap',
      },
    },
    layers: [{ id: 'mb', type: 'raster' as const, source: 'mb' }],
  };
}

/** صور الخريطة: MapTiler أولاً (أسماء عربية)، ثم Mapbox، ثم OpenStreetMap. useKey=false يتجاوز MapTiler إن رُفض مفتاحه */
export function styleFor(kind: BaseKind, useKey = true) {
  if (MAPTILER_KEY && useKey) {
    const name = kind === 'streets' ? 'streets-v2' : 'hybrid';
    return `https://api.maptiler.com/maps/${name}/style.json?key=${MAPTILER_KEY}`;
  }
  if (MAPBOX_TOKEN) return mapboxStyle(kind);
  return OSM_STYLE;
}
export { OSM_STYLE };

export interface FoundPlace { label: string; short: string; lat: number; lng: number; source: 'saved' | 'mapbox' | 'maptiler' | 'osm' }

const norm = (s: string) => s.toLowerCase().replace(/[ً-ٟـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').trim();
const tokens = (s: string) => norm(s).split(/[\s,،\-_/]+/).filter(Boolean).map((t) => (t.length > 3 && t.startsWith('ال') ? t.slice(2) : t));
/** مطابقة مرنة: كل كلمات البحث موجودة في الاسم (بأي ترتيب، وبدون «ال» التعريف) */
export const matches = (name: string, q: string) => {
  const hay = tokens(name).join(' ');
  const parts = tokens(q);
  return parts.length > 0 && parts.every((t) => hay.includes(t));
};
const shortName = (label: string) => label.split(/[,،]/)[0].trim() || label;

type MbFeature = { text?: string; place_name?: string; center?: [number, number] };

async function searchMapbox(q: string, near: { lat: number; lng: number }): Promise<FoundPlace[]> {
  if (!MAPBOX_TOKEN) return [];
  // الإصدار 5 يشمل المعالم والمؤسسات (جامعات، مستشفيات، مولات)، والإصدار 6 للعناوين والشوارع
  const v5 = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(q)}.json?access_token=${MAPBOX_TOKEN}` +
    `&country=ly&language=ar&limit=10&autocomplete=true&fuzzyMatch=true&types=poi,address,neighborhood,locality,place&proximity=${near.lng},${near.lat}`;
  const v6 = `https://api.mapbox.com/search/geocode/v6/forward?q=${encodeURIComponent(q)}&access_token=${MAPBOX_TOKEN}` +
    `&country=ly&language=ar&limit=6&autocomplete=true&proximity=${near.lng},${near.lat}`;
  const [r5, r6] = await Promise.allSettled([fetch(v5).then((r) => r.json()), fetch(v6).then((r) => r.json())]);
  const out: FoundPlace[] = [];
  if (r5.status === 'fulfilled') {
    (r5.value.features as MbFeature[] | undefined ?? []).forEach((f) => {
      if (!f.center || !f.place_name) return;
      out.push({ label: f.place_name, short: f.text || shortName(f.place_name), lat: f.center[1], lng: f.center[0], source: 'mapbox' });
    });
  }
  if (r6.status === 'fulfilled') {
    (r6.value.features as { properties: { name?: string; full_address?: string; place_formatted?: string }; geometry: { coordinates: [number, number] } }[] | undefined ?? []).forEach((f) => {
      const label = f.properties.full_address || [f.properties.name, f.properties.place_formatted].filter(Boolean).join('، ');
      out.push({ label, short: f.properties.name || shortName(label), lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], source: 'mapbox' });
    });
  }
  return out;
}

async function searchMapTiler(q: string, near: { lat: number; lng: number }): Promise<FoundPlace[]> {
  if (!MAPTILER_KEY) return [];
  const u = `https://api.maptiler.com/geocoding/${encodeURIComponent(q)}.json?key=${MAPTILER_KEY}` +
    `&country=ly&language=ar&limit=6&autocomplete=true&fuzzyMatch=true&proximity=${near.lng},${near.lat}`;
  const j = await (await fetch(u)).json();
  return (j.features ?? []).map((f: { place_name: string; center: [number, number] }) => ({
    label: f.place_name, short: shortName(f.place_name), lat: f.center[1], lng: f.center[0], source: 'maptiler' as const,
  }));
}

async function searchOSM(q: string): Promise<FoundPlace[]> {
  const u = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=ly&accept-language=ar&viewbox=19.7,32.45,20.5,31.8&q=${encodeURIComponent(q)}`;
  const j = (await (await fetch(u)).json()) as { display_name: string; lat: string; lon: string }[];
  return j.map((f) => ({ label: f.display_name, short: shortName(f.display_name), lat: parseFloat(f.lat), lng: parseFloat(f.lon), source: 'osm' as const }));
}

/** بحث مدمج: أماكنك المحفوظة ثم MapTiler ثم OpenStreetMap، بدون تكرار */
export async function searchPlaces(q: string, near: { lat: number; lng: number }, saved: { name: string; lat: number; lng: number; shared?: boolean }[]): Promise<FoundPlace[]> {
  const items: FoundPlace[] = saved
    .filter((p) => matches(p.name, q))
    .map((p) => ({ label: p.shared ? `${p.name} (مكان معروف)` : `${p.name} (محفوظ عندك)`, short: p.name, lat: p.lat, lng: p.lng, source: 'saved' as const }));
  const res = await Promise.allSettled([searchMapbox(q, near), searchMapTiler(q, near), searchOSM(q)]);
  res.forEach((r) => { if (r.status === 'fulfilled') items.push(...r.value); });
  const uniq: FoundPlace[] = [];
  for (const it of items) {
    if (!uniq.some((u) => Math.abs(u.lat - it.lat) < 0.0003 && Math.abs(u.lng - it.lng) < 0.0003)) uniq.push(it);
  }
  return uniq.slice(0, 10);
}

/** اسم تقريبي للمكان من الإحداثيات */
export async function reverseGeocode(lat: number, lng: number): Promise<string> {
  try {
    if (MAPBOX_TOKEN) {
      // نفضّل أقرب شارع + الحي/المنطقة، بدل «بنغازي ليبيا» العامة
      const q = (types: string) => fetch(`https://api.mapbox.com/search/geocode/v6/reverse?longitude=${lng}&latitude=${lat}&language=ar&limit=1&types=${types}&access_token=${MAPBOX_TOKEN}`)
        .then((r) => r.json()).then((j) => (j.features?.[0]?.properties?.name as string | undefined) ?? '').catch(() => '');
      const [street, hood, loc] = await Promise.all([q('street'), q('neighborhood'), q('locality')]);
      const parts = [street, hood || loc].filter((x, i, a) => x && a.indexOf(x) === i);
      if (parts.length) return parts.join('، ');
      const j = await (await fetch(`https://api.mapbox.com/search/geocode/v6/reverse?longitude=${lng}&latitude=${lat}&language=ar&limit=1&access_token=${MAPBOX_TOKEN}`)).json();
      const f = j.features?.[0]?.properties;
      const name = f?.full_address || [f?.name, f?.place_formatted].filter(Boolean).join('، ');
      if (name) return String(name);
    }
    if (MAPTILER_KEY) {
      const j = await (await fetch(`https://api.maptiler.com/geocoding/${lng},${lat}.json?key=${MAPTILER_KEY}&language=ar&limit=1`)).json();
      const f = j.features?.[0];
      if (f?.place_name) return String(f.place_name);
    }
    const j = await (await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=ar&lat=${lat}&lon=${lng}`)).json();
    if (j?.display_name) return String(j.display_name);
  } catch { /* نكمل بدون اسم */ }
  return '';
}

/** يقرأ إحداثيات مكتوبة مثل 32.1167, 20.0667 */
export function parseLatLng(s: string): { lat: number; lng: number } | null {
  const m = s.match(/(-?\d{1,3}\.\d+)\s*[,،\s]\s*(-?\d{1,3}\.\d+)/);
  if (!m) return null;
  const lat = parseFloat(m[1]);
  const lng = parseFloat(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

/** يستخرج رابط جوجل ماب من نص (مثلاً رسالة مشاركة فيها اسم المكان ثم الرابط) */
export function extractMapsLink(s: string): string | null {
  const m = s.match(/https?:\/\/[^\s<>"']+/gi);
  if (!m) return null;
  return m.find((u) => isMapsLink(u)) ?? null;
}
/** هل النص رابط خرائط جوجل (طويل أو مختصر أو مشاركة جوال)؟ */
export const isMapsLink = (s: string) =>
  /^https?:\/\/(?:[a-z0-9-]+\.)*(?:google\.[a-z.]+\/maps|google\.[a-z.]+\/?\?|maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/|g\.page\/|share\.google\/)/i.test(s.trim());
/** إحداثيات من رابط جوجل الكامل مباشرة (المختصر وPlace ID يحتاجان الخادم) */
export function parseMapsUrl(s: string): { lat: number; lng: number } | null {
  let t = s.replace(/\+/g, ' ');
  try { t = decodeURIComponent(t); } catch { /* كما هو */ }
  const N = '-?\\d{1,3}(?:\\.\\d+)?';
  const pats = [
    new RegExp(`!3d(${N})!4d(${N})`),
    new RegExp(`[?&](?:q|ll|query|destination|daddr|center)=(?:loc:)?\\s*(${N})\\s*[, ]\\s*(${N})(?:[&#]|$)`),
    new RegExp(`/maps/(?:place|search|dir)/(?:[^/]*/)*?(${N}),\\s*(${N})(?:[/?#,]|$)`),
    new RegExp(`@(${N}),(${N})`),
  ];
  for (const p of pats) {
    const m = t.match(p);
    if (!m) continue;
    const lat = parseFloat(m[1]); const lng = parseFloat(m[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0)) return { lat, lng };
  }
  return null;
}

/** مفتاح Google Maps. إن وُجد تُستعمل خرائط جوجل بدل MapTiler. يوضع في .env.local باسم NEXT_PUBLIC_GOOGLE_MAPS_KEY */
export const GOOGLE_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY ?? '';
