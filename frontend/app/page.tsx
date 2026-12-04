'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { InstallBar } from '@/components/InstallBar';
import { Wordmark } from '@/components/Wordmark';
import { homePath, useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { PUBLIC_PRICES, SUPPORT_PHONE } from '@/lib/config';

interface PricingCfg { tiers: { upToKm: number; price: number }[]; perExtraKm: number }

/** يبني سطور الأسعار من إعدادات الأدمن (شرائح المسافة + سعر الكيلومتر الإضافي) */
function buildPrices(p: PricingCfg): { label: string; price: string }[] {
  const tiers = [...p.tiers].sort((a, b) => a.upToKm - b.upToKm);
  const rows = tiers.map((t) => ({ label: `حتى ${t.upToKm} كم`, price: String(t.price) }));
  const last = tiers[tiers.length - 1];
  if (last && p.perExtraKm > 0) rows.push({ label: `بعد ${last.upToKm} كم`, price: `${last.price} + ${p.perExtraKm} لكل كم` });
  return rows;
}

const STEPS = [
  { n: '1', t: 'تطلب', d: 'حدد نقطة الاستلام والتسليم واكتب وصف الطلب. يظهر لك السعر قبل التأكيد.' },
  { n: '2', t: 'نوصل أقرب مندوب', d: 'يصل طلبك لأقرب مندوب متاح، ويقبله خلال لحظات.' },
  { n: '3', t: 'تتابع وتستلم', d: 'تتابع المندوب على الخريطة حتى يتم التسليم.' },
];

const FEATURES = [
  { t: 'سعر واضح مسبقاً', d: 'السعر يحسب حسب المسافة ويظهر قبل الطلب، بلا مفاجآت.' },
  { t: 'محفظة مدفوعة مسبقاً', d: 'تشحن رصيدك، وكل مشوار يظهر في كشف حساب مفصل.' },
  { t: 'تتبع مباشر', d: 'تعرف أين المندوب وحالة الطلب في كل لحظة.' },
  { t: 'مشاويرك المعتادة', d: 'احفظ أماكنك ومشاويرك المتكررة، وكرر الطلب بضغطة.' },
  { t: 'إشعارات فورية', d: 'تصلك إشعارات عند قبول الطلب واستلامه وتسليمه.' },
  { t: 'دعم مباشر', d: 'فريق الإدارة يتابع الطلبات ويتدخل عند أي مشكلة.' },
];

export default function Index() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [show, setShow] = useState(false);
  // الأسعار ورقم الدعم من إعدادات الأدمن، وإن تعذر الجلب تبقى القيم الافتراضية في lib/config.ts
  const [prices, setPrices] = useState(PUBLIC_PRICES);
  const [phone, setPhone] = useState(SUPPORT_PHONE);
  useEffect(() => {
    api<PricingCfg>('/auth/pricing', { auth: false }).then((r) => { if (r.tiers?.length) setPrices(buildPrices(r)); }).catch(() => undefined);
    api<{ phone: string }>('/auth/support', { auth: false }).then((r) => { if (r.phone) setPhone(r.phone); }).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (loading) return;
    // المستخدم المسجّل، أو التطبيق المثبّت، يدخل مباشرة دون صفحة تعريفية
    let standalone = false;
    try { standalone = window.matchMedia('(display-mode: standalone)').matches; } catch { /* تجاهل */ }
    if (user) router.replace(homePath(user.role));
    else if (standalone) router.replace('/login');
    else setShow(true);
  }, [loading, user, router]);

  if (!show) return <div className="splash"><Wordmark big /></div>;

  const wa = `https://wa.me/218${phone.replace(/^0/, '')}`;

  return (
    <div className="land">
      <header className="land-nav">
        <InstallBar />
        <div className="land-wrap row between">
          <Wordmark />
          <nav className="row" style={{ gap: 18 }}>
            <a href="#how" className="land-link hide-sm">كيف يعمل</a>
            <a href="#prices" className="land-link hide-sm">الأسعار</a>
            <a href="#contact" className="land-link hide-sm">تواصل</a>
            <Link href="/login" className="btn sm primary">دخول</Link>
          </nav>
        </div>
      </header>

      <section className="land-hero">
        <div className="land-bg" aria-hidden="true"><span className="orb a" /><span className="orb b" /></div>
        <div className="land-wrap land-hero-in">
          <div className="reveal" style={{ '--d': '0ms' } as React.CSSProperties}>
            <span className="land-tag">للمطابع وشركات الدعاية والإعلان</span>
            <h1>توصيل طلباتك، <em>بسرعة وبنظام مرتب</em></h1>
            <p className="land-lead">اطلب مندوباً في دقيقة، تابعه على الخريطة، وادفع من محفظتك. كل مشوار موثّق بسعر واضح ومن غير تعقيد.</p>
            <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
              <Link href="/login" className="btn primary">دخول الشركات والمناديب</Link>
              <a href={wa} className="btn ghost" target="_blank" rel="noopener noreferrer">طلب انضمام عبر واتساب</a>
            </div>
          </div>
          <div className="land-card reveal" style={{ '--d': '200ms' } as React.CSSProperties} aria-hidden="true">
            <div className="row between"><span className="small muted">مشوار جارٍ</span><span className="land-pill">في الطريق</span></div>
            <div className="land-route">
              <span><i className="dot-key" style={{ background: '#f2b866' }} />المطبعة</span>
              <span className="land-line" />
              <span><i className="dot-key" style={{ background: '#5fd0a6' }} />العميل</span>
            </div>
            <div className="row between"><strong>المندوب يقترب</strong><span className="small muted">{prices[0]?.price ?? '12'} د.ل</span></div>
          </div>
        </div>
      </section>

      <section id="how" className="land-sec">
        <div className="land-wrap">
          <h2>كيف يعمل</h2>
          <div className="land-grid3">
            {STEPS.map((s) => (
              <div key={s.n} className="land-box">
                <span className="land-num">{s.n}</span>
                <strong>{s.t}</strong>
                <p className="muted">{s.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="land-sec alt">
        <div className="land-wrap">
          <h2>ما يميّزنا</h2>
          <div className="land-grid3">
            {FEATURES.map((f) => (
              <div key={f.t} className="land-box">
                <strong>{f.t}</strong>
                <p className="muted">{f.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="prices" className="land-sec">
        <div className="land-wrap land-split">
          <div>
            <h2>أسعار التوصيل</h2>
            <p className="muted">السعر حسب المسافة بالدينار الليبي، ويظهر لك كاملاً قبل تأكيد الطلب.</p>
          </div>
          <ul className="land-prices">
            {prices.map((p) => (
              <li key={p.label}><span>{p.label}</span><strong>{p.price} د.ل</strong></li>
            ))}
          </ul>
        </div>
      </section>

      <section className="land-sec alt">
        <div className="land-wrap land-split">
          <div className="land-box">
            <h3>للشركات</h3>
            <p className="muted">اطلب وتابع ووفّر وقت فريقك. تواصل معنا لإنشاء حسابك وشحن محفظتك.</p>
          </div>
          <div className="land-box">
            <h3>للمناديب</h3>
            <p className="muted">استقبل الطلبات القريبة منك، واعمل بوقتك، وتابع أرباحك يومياً.</p>
          </div>
        </div>
      </section>

      <section id="contact" className="land-sec">
        <div className="land-wrap land-cta">
          <h2>جاهز تبدأ؟</h2>
          <p className="muted">الحسابات تُنشأ من الإدارة. راسلنا وسنفعّل حسابك.</p>
          <div className="row" style={{ gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
            <a href={wa} className="btn primary" target="_blank" rel="noopener noreferrer">واتساب {phone}</a>
            <Link href="/login" className="btn ghost">لدي حساب، دخول</Link>
          </div>
        </div>
      </section>

      <footer className="land-foot">
        <div className="land-wrap row between">
          <Wordmark />
          <span className="small muted">بنغازي، ليبيا</span>
        </div>
      </footer>
    </div>
  );
}
