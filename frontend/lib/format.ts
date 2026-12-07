const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 3 });

export function formatMoney(value: string | number | null | undefined): string {
  const n = Number(value ?? 0);
  return `${money.format(Number.isFinite(n) ? n : 0)} د.ل`;
}

export function formatDateTime(value: string | Date): string {
  return new Date(value).toLocaleString('ar-LY-u-nu-latn', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  });
}

export const LEDGER_LABELS: Record<string, string> = {
  TOPUP: 'شحن رصيد',
  RESERVE: 'حجز مبلغ لطلب',
  RELEASE: 'إرجاع مبلغ محجوز',
  CHARGE: 'أجرة توصيل',
  DRIVER_EARNING: 'أرباح مشوار',
  CUSTODY_OFFSET: 'مقاصة عهدة من الأرباح',
  COMMISSION: 'عمولة النظام',
  PAYOUT: 'سحب نقدي',
  MONTHLY_FEE: 'اشتراك شهري',
  DEBT_SETTLEMENT: 'سداد اشتراك متأخر',
  ADJUSTMENT: 'تسوية',
};

/** 218912345678 -> 0912345678 */
export function localPhone(intl: string): string {
  return intl.startsWith('218') ? '0' + intl.slice(3) : intl;
}
