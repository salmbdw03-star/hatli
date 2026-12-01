import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Sans_Arabic } from 'next/font/google';
import { PwaRegister } from '@/components/PwaRegister';
import { AuthProvider } from '@/lib/auth';
import 'maplibre-gl/dist/maplibre-gl.css';
import './globals.css';

const font = IBM_Plex_Sans_Arabic({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font',
});

// كل الصفحات تُبنى عند الطلب ولا تُخزَّن نسخة HTML ثابتة، فلا يعلق أي وسيط (Nginx/CDN) على نسخة قديمة بعد النشر
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: { default: 'هاتلي', template: '%s — هاتلي' },
  description: 'توصيل سريع ومنظم للمطابع وشركات الدعاية',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'هاتلي', statusBarStyle: 'black-translucent' },
  icons: { apple: '/apple-touch-icon.png' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#1a1027',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={font.variable}>
      <body>
        <PwaRegister />
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
