/** يتتبع العمليات الجارية (إرسال طلب، حجز...) حتى لا يُعاد تحميل التطبيق في منتصفها */
let inflight = 0;
export const updateGuard = {
  begin() { inflight++; },
  end() { inflight = Math.max(0, inflight - 1); },
  busy() { return inflight > 0; },
};
