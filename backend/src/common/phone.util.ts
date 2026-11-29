const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/**
 * يحوّل أي صيغة لرقم ليبي إلى الصيغة الدولية الموحدة 2189XXXXXXXX
 * الأمثلة المقبولة: 0912345678 ، 912345678 ، +218912345678 ، 00218912345678 ، وأرقام عربية
 */
export function normalizePhone(input: string): string | null {
  let s = String(input ?? '');
  s = s.replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)));
  let d = s.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('218')) d = d.slice(3);
  else if (d.startsWith('0')) d = d.slice(1);
  if (!/^9\d{8}$/.test(d)) return null;
  return '218' + d;
}

/** للعرض والواتساب: 2189XXXXXXXX -> 09XXXXXXXX */
export function toLocalPhone(intl: string): string {
  return intl.startsWith('218') ? '0' + intl.slice(3) : intl;
}
