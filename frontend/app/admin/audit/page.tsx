'use client';

import { Skeleton } from '@/components/ui';
import { AdminPage } from '@/components/AdminPage';
import { formatDateTime } from '@/lib/format';
import { useApi } from '@/lib/hooks';

interface Row {
  id: string; action: string; targetType: string | null; targetId: string | null; meta: unknown;
  createdAt: string; actor: { name: string };
}

const LABELS: Record<string, string> = {
  ADMIN_LOGIN: 'دخول الأدمن',
  ADMIN_LOGIN_FAILED: 'محاولة دخول فاشلة للأدمن',
  SECRET_CHANGED: 'تغيير رمز أو كلمة سر',
  DRIVER_CREATED: 'إنشاء مندوب',
  COMPANY_CREATED: 'إنشاء شركة',
  USER_UPDATED: 'تعديل بيانات حساب',
  CODE_RESET: 'إعادة تعيين رمز',
  WALLET_TOPUP: 'شحن رصيد شركة',
  DRIVER_PAYOUT: 'سحب نقدي لمندوب',
  PROFIT_WITHDRAW: 'سحب أرباح',
  SETTING_CHANGED: 'تغيير إعداد',
  MESSAGE_SENT: 'إرسال رسالة',
  TRIP_CANCEL: 'إلغاء مشوار',
  TRIP_PROBLEM: 'بلاغ مشكلة من شركة',
  TRIP_ASSIGN: 'تعيين مندوب يدوياً',
  TRIP_RELEASE: 'سحب مشوار من مندوب',
};

/** يلخص تفاصيل العملية بما يفيد قراءتها */
function detail(r: Row): string {
  const m = r.meta as Record<string, unknown> | null;
  if (r.action === 'WALLET_TOPUP' || r.action === 'DRIVER_PAYOUT') return m?.amount ? `${m.amount} د.ل` : '';
  if (r.action === 'PROFIT_WITHDRAW') return `${m?.partner ?? ''} · ${m?.amount ?? ''} د.ل`;
  if (r.action === 'SETTING_CHANGED') return r.targetId ?? '';
  if (r.action === 'TRIP_CANCEL') return String(m?.reason ?? '');
  if (r.action === 'TRIP_PROBLEM') {
    const R: Record<string, string> = { NOT_RECEIVED: 'لم يصل الطلب', DAMAGED: 'تلف أو نقص', LATE: 'تأخر كثيراً', DRIVER_BEHAVIOR: 'سلوك المندوب', OTHER: 'أخرى' };
    return `${m?.company ?? ''} · ${R[String(m?.reason)] ?? ''}${m?.note ? ' · ' + m.note : ''}`;
  }
  if (r.action === 'MESSAGE_SENT') return m?.count ? `${m.count} مستلم` : '';
  return '';
}

export default function AuditPage() {
  const { data, error, loading } = useApi<Row[]>('/admin/audit?take=150');
  return (
    <AdminPage back="/admin/settings" title="سجل العمليات">
      <p className="small muted">كل عملية مهمة تُسجَّل هنا مع من نفّذها ومتى. لا يمكن تعديل السجل أو حذفه.</p>
      {error && <div className="alert">{error}</div>}
      {loading && <Skeleton />}
      {data && data.length === 0 && <div className="empty">لا توجد عمليات</div>}
      <ul className="ledger card">
        {data?.map((r) => (
          <li key={r.id}>
            <div>
              <div>{LABELS[r.action] ?? r.action}</div>
              <div className="small muted">{r.actor.name} · {formatDateTime(r.createdAt)}</div>
            </div>
            <span className="small muted">{detail(r)}</span>
          </li>
        ))}
      </ul>
    </AdminPage>
  );
}
