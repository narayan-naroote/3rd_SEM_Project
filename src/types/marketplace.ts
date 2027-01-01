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
export const DEFAULT_CUSTOMER_AVATAR_URL = '/defaults/avatar-customer.svg';
export const DEFAULT_OWNER_AVATAR_URL = '/defaults/avatar-owner.svg';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  phone?: string;
  address?: string;
  city?: string;
  bio?: string;
  profile_image?: string;
  avatar?: string;
  createdAt?: string;
}

export function getDefaultAvatarForRole(role?: UserRole): string {
  return role === 'owner' ? DEFAULT_OWNER_AVATAR_URL : DEFAULT_CUSTOMER_AVATAR_URL;
}

export function resolveUserAvatar(
  user?: Pick<AuthUser, 'role' | 'profile_image'> | null
): string {
  const raw = user?.profile_image?.trim() || '';
  if (!raw) return getDefaultAvatarForRole(user?.role);
  // Treat the legacy shared placeholder JPG as default for customers so they get the crisp SVG avatar
  if (user?.role === 'customer' && raw === DEFAULT_OWNER_AVATAR) {
    return DEFAULT_CUSTOMER_AVATAR_URL;
  }
  return raw;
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
  business_owner_email?: string;
  business_owner_profile_image?: string;
  customer_id: number;
  customer_name: string;
  customer_email?: string;
  phone: string;
  preferred_date: string;
  message: string;
  status: BookingStatus;
  amount_paid?: number | null;
  accepted_at?: string | null;
  rejected_at?: string | null;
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
