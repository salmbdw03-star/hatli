/** @type {import('next').NextConfig} */
const BACKEND = process.env.BACKEND_ORIGIN || 'http://localhost:4000';

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // الواجهة تكلّم الخادم عبر نفس العنوان (/api)، فيكفي رابط واحد للموقع كله
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${BACKEND}/api/:path*` }];
  },
  // ملفات التحديث لا تُخزَّن أبداً (المتصفح والوسطاء)، حتى تصل النسخة الجديدة فور نشرها.
  // ملفات _next/static لها بصمة في اسمها، فتبقى مخزّنة طويلاً بشكل آمن (الافتراضي).
  async headers() {
    const noStore = [{ key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate, max-age=0' }];
    return [
      { source: '/sw.js', headers: [...noStore, { key: 'Service-Worker-Allowed', value: '/' }] },
      { source: '/manifest.webmanifest', headers: noStore },
      { source: '/offline.html', headers: noStore },
      { source: '/app-version', headers: noStore },
    ];
  },
};
export default nextConfig;
