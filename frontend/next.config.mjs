/** @type {import('next').NextConfig} */
const BACKEND = process.env.BACKEND_ORIGIN || 'http://localhost:4000';

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // الواجهة تكلّم الخادم عبر نفس العنوان (/api)، فيكفي رابط واحد للموقع كله
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${BACKEND}/api/:path*` }];
  },
};
export default nextConfig;
