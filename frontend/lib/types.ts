export type Kind = 'DRIVER' | 'COMPANY';

export interface AccountRow {
  id: string;
  name: string;
  phone: string;
  photoUrl: string | null;
  status: 'ACTIVE' | 'SUSPENDED';
  createdAt: string;
  balance: string;
  driver: { vehicleType: string; plateNumber: string; isAvailable: boolean } | null;
  company: { locationText: string } | null;
  rating: { avg: number | null; count: number } | null;
}

export interface AccountDetail {
  id: string;
  role: 'DRIVER' | 'COMPANY';
  name: string;
  phone: string;
  photoUrl: string | null;
  status: 'ACTIVE' | 'SUSPENDED';
  createdAt: string;
  wallet: { balance: string; reserved: string; debt: string } | null;
  driver: { vehicleType: string; plateNumber: string; isAvailable: boolean } | null;
  company: { locationText: string } | null;
  rating: { avg: number | null; count: number } | null;
}

export interface LedgerRow {
  id: string;
  type: string;
  amount: string;
  balanceAfter: string;
  note: string | null;
  createdAt: string;
}

export interface Statement {
  balance: string;
  reserved: string;
  debt: string;
  entries: LedgerRow[];
  nextCursor: string | null;
}

export interface CreatedAccount {
  id: string;
  code: string;
  whatsappUrl: string;
}

// ---------- الطلبات ----------
export type TripStatus = 'PENDING' | 'HEADING_TO_PICKUP' | 'PICKED_UP' | 'DELIVERED' | 'CANCELLED';
export type OrderStatus = 'PENDING' | 'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export interface Point { lat: number; lng: number; text?: string | null }

export interface TripDriver {
  id: string; name: string; phone: string; photoUrl: string | null;
  vehicleType?: string; plateNumber?: string; lat?: number | null; lng?: number | null; locationAt?: string | null;
}

export interface TripView {
  id: string; orderId?: string; sequence: number; label?: string; groupId?: string | null; status: TripStatus;
  payer?: 'SENDER' | 'RECIPIENT'; sponsored?: boolean; recipientName?: string | null; recipientPhone?: string | null; goodsValue?: string | null;
  pickup: Point; drop: Point; notes: string | null; distanceKm: string | null; price: string;
  estimatedMinutes: number | null; cancelReason: string | null; adminAlert: boolean;
  searchPhase?: 'SEARCH' | 'ADMIN' | null; searchSecondsLeft?: number | null;
  pickupDistM?: number | null; pickupProofUrl?: string | null; dropDistM?: number | null; dropProofUrl?: string | null; dropConfirm?: { lat: number; lng: number } | null;
  acceptedAt: string | null; pickedUpAt: string | null; deliveredAt: string | null; createdAt: string;
  rating: { stars: number; comment: string | null } | null; driver: TripDriver | null;
}

export interface UsualTrip { id: string; name: string | null; pinned: boolean; useCount: number; pickup: Point; drop: Point }

export interface CompanyHome {
  name: string; location: string | null; locationPoint: { lat: number; lng: number } | null;
  wallet: { balance: string; reserved: string; debt: string };
  active: TripView[]; usualTrips: UsualTrip[]; savedPlacesCount: number;
}

export interface OrderRow {
  id: string; status: OrderStatus; total: string; createdAt: string;
  trips: { payer?: 'SENDER' | 'RECIPIENT'; sponsored?: boolean; recipientPhone?: string | null; status: TripStatus; pickupText: string | null; dropText: string | null; price: string }[];
}

export interface OrderDetail { id: string; status: OrderStatus; total: string; createdAt: string; trips: TripView[] }

export interface SavedPlace { id: string; name: string; lat: number; lng: number; text: string | null }

export interface Quote { trips: { km: number; price: string; minutes: number }[]; total: string }

export interface DriverActiveTrip {
  id: string; label: string; groupId: string | null; status: TripStatus; notes: string | null; net: string;
  company: { name: string; phone: string }; pickup: Point; drop: Point;
  payer?: 'SENDER' | 'RECIPIENT'; sponsored?: boolean; recipientName?: string | null; recipientPhone?: string | null; collect?: string | null; goods?: string | null;
}
export interface DriverOfferTrip {
  id: string; label: string; groupId: string | null; notes: string | null; net: string; distanceKm: string | null; minutes: number | null;
  secondsLeft: number; company: string; pickup: Point; drop: Point; toPickupKm: number | null;
  payer?: 'SENDER' | 'RECIPIENT'; sponsored?: boolean; recipientName?: string | null; recipientPhone?: string | null; collect?: string | null; goods?: string | null;
}
export interface DriverHome {
  name: string; isAvailable: boolean; balance: string; todayTrips: number; confirmRadiusM?: number;
  active: null | DriverActiveTrip;
  activeTrips?: DriverActiveTrip[];
  offer: null | DriverOfferTrip;
  offerTrips?: DriverOfferTrip[];
}

export interface DriverStats {
  balance: string;
  earnings: { today: string; week: string; month: string };
  totalTrips: number; workDays30: number; rating: { avg: number | null; count: number };
  week: { day: string; amount: number }[];
}

export interface DriverHistoryRow {
  id: string; company: string; pickupText: string | null; dropText: string | null;
  net: string; deliveredAt: string; stars: number | null;
}

export interface InboxMessage { id: string; title: string | null; body: string; createdAt: string; read: boolean }

export interface AlertTrip {
  id: string; price: string; company: string; companyPhone: string; pickupText: string | null; dropText: string | null;
  alertAt: string; drivers: { id: string; name: string; phone: string; km: number | null }[];
}

export interface AdminOrderRow {
  id: string; status: OrderStatus; total: string; createdAt: string; company: string;
  trips: { id: string; status: TripStatus; payer?: 'SENDER' | 'RECIPIENT'; sponsored?: boolean; recipientPhone?: string | null; dropDistM?: number | null; dropProofUrl?: string | null; pickupText: string | null; dropText: string | null; driver: string | null }[];
}
