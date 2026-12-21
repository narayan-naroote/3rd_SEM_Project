export type UserRole = 'customer' | 'owner';

export type BookingStatus = 'Pending' | 'Accepted' | 'Completed';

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
  profile_image?: string;
}

export type ShopId = string | number;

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
  customer_id: number;
  customer_name: string;
  phone: string;
  preferred_date: string;
  message: string;
  status: BookingStatus;
  created_at: string;
}

export interface Notification {
  id: number;
  user_id: number;
  booking_id: number | null;
  message: string;
  is_read: number;
  created_at: string;
}
