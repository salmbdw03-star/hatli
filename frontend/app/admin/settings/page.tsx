'use client';

import { useCallback, useEffect, useState } from 'react';
import { AdminPage } from '@/components/AdminPage';
import { AdminAccount } from '@/components/AdminAccount';
import { Field, Toggle, Skeleton } from '@/components/ui';
import { api, ApiError } from '@/lib/api';

interface Tier { upToKm: string; price: string }
interface Settings {
  MIN_TOPUP: number;
  COMMISSION: number;
  COMMISSION_ENABLED: boolean;
  MONTHLY_FEE: { enabled: boolean; amount: number; day: number };
  DISPATCH: { acceptSeconds: number; radiusKm: number; totalSeconds: number; adminWindowSeconds: number };
  CONFIRM_RADIUS_M: number;
  SUPPORT_PHONE: string;
  PRICING: { tiers: { upToKm: number; price: number }[]; perExtraKm: number };
}

function num(v: string, label: string): number {
  const n = Number(v.replace(',', '.'));
  if (v.trim() === '' || !Number.isFinite(n) || n < 0) throw new Error(`قيمة غير صالحة: ${label}`);
  return n;
}

/** بطاقة إعداد واحدة بزر حفظ خاص بها */
function Block({ title, hint, onSave, children }: {
  title: string; hint?: string; onSave: () => Promise<void>; children: React.ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      await onSave();
      setMsg({ ok: true, text: 'تم الحفظ' });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError || e instanceof Error ? e.message : 'تعذر الحفظ' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card stack">
      <span className="section-title">{title}</span>
      {hint && <p className="small muted">{hint}</p>}
      {children}
      {msg && <div className={msg.ok ? 'notice' : 'alert'} role="status">{msg.text}</div>}
      <button className="btn primary" disabled={busy} onClick={save}>{busy ? 'جارٍ الحفظ...' : 'حفظ'}</button>
    </section>
  );
}

export default function SettingsPage() {
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');

  const [minTopup, setMinTopup] = useState('');
  const [commission, setCommission] = useState('');
  const [commOn, setCommOn] = useState(true);
  const [feeOn, setFeeOn] = useState(false);
  const [feeAmount, setFeeAmount] = useState('');
  const [feeDay, setFeeDay] = useState('');
  const [accept, setAccept] = useState('');
  const [radius, setRadius] = useState('');
  const [total, setTotal] = useState('');
  const [adminWin, setAdminWin] = useState('');
  const [confirmR, setConfirmR] = useState('');
  const [support, setSupport] = useState('');
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [perExtra, setPerExtra] = useState('');

  const apply = useCallback((s: Settings) => {
    setMinTopup(String(s.MIN_TOPUP));
    setCommission(String(s.COMMISSION));
    setCommOn(s.COMMISSION_ENABLED !== false);
    setFeeOn(s.MONTHLY_FEE.enabled);
    setFeeAmount(String(s.MONTHLY_FEE.amount));
    setFeeDay(String(s.MONTHLY_FEE.day));
    setAccept(String(s.DISPATCH.acceptSeconds));
    setRadius(String(s.DISPATCH.radiusKm));
    setTotal(String(s.DISPATCH.totalSeconds));
    setAdminWin(String(s.DISPATCH.adminWindowSeconds));
    setConfirmR(String(s.CONFIRM_RADIUS_M));
    setSupport(s.SUPPORT_PHONE);
    setTiers(s.PRICING.tiers.map((t) => ({ upToKm: String(t.upToKm), price: String(t.price) })));
    setPerExtra(String(s.PRICING.perExtraKm));
  }, []);

  useEffect(() => {
    api<Settings>('/admin/settings')
      .then((s) => { apply(s); setLoaded(true); })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'تعذر التحميل'));
  }, [apply]);

  const put = async (key: string, value: unknown) => {
    const all = await api<Settings>(`/admin/settings/${key}`, { method: 'PUT', body: { value } });
    apply(all);
  };

  return (
    <AdminPage title="الإعدادات">
      {error && <div className="alert">{error}</div>}
      {!loaded && !error && <Skeleton />}

      <AdminAccount />

      {loaded && (
        <>
          <Block title="المحفظة والعمولة" onSave={async () => {
            const m = num(minTopup, 'أقل مبلغ للشحن');
            const c = num(commission, 'العمولة');
            await put('MIN_TOPUP', m);
            await put('COMMISSION', c);
            await put('COMMISSION_ENABLED', commOn);
          }}>
            <Field label="أقل مبلغ للشحن (دينار)" value={minTopup} onChange={setMinTopup} ltr inputMode="decimal" />
            <Toggle checked={commOn} onChange={setCommOn} label="تفعيل عمولة هاتلي على المشاوير" />
            <span className="small muted">إيقاف العمولة يسري على الطلبات الجديدة فقط، وما تم قبل كده يبقى كما هو.</span>
            <Field label="عمولة النظام لكل مشوار (دينار)" value={commission} onChange={setCommission} ltr inputMode="decimal"
              hint="تُخصم من حصة المندوب، ولا تُضاف على الشركة." />
          </Block>

          <Block title="الاشتراك الشهري للشركات" hint="مطفأ افتراضياً. عند التفعيل يُخصم من رصيد الشركة، وإن لم يكف يُسجَّل دَيناً يُخصم عند الشحن." onSave={async () => {
            const amount = num(feeAmount, 'قيمة الاشتراك');
            const day = num(feeDay, 'يوم الخصم');
            if (!Number.isInteger(day) || day < 1 || day > 28) throw new Error('يوم الخصم يجب أن يكون بين 1 و 28');
            await put('MONTHLY_FEE', { enabled: feeOn, amount, day });
          }}>
            <Toggle checked={feeOn} onChange={setFeeOn} label="تفعيل الاشتراك الشهري" />
            <Field label="القيمة (دينار)" value={feeAmount} onChange={setFeeAmount} ltr inputMode="decimal" />
            <Field label="يوم الخصم من الشهر (1 إلى 28)" value={feeDay} onChange={setFeeDay} ltr inputMode="numeric" />
          </Block>

          <Block title="البحث عن مندوب" onSave={async () => {
            await put('DISPATCH', {
              acceptSeconds: num(accept, 'مهلة القبول'),
              radiusKm: num(radius, 'نطاق البحث'),
              totalSeconds: num(total, 'مدة البحث'),
              adminWindowSeconds: num(adminWin, 'مهلة التعيين اليدوي'),
            });
          }}>
            <Field label="مهلة قبول المندوب (ثانية)" value={accept} onChange={setAccept} ltr inputMode="numeric" />
            <Field label="نطاق البحث (كم)" value={radius} onChange={setRadius} ltr inputMode="decimal"
              hint="0 = مفتوح بلا حد: يصل الطلب لأقرب مندوب متاح مهما كان بعيداً. أو اكتب رقماً (مثل 10) لحصره بهذا النطاق." />
            <Field label="مدة البحث الكلية (ثانية)" value={total} onChange={setTotal} ltr inputMode="numeric"
              hint="بعدها يصلك تنبيه لتعيين مندوب يدوياً." />
            <Field label="مهلة التعيين اليدوي (ثانية)" value={adminWin} onChange={setAdminWin} ltr inputMode="numeric"
              hint="إن لم يُعيَّن أحد يظهر للشركة «لا يوجد مندوب جاهز» ويُرجَع المبلغ." />
          </Block>

          <Block title="المسافة قبل طلب الصورة" onSave={async () => { await put('CONFIRM_RADIUS_M', num(confirmR, 'منطقة التأكيد')); }}>
            <Field label="المسافة بدون صورة (متر)" value={confirmR} onChange={setConfirmR} ltr inputMode="numeric"
              hint="المندوب يؤكد الاستلام والتسليم دائماً. لو كان أبعد من هذه المسافة عن النقطة، يطلب منه التطبيق صورة للطلبية (تُحفظ مع الموقع)." />
          </Block>

          <Block title="رقم الدعم" onSave={async () => { await put('SUPPORT_PHONE', support.trim()); }}>
            <Field label="رقم الهاتف" value={support} onChange={setSupport} ltr inputMode="tel"
              hint="يظهر للمندوبين والشركات داخل التطبيق." />
          </Block>

          <Block title="التسعير حسب المسافة" hint="كل شريحة تعني: المشوار حتى هذه المسافة بهذا السعر. بعد آخر شريحة يُضاف سعر الكيلو الإضافي." onSave={async () => {
            const list = tiers.map((t, i) => ({ upToKm: num(t.upToKm, `الشريحة ${i + 1}: المسافة`), price: num(t.price, `الشريحة ${i + 1}: السعر`) }));
            for (let i = 1; i < list.length; i++) {
              if (list[i].upToKm <= list[i - 1].upToKm) throw new Error('رتّب الشرائح من الأقرب إلى الأبعد');
            }
            await put('PRICING', { tiers: list, perExtraKm: num(perExtra, 'سعر الكيلو الإضافي') });
          }}>
            {tiers.map((t, i) => (
              <div className="row tier-row" key={i}>
                <div style={{ flex: 1 }}>
                  <Field label={`حتى (كم) — ${i + 1}`} value={t.upToKm} ltr inputMode="decimal"
                    onChange={(v) => setTiers(tiers.map((x, j) => (j === i ? { ...x, upToKm: v } : x)))} />
                </div>
                <div style={{ flex: 1 }}>
                  <Field label={`السعر (دينار) — ${i + 1}`} value={t.price} ltr inputMode="decimal"
                    onChange={(v) => setTiers(tiers.map((x, j) => (j === i ? { ...x, price: v } : x)))} />
                </div>
                <button type="button" className="btn ghost tier-del" aria-label="حذف الشريحة" onClick={() => setTiers(tiers.filter((_, j) => j !== i))}>✕</button>
              </div>
            ))}
            <button type="button" className="btn ghost" onClick={() => setTiers([...tiers, { upToKm: '', price: '' }])}>+ إضافة شريحة</button>
            <button type="button" className="btn ghost" onClick={() => {
              setTiers([[3, 12], [5, 15], [8, 20], [12, 25], [17, 30], [20, 35]].map(([k, p]) => ({ upToKm: String(k), price: String(p) })));
              setPerExtra('2');
            }}>تعبئة الأسعار المعتمدة (ثم اضغط حفظ)</button>
            <Field label="سعر كل كيلو بعد آخر شريحة (دينار)" value={perExtra} onChange={setPerExtra} ltr inputMode="decimal" />
          </Block>
        </>
      )}
    </AdminPage>
  );
}
