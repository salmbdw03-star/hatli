'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { CompanyPage } from '@/components/CompanyPage';
import { MapPicker } from '@/components/map/lazy';
import { OrderLive } from '@/components/OrderLive';
import { api, ApiError } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { haversineKm } from '@/lib/route';
import { useAction, useApi } from '@/lib/hooks';
import { CompanyHome, Point, Quote, SavedPlace } from '@/lib/types';

interface Draft { pickup: Point | null; drop: Point | null; notes: string; rName: string; rPhone: string; goods: string }
const empty = (): Draft => ({ pickup: null, drop: null, notes: '', rName: '', rPhone: '', goods: '' });
type Payer = 'SENDER' | 'RECIPIENT';
const validPhone = (v: string) => /^[0-9+\s-]{8,20}$/.test(v.trim());

function Content() {
  const router = useRouter();
  const home = useApi<CompanyHome>('/company/home');
  const [trips, setTrips] = useState<Draft[]>([empty()]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState('');
  const [payer, setPayer] = useState<Payer | null>(null); // لا اختيار مسبق: لازم الزبون يقرر
  const submit = useAction();
  const [placed, setPlaced] = useState<string | null>(null); // طلب مشوار واحد: نبقى على نفس الشاشة ونعرض التتبع فوراً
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
        setTrips(list.map((x) => ({ ...empty(), pickup: x.pickup, drop: x.drop })));
      }
      else setStage({ i: 0, field: 'pickup', chain: true });
    } catch { setStage({ i: 0, field: 'pickup', chain: true }); }
  }, []);

  const ready = trips.every((t) => t.pickup && t.drop);
  const quoteBody = JSON.stringify({ trips: trips.map((t) => ({ pickup: t.pickup, drop: t.drop, notes: t.notes.trim() || undefined })) });
  const body = JSON.stringify({ payer, trips: trips.map((t) => ({ pickup: t.pickup, drop: t.drop, notes: t.notes.trim() || undefined, recipientName: payer === 'RECIPIENT' ? t.rName.trim() || undefined : undefined, recipientPhone: payer === 'RECIPIENT' ? t.rPhone.trim() : undefined, goodsValue: payer === 'RECIPIENT' && Number(t.goods) > 0 ? t.goods.trim() : undefined })) });

  useEffect(() => {
    if (!ready) { setQuote(null); setQuoteError(''); return; }
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const q = await api<Quote>('/company/quote', { method: 'POST', body: JSON.parse(quoteBody) });
        if (!cancelled) { setQuote(q); setQuoteError(''); }
      } catch (e) {
        if (!cancelled) { setQuote(null); setQuoteError(e instanceof ApiError ? e.message : 'تعذر حساب السعر'); }
      }
    }, 300);
    return () => { cancelled = true; clearTimeout(t); };
  }, [ready, quoteBody]);

  const set = (i: number, patch: Partial<Draft>) => setTrips(trips.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  const balance = Number(home.data?.wallet.balance ?? 0);
  const total = Number(quote?.total ?? 0);
  const short = quote && payer === 'SENDER' && total > balance;
  const goodsOk = payer !== 'RECIPIENT' || trips.every((t) => !t.goods.trim() || /^\d{1,7}(\.\d{1,3})?$/.test(t.goods.trim()));
  const phonesOk = payer !== 'RECIPIENT' || trips.every((t) => validPhone(t.rPhone));
  const canSend = !!quote && !!payer && phonesOk && goodsOk && !short && !submit.busy;

  async function send() {
    const res = await submit.run(() => api<{ id: string }>('/company/orders', { method: 'POST', body: JSON.parse(body) }));
    if (!res) return;
    if (trips.length === 1) setPlaced(res.id);
    else router.replace(`/company/orders/${res.id}`);
  }

  return (
    <>
      {placed && <OrderLive id={placed} onClose={() => router.replace('/company')} />}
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

      {quote && (
        <section className="card stack" aria-labelledby="payh">
          <span className="section-title" id="payh">مين يدفع قيمة التوصيل؟</span>
          <div className="pay-cards" role="radiogroup" aria-labelledby="payh">
            <button type="button" role="radio" aria-checked={payer === 'SENDER'} className={`pay-card ${payer === 'SENDER' ? 'on' : ''}`} onClick={() => setPayer('SENDER')}>
              <span className="pay-ic" aria-hidden>👛</span>
              <span className="pay-tx"><strong>التوصيل على حسابي</strong><small>أنت تتحمل قيمة التوصيل، ويتم خصمها من محفظتك.</small></span>
              <span className="pay-price num">{formatMoney(quote.total)}</span>
              <span className="pay-check" aria-hidden>{payer === 'SENDER' ? '✓' : ''}</span>
            </button>
            <button type="button" role="radio" aria-checked={payer === 'RECIPIENT'} className={`pay-card ${payer === 'RECIPIENT' ? 'on' : ''}`} onClick={() => setPayer('RECIPIENT')}>
              <span className="pay-ic" aria-hidden>🤝</span>
              <span className="pay-tx"><strong>التوصيل على حساب الطرف الثاني</strong><small>الطرف المستلم هو اللي يتحمل قيمة التوصيل.</small></span>
              <span className="pay-price num">{formatMoney(quote.total)}</span>
              <span className="pay-check" aria-hidden>{payer === 'RECIPIENT' ? '✓' : ''}</span>
            </button>
          </div>
          {payer === 'RECIPIENT' && (
            <div className="stack pay-recipient">
              <div className="alert info">المندوب بيتصل بالمستلم ويستلم منه قيمة التوصيل نقداً عند التسليم. ما يتخصم شي من محفظتك.</div>
              {trips.map((t, i) => (
                <div key={i} className="stack">
                  {trips.length > 1 && <strong className="small">المشوار {i + 1}</strong>}
                  <div className="field">
                    <label htmlFor={`rp${i}`}>رقم هاتف المستلم (اللي بيدفع قيمة التوصيل)</label>
                    <input id={`rp${i}`} className="input" inputMode="tel" dir="ltr" autoComplete="off" placeholder="09XXXXXXXX" value={t.rPhone} onChange={(e) => set(i, { rPhone: e.target.value })} />
                    {t.rPhone && !validPhone(t.rPhone) && <span className="small" style={{ color: 'var(--danger)' }}>اكتب رقم هاتف صحيح</span>}
                  </div>
                  <div className="field">
                    <label htmlFor={`rg${i}`}>قيمة البضاعة اللي بيستلمها المندوب (اختياري)</label>
                    <input id={`rg${i}`} className="input" inputMode="decimal" dir="ltr" autoComplete="off" placeholder="0" value={t.goods} onChange={(e) => set(i, { goods: e.target.value.replace(/[^0-9.]/g, '') })} />
                    <span className="small muted">اتركها فاضية لو ما فيش بضاعة تتحصّل.</span>
                  </div>
                  {Number(t.goods) > 0 && quote?.trips[i] && (
                    <div className="alert ok small">
                      المستلم يدفع للمندوب <strong className="num">{formatMoney(Number(t.goods) + Number(quote.trips[i].price))}</strong> نقداً
                      ({formatMoney(t.goods)} بضاعة + {formatMoney(quote.trips[i].price)} توصيل).
                      قيمة البضاعة تظهر في محفظتك تحت «مستحقاتك من هاتلي».
                    </div>
                  )}
                  <div className="field">
                    <label htmlFor={`rn${i}`}>اسم المستلم (اختياري)</label>
                    <input id={`rn${i}`} className="input" maxLength={80} value={t.rName} onChange={(e) => set(i, { rName: e.target.value })} placeholder="مثال: محل النور للطباعة" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="card stack">
        <div className="kv"><span className="k">إجمالي الأجرة</span><strong className="num">{quote ? formatMoney(quote.total) : '—'}</strong></div>
        {payer !== 'RECIPIENT' && <div className="kv"><span className="k">رصيدك</span><span className="num">{formatMoney(balance)}</span></div>}
        {short && <div className="alert">رصيدك لا يكفي لهذا الطلب. تواصل مع الإدارة لشحن المحفظة.</div>}
        {submit.error && <div className="alert">{submit.error}</div>}
        <button className="btn primary big" disabled={!canSend} onClick={send}>
          {submit.busy ? 'جارٍ إرسال الطلب...' : !payer && quote ? 'اختر مين يدفع قيمة التوصيل' : 'اطلب الآن'}
        </button>
        <p className="small muted">{payer === 'RECIPIENT' ? 'ما يُخصم شي من محفظتك. الطرف الثاني يدفع للمندوب عند التسليم.' : 'يُحجز المبلغ من رصيدك عند الطلب، ويرجع كاملاً إن لم يتوفر مندوب.'}</p>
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
            showDrivers
            onClose={() => setStage(null)}
            onPick={(p, note) => {
              // لو النقطة قريبة (٨٠ م) من مكان مسجّل (مطبعة/شركة) نكتب اسمه، وإلا نكتب المنطقة اللي حددها الزبون على الخريطة
              const near = allPlaces
                .map((pl) => ({ pl, d: haversineKm(p, pl) * 1000 }))
                .filter((x) => x.d <= 80).sort((a, b) => a.d - b.d)[0];
              const base = near ? `${near.pl.name} ✓` : p.text;
              const point = note ? { ...p, text: `${base} — ${note}`.slice(0, 200) } : { ...p, text: base };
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
