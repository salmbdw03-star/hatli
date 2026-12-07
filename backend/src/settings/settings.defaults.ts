// القيم الافتراضية للإعدادات. كلها قابلة للتعديل من صفحة الإعدادات في لوحة الأدمن.
export const SETTING_DEFAULTS = {
  // أقل مبلغ شحن للمحفظة (دينار)
  MIN_TOPUP: 150,
  // عمولة النظام الثابتة لكل مشوار، تُخصم من حصة المندوب (دينار)
  COMMISSION: 2,
  // تشغيل/إيقاف عمولة هاتلي. الإيقاف يسري على الطلبات الجديدة فقط ولا يمس ما سبق
  COMMISSION_ENABLED: true,
  // الاشتراك الشهري للشركات، مطفأ افتراضياً
  MONTHLY_FEE: { enabled: false, amount: 50, day: 1 },
  // مدد البحث عن مندوب
  DISPATCH: {
    acceptSeconds: 30,      // مهلة قبول المندوب
    radiusKm: 0,            // نطاق البحث بالكيلومتر (0 = مفتوح بلا حد)
    totalSeconds: 180,      // مدة البحث الكلية قبل تنبيه الأدمن
    adminWindowSeconds: 120 // مهلة التعيين اليدوي بعد التنبيه
  },
  // منطقة الاستلام والتسليم (بالمتر)
  CONFIRM_RADIUS_M: 100,
  // رقم الدعم الظاهر للمندوب والشركة
  SUPPORT_PHONE: '',
  // شرائح التسعير حسب المسافة (قابلة للتعديل من الإعدادات). بعد آخر شريحة: يُضاف perExtraKm لكل كيلومتر إضافي
  PRICING: {
    tiers: [
      { upToKm: 3, price: 12 },
      { upToKm: 5, price: 15 },
      { upToKm: 8, price: 20 },
      { upToKm: 12, price: 25 },
      { upToKm: 17, price: 30 },
      { upToKm: 20, price: 35 },
    ] as { upToKm: number; price: number }[],
    perExtraKm: 2,
  },
} as const;

export type SettingKey = keyof typeof SETTING_DEFAULTS;
export const SETTING_KEYS = Object.keys(SETTING_DEFAULTS) as SettingKey[];
