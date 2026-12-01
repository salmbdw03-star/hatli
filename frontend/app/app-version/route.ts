import { BUILD_ID } from '@/lib/build-id.generated';

// بصمة النسخة المنشورة حالياً. لا تُخزَّن أبداً، حتى يرى كل جهاز الحقيقة
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json({ id: BUILD_ID }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
}
