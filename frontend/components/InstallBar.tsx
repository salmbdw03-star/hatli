'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useInstall } from '@/lib/pwa';
import { Sheet } from './ui';

type Mode = 'prompt' | 'ios' | 'ios-other' | 'inapp' | 'samsung' | 'firefox' | 'android' | 'mac-safari';

/**
 * شريط «تثبيت هاتلي» في أعلى الصفحة. يظهر فقط حيث يمكن التثبيت فعلاً، ويختفي إذا كان التطبيق مثبتاً:
 * - Chrome/Edge (أندرويد، ويندوز، ماك، لينكس): يشغّل نافذة التثبيت الرسمية (beforeinstallprompt).
 * - آيفون/آيباد (Safari): شرح «مشاركة ثم إضافة إلى الشاشة الرئيسية» (لا توجد نافذة برمجية في iOS).
 * - Safari على ماك: «ملف ثم إضافة إلى Dock».
 * - الكمبيوتر بمتصفح لا يدعم التثبيت (مثل Firefox): لا يظهر شيء.
 */
export function InstallBar() {
  const { installed, canPrompt, install, device } = useInstall();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!mounted || installed) return null;

  const isMac = /Macintosh/i.test(navigator.userAgent);
  let mode: Mode | null = null;
  if (canPrompt) mode = 'prompt';
  else if (device.inApp) mode = 'inapp';
  else if (device.os === 'ios') mode = device.browser === 'safari' ? 'ios' : 'ios-other';
  else if (device.os === 'android') mode = device.browser === 'samsung' ? 'samsung' : device.browser === 'firefox' ? 'firefox' : null;
  else if (isMac && device.browser === 'safari') mode = 'mac-safari';
  // أندرويد Chrome بدون حدث التثبيت: إما مثبّت أو لم يجهز بعد، فلا نعرض شيئاً (حتى لا نظهر زراً لتطبيق مثبّت)
  if (!mode) return null;

  const copy = async () => {
    try { await navigator.clipboard.writeText(location.origin); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { /* تجاهل */ }
  };
  const click = async () => { if (mode === 'prompt') await install(); else setOpen(true); };

  const steps = (items: React.ReactNode[]) => (
    <ol className="small steps" style={{ margin: 0, paddingInlineStart: 20, display: 'grid', gap: 8, lineHeight: 1.7 }}>
      {items.map((x, i) => <li key={i}>{x}</li>)}
    </ol>
  );
  const copyBtn = <button className="btn primary" onClick={copy}>{copied ? 'تم نسخ الرابط ✓' : 'نسخ الرابط'}</button>;

  let help: React.ReactNode = null;
  if (mode === 'ios') help = steps([
    <>اضغط زر المشاركة <b>⎋</b> (المربع وفوقه سهم) أسفل الشاشة.</>,
    <>مرّر لتحت واختر <b>«إضافة إلى الشاشة الرئيسية»</b> (Add to Home Screen).</>,
    <>اضغط <b>«إضافة»</b> فتظهر أيقونة هاتلي بين تطبيقاتك.</>,
  ]);
  else if (mode === 'ios-other') help = (<>
    <p className="small muted" style={{ margin: 0 }}>في آيفون وآيباد يتم التثبيت من متصفح <b>Safari</b>. انسخ الرابط وافتحه هناك.</p>
    {copyBtn}
    {steps([<>في Safari اضغط زر المشاركة <b>⎋</b>.</>, <>اختر <b>«إضافة إلى الشاشة الرئيسية»</b> ثم <b>«إضافة»</b>.</>])}
  </>);
  else if (mode === 'inapp') help = (<>
    <p className="small muted" style={{ margin: 0 }}>أنت تفتح الموقع من داخل تطبيق آخر (مثل واتساب)، ولا يمكن التثبيت من هنا. انسخ الرابط وافتحه في {device.os === 'ios' ? 'Safari' : 'Chrome'}.</p>
    {copyBtn}
  </>);
  else if (mode === 'samsung') help = steps([<>اضغط قائمة المتصفح <b>☰</b> أسفل الشاشة.</>, <>اختر <b>«إضافة الصفحة إلى»</b> ثم <b>«الشاشة الرئيسية»</b>.</>, <>اضغط <b>«إضافة»</b>.</>]);
  else if (mode === 'firefox') help = steps([<>اضغط القائمة <b>⋮</b>.</>, <>اختر <b>«تثبيت»</b> أو <b>«إضافة إلى الشاشة الرئيسية»</b>.</>]);
  else if (mode === 'mac-safari') help = steps([<>من شريط القائمة في Safari اختر <b>ملف (File)</b>.</>, <>اختر <b>«إضافة إلى Dock» (Add to Dock)</b>.</>, <>اضغط <b>«إضافة»</b> فتظهر هاتلي كتطبيق مستقل في Dock وقائمة التطبيقات.</>]);

  return (
    <>
      <div className="install-bar">
        <div className="inner">
          <img src="/icons/icon-192.png" alt="" width={32} height={32} />
          <span className="txt">ثبّت هاتلي كتطبيق على جهازك</span>
          <button type="button" className="btn primary sm" onClick={click}>تثبيت هاتلي</button>
        </div>
      </div>
      {/* خارج الرأس: الرأس فيه backdrop-filter فيكسر position:fixed ويقص النافذة */}
      {createPortal(
        <Sheet open={open} onClose={() => setOpen(false)} title="تثبيت هاتلي">
          {help}
          <button className="btn ghost" onClick={() => setOpen(false)}>إغلاق</button>
        </Sheet>,
        document.body,
      )}
    </>
  );
}
