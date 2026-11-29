'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { CompanyPage } from '@/components/CompanyPage';
import { MapPicker } from '@/components/map/lazy';
import { api, ApiError } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { CompanyHome, Point, Quote, SavedPlace } from '@/lib/types';

interface Draft { pickup: Point | null; drop: Point | null; notes: string }
const empty = (): Draft => ({ pickup: null, drop: null, notes: '' });

function Content() {
  const router = useRouter();
  const home = useApi<CompanyHome>('/company/home');
  const [trips, setTrips] = useState<Draft[]>([empty()]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState('');
  const submit = useAction();
  const seeded = useRef(false);
  // أول دخول: تفتح الخريطة كاملة لاختيار الاستلام ثم التسليم
  // كل اختيار نقطة يفتح الخريطة بملء الشاشة. chain: بعد الاستلام ننتقل مباشرة للتسليم
  const [stage, setStage] = useState<{ i: number; field: 'pickup' | 'drop'; chain: boolean } | null>(null);
  const places = useApi<SavedPlace[]>('/company/places');
  const known = useApi<{ id: string; name: string; lat: number; lng: number }[]>('/company/known-places');
  const allPlaces = [...(places.data ?? []), ...(known.data ?? []).map((k) => ({ ...k, shared: true }))];

  // تعبئة مسبقة من «المشاوير المعتادة»
  useEffect(() => {
    if (seeded.current) return;
    seeded.current = true;
    try {
      const raw = sessionStorage.getItem('hatli_prefill');
      if (raw) {
        sessionStorage.removeItem('hatli_prefill');
        const list = JSON.parse(raw) as { pickup: Point; drop: Point }[];
        setTrips(list.map((x) => ({ pickup: x.pickup, drop: x.drop, notes: '' })));
      }
      else setStage({ i: 0, field: 'pickup', chain: true });
    } catch { setStage({ i: 0, field: 'pickup', chain: true }); }
  }, []);

  const ready = trips.every((t) => t.pickup && t.drop);
  const body = JSON.stringify({ trips: trips.map((t) => ({ pickup: t.pickup, drop: t.drop, notes: t.notes.trim() || undefined })) });

  useEffect(() => {
    if (!ready) { setQuote(null); setQuoteError(''); return; }
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const q = await api<Quote>('/company/quote', { method: 'POST', body: JSON.parse(body) });
        if (!cancelled) { setQuote(q); setQuoteError(''); }
      } catch (e) {
        if (!cancelled) { setQuote(null); setQuoteError(e instanceof ApiError ? e.message : 'تعذر حساب السعر'); }
      }
    }, 300);
    return () => { cancelled = true; clearTimeout(t); };
  }, [ready, body]);

  const set = (i: number, patch: Partial<Draft>) => setTrips(trips.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  const balance = Number(home.data?.wallet.balance ?? 0);
  const total = Number(quote?.total ?? 0);
  const short = quote && total > balance;

  async function send() {
    const res = await submit.run(() => api<{ id: string }>('/company/orders', { method: 'POST', body: JSON.parse(body) }));
    if (res) router.replace(`/company/orders/${res.id}`);
  }

  return (
    <>
      {trips.map((t, i) => (
        <section key={i} className="card stack reveal">
          <div className="row between">
            <span className="section-title">{trips.length > 1 ? `المشوار ${i + 1}` : 'المشوار'}</span>
            {trips.length > 1 && <button className="link-btn" onClick={() => setTrips(trips.filter((_, j) => j !== i))}>حذف</button>}
          </div>
          <button className="loc" onClick={() => setStage({ i, field: 'pickup', chain: false })}>
            <i className="pin a" />
            <span><small>من (الاستلام)</small><strong>{t.pickup ? t.pickup.text || 'نقطة محددة' : 'اختر نقطة الاستلام'}</strong></span>
          </button>
          <button className="loc" onClick={() => setStage({ i, field: 'drop', chain: false })}>
            <i className="pin b" />
            <span><small>إلى (التسليم)</small><strong>{t.drop ? t.drop.text || 'نقطة محددة' : 'اختر نقطة التسليم'}</strong></span>
          </button>
          <div className="field">
            <label htmlFor={`n${i}`}>وصف الطلب (اختياري)</label>
            <textarea id={`n${i}`} className="input textarea" rows={3} maxLength={300} value={t.notes} onChange={(e) => set(i, { notes: e.target.value })}
              placeholder="ما الذي سيوصّله المندوب؟ مثال: ٢٠٠ كرت شخصي، الدور الثاني، اتصل عند الوصول" />
            <span className="small muted">يصل المندوب مع الطلب. {t.notes.length}/300</span>
          </div>
          {quote?.trips[i] && <div className="small muted">المسافة التقريبية {quote.trips[i].km} كم · حوالي {quote.trips[i].minutes} دقيقة · <b className="num">{formatMoney(quote.trips[i].price)}</b></div>}
        </section>
      ))}

      {trips.length < 10 && (
        <button className="btn ghost" onClick={() => { setTrips([...trips, empty()]); setStage({ i: trips.length, field: 'pickup', chain: true }); }}>+ إضافة مشوار آخر لنفس الطلب</button>
      )}

      {quoteError && <div className="alert">{quoteError}</div>}

      <section className="card stack">
        <div className="kv"><span className="k">إجمالي الأجرة</span><strong className="num">{quote ? formatMoney(quote.total) : '—'}</strong></div>
        <div className="kv"><span className="k">رصيدك</span><span className="num">{formatMoney(balance)}</span></div>
        {short && <div className="alert">رصيدك لا يكفي لهذا الطلب. تواصل مع الإدارة لشحن المحفظة.</div>}
        {submit.error && <div className="alert">{submit.error}</div>}
        <button className="btn primary big" disabled={!quote || !!short || submit.busy} onClick={send}>
          {submit.busy ? 'جارٍ إرسال الطلب...' : 'اطلب الآن'}
        </button>
        <p className="small muted">يُحجز المبلغ من رصيدك عند الطلب، ويرجع كاملاً إن لم يتوفر مندوب.</p>
      </section>

      {stage && (() => {
        const t = trips[stage.i];
        const isPickup = stage.field === 'pickup';
        return (
          <MapPicker
            key={`${stage.i}-${stage.field}`}
            title={isPickup ? 'من أين يستلم المندوب؟' : 'إلى أين نوصّل؟'}
            confirmLabel={isPickup ? 'تأكيد نقطة الاستلام' : 'تأكيد نقطة التسليم'}
            autoLocate={isPickup && !t?.pickup}
            start={isPickup ? t?.pickup ?? home.data?.locationPoint ?? null : t?.drop ?? t?.pickup ?? null}
            anchor={isPickup ? null : t?.pickup ?? null}
            saved={allPlaces}
            describe={{
              placeholder: isPickup ? 'وصف مكان الاستلام (اختياري): اسم المحل، العمارة، الدور...' : 'وصف مكان التسليم (اختياري): اسم المحل، العمارة، الدور...',
              initial: (isPickup ? t?.pickup?.text : t?.drop?.text)?.split(' — ')[1] ?? '',
            }}
            closeOnPick={false}
            onClose={() => setStage(null)}
            onPick={(p, note) => {
              const point = note ? { ...p, text: `${p.text} — ${note}`.slice(0, 200) } : p;
              set(stage.i, { [stage.field]: point } as Partial<Draft>);
              setStage(stage.chain && isPickup ? { ...stage, field: 'drop' } : null);
            }}
          />
        );
      })()}
    </>
  );
}

export default function NewOrderPage() {
  return <CompanyPage back="/company" title="طلب جديد"><Content /></CompanyPage>;
}
