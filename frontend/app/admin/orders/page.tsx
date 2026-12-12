'use client';

import { useState } from 'react';
import { AdminPage } from '@/components/AdminPage';
import { AlertsPanel } from '@/components/AlertsPanel';
import { Legs, Price, StatusPill } from '@/components/trip';
import { Sheet, Skeleton } from '@/components/ui';
import { api, assetUrl } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { ORDER_LABEL } from '@/lib/status';
import { AdminOrderRow } from '@/lib/types';

type Trip = AdminOrderRow['trips'][number];
const REASONS = ['تعطلت سيارة المندوب', 'المندوب لا يرد', 'ظرف طارئ للمندوب', 'طلب الشركة', 'سبب آخر'];

export default function AdminOrdersPage() {
  const { data, error, loading, reload } = useApi<AdminOrderRow[]>('/admin/orders', 8000);
  const [sel, setSel] = useState<{ trip: Trip; mode: 'release' | 'cancel' | 'sponsor' } | null>(null);
  const [reason, setReason] = useState(REASONS[0]);
  const act = useAction();

  const run = async () => {
    if (!sel) return;
    const ok = await act.run(() => api(`/admin/trips/${sel.trip.id}/${sel.mode}`, { method: 'POST', body: sel.mode === 'sponsor' ? {} : { reason } }));
    if (ok) { setSel(null); reload(); }
  };

  return (
    <AdminPage title="الطلبات">
      <AlertsPanel />
      {error && <div className="alert">{error}</div>}
      {loading && <Skeleton />}
      {data && data.length === 0 && <div className="empty">لا توجد طلبات بعد</div>}
      <div className="list">
        {data?.map((o) => (
          <div key={o.id} className="item stack">
            <div className="row between"><strong>{o.company}</strong><Price value={o.total} /></div>
            <span className="small muted">{ORDER_LABEL[o.status]} · {formatDateTime(o.createdAt)}</span>
            {o.trips.map((t) => (
              <div key={t.id} className="stack">
                <div className="row between small">
                  <span className="muted"><Legs from={t.pickupText} to={t.dropText} />{t.driver ? <span>👤 {t.driver}</span> : null}</span>
                  <StatusPill status={t.status} />
                </div>
                {t.dropProofUrl && (
                  <a className="small" href={assetUrl(t.dropProofUrl) ?? '#'} target="_blank" rel="noopener noreferrer">📷 سُلّم بعيداً عن النقطة ({t.dropDistM} م) · صورة التسليم</a>
                )}
                {(t.payer === 'RECIPIENT' || t.sponsored) && (
                  <div className="small">{t.sponsored ? '🎁 على حساب هاتلي' : <>🤝 على حساب المستلم <span dir="ltr" className="num">{t.recipientPhone}</span></>}</div>
                )}
                {!t.sponsored && t.status !== 'DELIVERED' && t.status !== 'CANCELLED' && (
                  <button className="btn ghost" onClick={() => { setSel({ trip: t, mode: 'sponsor' }); }}>🎁 توصيل على حساب هاتلي</button>
                )}
                {(t.status === 'HEADING_TO_PICKUP' || t.status === 'PENDING') && (
                  <div className="row">
                    {t.status === 'HEADING_TO_PICKUP' && (
                      <button className="btn ghost" style={{ flex: 1 }} onClick={() => { setReason(REASONS[0]); setSel({ trip: t, mode: 'release' }); }}>سحب من المندوب</button>
                    )}
                    <button className="btn ghost" style={{ flex: 1 }} onClick={() => { setReason(REASONS[3]); setSel({ trip: t, mode: 'cancel' }); }}>إلغاء المشوار</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>

      <Sheet open={!!sel} onClose={() => setSel(null)} title={sel?.mode === 'release' ? 'سحب المشوار من المندوب' : sel?.mode === 'sponsor' ? 'توصيل على حساب هاتلي' : 'إلغاء المشوار'}>
        {sel?.mode !== 'sponsor' && <p className="small muted">
          {sel?.mode === 'release'
            ? 'يرجع المشوار للبحث عن مندوب آخر، ولا يُعرض على هذا المندوب مرة ثانية. تصل الشركة رسالة بذلك.'
            : 'يُلغى المشوار ويرجع المبلغ المحجوز لمحفظة الشركة.'}
        </p>}
        {sel?.mode === 'sponsor' && <div className="alert info">الزبون ما يدفعش قيمة هذا التوصيل (لو كان محجوزاً يرجع لمحفظته)، والمندوب ياخذ الأجرة كاملة بدون عمولة، وتتسجل التكلفة في تقرير «على حساب هاتلي». ما يقدرش يتراجع عنه.</div>}
        {sel?.mode !== 'sponsor' && <label className="stack">
          <span className="label">السبب</span>
          <select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
            {REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>}
        {act.error && <div className="alert">{act.error}</div>}
        <button className="btn primary big" disabled={act.busy} onClick={run}>
          {act.busy ? 'جارٍ التنفيذ...' : sel?.mode === 'release' ? 'سحب وإعادة البحث' : sel?.mode === 'sponsor' ? 'تأكيد: على حساب هاتلي' : 'إلغاء المشوار'}
        </button>
        <button className="btn ghost" onClick={() => setSel(null)}>رجوع</button>
      </Sheet>
    </AdminPage>
  );
}
