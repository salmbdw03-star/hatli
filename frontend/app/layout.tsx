import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Sans_Arabic } from 'next/font/google';
import { PwaRegister } from '@/components/PwaRegister';
import { AuthProvider } from '@/lib/auth';
import { MAPBOX_TOKEN, MAPTILER_KEY } from '@/lib/map';
import './globals.css';

const font = IBM_Plex_Sans_Arabic({
  subsets: ['arabic', 'latin'],
  weight: ['400', '600', '700'], // 500 نادر الاستعمال: حذفه يوفّر ملفات خط (يُستبدل بـ 400)
  display: 'swap',
  variable: '--font',
});

// كل الصفحات تُبنى عند الطلب ولا تُخزَّن نسخة HTML ثابتة، فلا يعلق أي وسيط (Nginx/CDN) على نسخة قديمة بعد النشر
export const dynamic = 'force-dynamic';

/** صور شاشة الإقلاع في آيفون/آيباد (بدونها يعرض iOS شاشة سوداء حتى تجهز الصفحة) */
const STARTUP = [[1290, 2796, 430, 932, 3], [1179, 2556, 393, 852, 3], [1284, 2778, 428, 926, 3], [1170, 2532, 390, 844, 3], [1125, 2436, 375, 812, 3], [1242, 2688, 414, 896, 3], [828, 1792, 414, 896, 2], [750, 1334, 375, 667, 2], [1242, 2208, 414, 736, 3], [640, 1136, 320, 568, 2], [1668, 2388, 834, 1194, 2], [1640, 2360, 820, 1180, 2], [2048, 2732, 1024, 1366, 2]]
  .map(([w, h, cw, ch, d]) => ({
    url: `/splash/${w}x${h}.png`,
    media: `(device-width: ${cw}px) and (device-height: ${ch}px) and (-webkit-device-pixel-ratio: ${d}) and (orientation: portrait)`,
  }));

/** أنماط حرجة داخل الصفحة نفسها (بلا انتظار ملف CSS): الخلفية والشعار يظهران في أول رسمة */
const BOOT_CSS = `html,body{background:#1a1027;margin:0}#boot{position:fixed;inset:0;z-index:2147483000;background:#1a1027;display:flex;align-items:center;justify-content:center;gap:10px;color:#f3ecf9;font:700 40px/1.1 system-ui,-apple-system,sans-serif}#boot i{width:14px;height:14px;border-radius:4px;background:#f2b866;transform:rotate(45deg);display:block}html.ready #boot{display:none}`;

export const metadata: Metadata = {
  title: { default: 'هاتلي', template: '%s — هاتلي' },
  description: 'توصيل سريع ومنظم للمتاجر والشركات',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'هاتلي', statusBarStyle: 'black-translucent', startupImage: STARTUP },
  icons: { apple: '/apple-touch-icon.png' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#1a1027',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={font.variable} suppressHydrationWarning>
      <head>
        <style dangerouslySetInnerHTML={{ __html: BOOT_CSS }} />
        {/* نفتح الاتصال بخادم صور الخريطة مبكراً (يوفّر وقت الاتصال الآمن عند فتح الخريطة) */}
        {MAPTILER_KEY ? <link rel="preconnect" href="https://api.maptiler.com" crossOrigin="" />
          : MAPBOX_TOKEN ? <link rel="preconnect" href="https://api.mapbox.com" crossOrigin="" />
          : <link rel="preconnect" href="https://tile.openstreetmap.org" crossOrigin="" />}
      </head>
      <body>
        <div id="boot" aria-hidden="true"><i />هاتلي</div>
        <PwaRegister />
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
