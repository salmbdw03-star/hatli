'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { disablePush, enablePush, useInstall, usePush } from '@/lib/pwa';
import { Toggle } from './ui';

const DISMISS_KEY = 'hatli_install_dismissed';
const DISMISS_DAYS = 3;

function Steps({ items }: { items: React.ReactNode[] }) {
  return <ol className="small steps" style={{ margin: 0, paddingInlineStart: 20, display: 'grid', gap: 6, lineHeight: 1.7 }}>{items.map((x, i) => <li key={i}>{x}</li>)}</ol>;
}

/**
 * تثبيت التطبيق على الشاشة الرئيسية، بشرح يناسب جهاز المستخدم ومتصفحه (آيفون، أندرويد، أو داخل واتساب...).
 * dismissible: يظهر كشريط في الصفحة الرئيسية ويمكن إخفاؤه ٣ أيام. بدونه يبقى ظاهراً في صفحة الحساب.
 */
export function InstallCard({ dismissible = false }: { dismissible?: boolean }) {
  const { installed, canPrompt, install, device } = useInstall();
  const [mounted, setMounted] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setMounted(true);
    if (!dismissible) return;
    try {
      const t = Number(localStorage.getItem(DISMISS_KEY) || 0);
      if (t && Date.now() - t < DISMISS_DAYS * 86400000) setHidden(true);
    } catch { /* غير متاح */ }
  }, [dismissible]);

  if (!mounted || installed || hidden) return null;
  // على الكمبيوتر نعرض فقط لو المتصفح يدعم زر التثبيت
  if (device.os === 'desktop' && !canPrompt) return null;

  const dismiss = () => { setHidden(true); try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* تجاهل */ } };
  const copy = async () => {
    try { await navigator.clipboard.writeText(location.origin); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { /* تجاهل */ }
  };

  let body: React.ReactNode;
  if (canPrompt) {
    body = <button className="btn primary" onClick={install}>تثبيت التطبيق</button>;
  } else if (device.inApp) {
    // مثلاً فتح الرابط من واتساب: المتصفح الداخلي لا يثبّت
    body = (
      <>
        <p className="small muted" style={{ margin: 0 }}>أنت تفتح الموقع من داخل تطبيق آخر (مثل واتساب)، ولا يمكن التثبيت من هنا. انسخ الرابط وافتحه في {device.os === 'ios' ? 'Safari' : 'Chrome'}.</p>
        <button className="btn primary" onClick={copy}>{copied ? 'تم نسخ الرابط ✓' : 'نسخ الرابط'}</button>
      </>
    );
  } else if (device.os === 'ios') {
    body = device.browser === 'safari' ? (
      <Steps items={[
        <>اضغط زر المشاركة <b>⎋</b> (المربع وفوقه سهم) أسفل الشاشة.</>,
        <>مرّر لتحت واختر <b>«إضافة إلى الشاشة الرئيسية»</b>.</>,
        <>اضغط <b>«إضافة»</b> فتظهر أيقونة هاتلي بين تطبيقاتك.</>,
      ]} />
    ) : (
      <>
        <p className="small muted" style={{ margin: 0 }}>في آيفون يفضّل التثبيت من متصفح <b>Safari</b>. انسخ الرابط وافتحه هناك، ثم اتبع الخطوات.</p>
        <button className="btn primary" onClick={copy}>{copied ? 'تم نسخ الرابط ✓' : 'نسخ الرابط'}</button>
        <Steps items={[<>في Safari اضغط زر المشاركة <b>⎋</b>.</>, <>اختر <b>«إضافة إلى الشاشة الرئيسية»</b> ثم <b>«إضافة»</b>.</>]} />
      </>
    );
  } else if (device.browser === 'samsung') {
    body = <Steps items={[<>اضغط قائمة المتصفح <b>☰</b> أسفل الشاشة.</>, <>اختر <b>«إضافة الصفحة إلى»</b> ثم <b>«الشاشة الرئيسية»</b>.</>, <>اضغط <b>«إضافة»</b>.</>]} />;
  } else if (device.browser === 'firefox') {
    body = <Steps items={[<>اضغط القائمة <b>⋮</b>.</>, <>اختر <b>«تثبيت»</b> أو <b>«إضافة إلى الشاشة الرئيسية»</b>.</>]} />;
  } else {
    // أندرويد Chrome بدون زر تلقائي (لم يجهز بعد أو رفضه المستخدم سابقاً)
    body = <Steps items={[<>اضغط القائمة <b>⋮</b> أعلى المتصفح.</>, <>اختر <b>«تثبيت التطبيق»</b> أو <b>«إضافة إلى الشاشة الرئيسية»</b>.</>, <>اضغط <b>«تثبيت»</b>.</>]} />;
  }

  return (
    <section className="card stack install">
      <div className="row">
        <img src="/icons/icon-192.png" alt="" width={48} height={48} style={{ borderRadius: 12 }} />
        <div style={{ flex: 1 }}>
          <strong>ثبّت تطبيق هاتلي على شاشتك</strong>
          <div className="small muted">يفتح بلمسة من الشاشة الرئيسية بدون شريط المتصفح، وتصلك الإشعارات بشكل أفضل.</div>
        </div>
        {dismissible && <button type="button" className="btn ghost sm" onClick={dismiss} aria-label="إخفاء">✕</button>}
      </div>
      {body}
    </section>
  );
}

/** تفعيل الإشعارات الخارجية */
export function PushCard() {
  const { user } = useAuth();
  const { state, refresh } = usePush();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (user?.guest || !state || state === 'unsupported' || state === 'server-off') return null;

  const toggle = async (on: boolean) => {
    setBusy(true);
    setError('');
    try {
      if (on) await enablePush(); else await disablePush();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      refresh();
    }
  };

  return (
    <section className="card stack">
      {state === 'need-install' && (
        <>
          <strong>الإشعارات</strong>
          <p className="small muted">على iPhone تعمل الإشعارات بعد تثبيت التطبيق على الشاشة الرئيسية. ثبّته أولاً ثم افتحه من هناك.</p>
        </>
      )}
      {state === 'denied' && (
        <>
          <strong>الإشعارات</strong>
          <p className="small muted">الإشعارات محظورة لهذا الموقع. فعّلها من إعدادات المتصفح (إعدادات الموقع ثم الإشعارات)، ثم ارجع هنا.</p>
        </>
      )}
      {(state === 'on' || state === 'off') && (
        <Toggle
          checked={state === 'on'} onChange={(v) => !busy && toggle(v)} label="الإشعارات"
          hint="تصلك حتى لو كان التطبيق مغلقاً: طلبات جديدة، حالة المشاوير، رسائل الإدارة."
        />
      )}
      {error && <div className="alert">{error}</div>}
    </section>
  );
}

/** شريط تنبيه للمندوب: بدون الإشعارات قد يفوته الطلب */
export function PushNudge() {
  const { user } = useAuth();
  const { state, refresh } = usePush();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (user?.guest || state !== 'off') return null;

  const enable = async () => {
    setBusy(true);
    setError('');
    try { await enablePush(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); refresh(); }
  };

  return (
    <div className="card nudge stack">
      <strong>فعّل الإشعارات حتى لا يفوتك طلب</strong>
      <span className="small muted">يصلك تنبيه بصوت واهتزاز لما يجيك طلب، حتى لو التطبيق مغلق.</span>
      {error && <div className="alert">{error}</div>}
      <button className="btn primary" onClick={enable} disabled={busy}>{busy ? 'جارٍ التفعيل...' : 'تفعيل الإشعارات'}</button>
    </div>
  );
}
