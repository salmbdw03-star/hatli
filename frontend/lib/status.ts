import { OrderStatus, TripStatus } from './types';

export const TRIP_LABEL: Record<TripStatus, string> = {
  PENDING: 'نبحث عن مندوب',
  HEADING_TO_PICKUP: 'المندوب في الطريق للاستلام',
  PICKED_UP: 'في الطريق للتسليم',
  DELIVERED: 'تم التسليم',
  CANCELLED: 'ملغي',
};

export const ORDER_LABEL: Record<OrderStatus, string> = {
  PENDING: 'بانتظار مندوب',
  ASSIGNED: 'تم التعيين',
  IN_PROGRESS: 'جارٍ التوصيل',
  COMPLETED: 'مكتمل',
  CANCELLED: 'ملغي',
};

/** رقم المرحلة لشريط التقدم: 0 بحث، 1 استلام، 2 توصيل، 3 تم */
export const TRIP_STEP: Record<TripStatus, number> = {
  PENDING: 0, HEADING_TO_PICKUP: 1, PICKED_UP: 2, DELIVERED: 3, CANCELLED: -1,
};

export const STEPS = ['بحث', 'استلام', 'توصيل', 'تم'];
