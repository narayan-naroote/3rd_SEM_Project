export type UserRole = 'customer' | 'owner';

export type BookingStatus = 'Pending' | 'Accepted' | 'Rejected' | 'Completed' | 'Cancelled';

export type NotificationType =
  | 'new_request'
  | 'request_accepted'
  | 'request_rejected'
  | 'request_completed'
  | 'request_cancelled';

export interface EmailDeliveryResult {
  status: 'sent' | 'not_configured' | 'failed';
  provider: 'resend' | 'smtp' | 'none';
  messageId?: string;
  error?: string;
}

export const BUSINESS_CATEGORIES = [
  'Electrician',
  'Plumber',
  'Mechanic',
  'Grocery',
  'Bakery & Cafe',
  'Pharmacy',
  'Salon & Grooming',
  'Mobile & Computer Repair',
  'Tailor & Boutique',
  'Stationery & Xerox',
  'Hardware & Paints',
  'Laundry & Dry Cleaning',
  'Tutoring & Coaching',
  'Optical Shop',
  'Florist & Gift Shop',
] as const;

export const DEFAULT_SHOP_IMAGE = '/defaults/shop-default.svg';
export const DEFAULT_OWNER_AVATAR = '/src/assets/images/owner_avatar_default_1797527271024.jpg';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  phone?: string;
  address?: string;
  profile_image?: string;
}

export type ShopId = string | number;

export type DayOfWeekKey = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';

export interface DayHours {
  open: string;
  close: string;
  closed?: boolean;
}

export type WeeklyHours = Partial<Record<DayOfWeekKey, DayHours>>;

export interface Business {
  id: ShopId;
  owner_id: number;
  owner_name?: string;
  name: string;
  category: string;
  area: string;
  phone: string;
  description: string;
  open_time: string;
  close_time: string;
  weekly_hours?: WeeklyHours | null;
  shop_image: string;
  owner_profile_image: string;
  average_rating: number | null;
  review_count: number;
  created_at: string;
}

export interface Review {
  id: ShopId;
  business_id: ShopId;
  customer_id: number;
  customer_name: string;
  rating: number;
  comment: string;
  created_at: string;
}

export interface Booking {
  id: ShopId;
  business_id: ShopId;
  business_name?: string;
  business_category?: string;
  business_area?: string;
  business_phone?: string;
  business_owner_id?: number;
  business_owner_name?: string;
  business_owner_profile_image?: string;
  customer_id: number;
  customer_name: string;
  customer_email?: string;
  phone: string;
  preferred_date: string;
  message: string;
  status: BookingStatus;
  amount_paid?: number | null;
  completed_at?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface Notification {
  id: number;
  user_id: number;
  booking_id: number | null;
  title?: string;
  message: string;
  type?: NotificationType;
  is_read: number;
  created_at: string;
  business_id?: ShopId;
  business_name?: string;
  business_category?: string;
  business_area?: string;
  customer_name?: string;
  customer_email?: string;
  customer_phone?: string;
  preferred_date?: string;
  request_details?: string;
  booking_status?: BookingStatus;
  booking_created_at?: string;
}
