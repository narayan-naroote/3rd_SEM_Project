import type { WeeklyHours } from '../types/marketplace';

/**
 * Single source of truth for realistic, category-matched demo shop operating hours (24-hour IST).
 * Every shop now includes day-of-week weekly_hours (no hardcoded static Open/Closed status).
 * Status is always computed dynamically against Asia/Kolkata (IST) time.
 */

export interface SeedDemoHourSpec {
  shopName: string;
  category: string;
  open_time: string;
  close_time: string;
  weekly_hours: WeeklyHours;
  /** Previous default seed hours used only for safe, one-time migration of existing records. */
  legacyOpenTime: string;
  legacyCloseTime: string;
}

function buildDaily(open: string, close: string, sunday?: { open: string; close: string; closed?: boolean }): WeeklyHours {
  return {
    mon: { open, close, closed: false },
    tue: { open, close, closed: false },
    wed: { open, close, closed: false },
    thu: { open, close, closed: false },
    fri: { open, close, closed: false },
    sat: { open, close, closed: false },
    sun: sunday ?? { open, close, closed: false },
  };
}

export const SEED_DEMO_HOURS: SeedDemoHourSpec[] = [
  {
    shopName: 'Shree Ganesh Electricals',
    category: 'Electrician',
    open_time: '09:00',
    close_time: '19:30',
    weekly_hours: buildDaily('09:00', '19:30', { open: '10:00', close: '15:00', closed: false }),
    legacyOpenTime: '09:30',
    legacyCloseTime: '18:00',
  },
  {
    shopName: 'QuickFix Plumbing Works',
    category: 'Plumber',
    open_time: '08:30',
    close_time: '19:00',
    weekly_hours: buildDaily('08:30', '19:00', { open: '09:00', close: '14:00', closed: false }),
    legacyOpenTime: '09:30',
    legacyCloseTime: '18:00',
  },
  {
    shopName: 'Highway Auto Care',
    category: 'Mechanic',
    open_time: '09:00',
    close_time: '19:30',
    weekly_hours: buildDaily('09:00', '19:30', { open: '09:00', close: '19:30', closed: true }),
    legacyOpenTime: '09:30',
    legacyCloseTime: '18:00',
  },
  {
    shopName: 'Narmada Fresh Mart',
    category: 'Grocery',
    open_time: '08:00',
    close_time: '22:00',
    weekly_hours: buildDaily('08:00', '22:00'),
    legacyOpenTime: '07:00',
    legacyCloseTime: '21:30',
  },
  {
    shopName: 'Crown Bakers & Sweets',
    category: 'Bakery & Cafe',
    open_time: '07:00',
    close_time: '21:30',
    weekly_hours: {
      mon: { open: '07:00', close: '21:30', closed: false },
      tue: { open: '07:00', close: '21:30', closed: false },
      wed: { open: '07:00', close: '21:30', closed: false },
      thu: { open: '07:00', close: '21:30', closed: false },
      fri: { open: '07:00', close: '22:00', closed: false },
      sat: { open: '07:00', close: '22:30', closed: false },
      sun: { open: '07:30', close: '22:00', closed: false },
    },
    legacyOpenTime: '07:00',
    legacyCloseTime: '21:00',
  },
  {
    shopName: 'Wellness Care Medicals',
    category: 'Pharmacy',
    open_time: '08:00',
    close_time: '23:30',
    // Includes overnight Fri/Sat shift crossing midnight to demonstrate real overnight logic
    weekly_hours: {
      mon: { open: '08:00', close: '23:30', closed: false },
      tue: { open: '08:00', close: '23:30', closed: false },
      wed: { open: '08:00', close: '23:30', closed: false },
      thu: { open: '08:00', close: '23:30', closed: false },
      fri: { open: '08:00', close: '01:00', closed: false },
      sat: { open: '08:00', close: '01:00', closed: false },
      sun: { open: '08:30', close: '23:00', closed: false },
    },
    legacyOpenTime: '07:00',
    legacyCloseTime: '22:00',
  },
  {
    shopName: "Style Hub Men's Salon",
    category: 'Salon & Grooming',
    open_time: '10:00',
    close_time: '21:00',
    // Authentic Indian salon weekly off on Tuesday
    weekly_hours: {
      mon: { open: '10:00', close: '21:00', closed: false },
      tue: { open: '10:00', close: '21:00', closed: true },
      wed: { open: '10:00', close: '21:00', closed: false },
      thu: { open: '10:00', close: '21:00', closed: false },
      fri: { open: '10:00', close: '21:30', closed: false },
      sat: { open: '09:30', close: '22:00', closed: false },
      sun: { open: '09:30', close: '21:00', closed: false },
    },
    legacyOpenTime: '10:00',
    legacyCloseTime: '20:30',
  },
  {
    shopName: 'TechZone Repair Studio',
    category: 'Mobile & Computer Repair',
    open_time: '10:00',
    close_time: '20:30',
    weekly_hours: buildDaily('10:00', '20:30', { open: '11:00', close: '18:00', closed: false }),
    legacyOpenTime: '09:30',
    legacyCloseTime: '18:00',
  },
  {
    shopName: 'Classic Stitch Tailors',
    category: 'Tailor & Boutique',
    open_time: '10:30',
    close_time: '21:00',
    weekly_hours: buildDaily('10:30', '21:00', { open: '10:30', close: '21:00', closed: true }),
    legacyOpenTime: '10:00',
    legacyCloseTime: '19:00',
  },
  {
    shopName: 'Student Point Stationery',
    category: 'Stationery & Xerox',
    open_time: '10:00',
    close_time: '20:00',
    weekly_hours: buildDaily('10:00', '20:00', { open: '10:30', close: '17:00', closed: false }),
    legacyOpenTime: '08:30',
    legacyCloseTime: '20:00',
  },
  {
    shopName: 'BuildRight Hardware',
    category: 'Hardware & Paints',
    open_time: '09:00',
    close_time: '19:30',
    weekly_hours: buildDaily('09:00', '19:30', { open: '09:00', close: '19:30', closed: true }),
    legacyOpenTime: '09:30',
    legacyCloseTime: '18:00',
  },
  {
    shopName: 'Sparkle Wash & Iron',
    category: 'Laundry & Dry Cleaning',
    open_time: '08:00',
    close_time: '20:30',
    weekly_hours: buildDaily('08:00', '20:30', { open: '09:00', close: '15:00', closed: false }),
    legacyOpenTime: '08:00',
    legacyCloseTime: '20:00',
  },
  {
    shopName: 'Bright Minds Academy',
    category: 'Tutoring & Coaching',
    open_time: '15:00',
    close_time: '20:30',
    weekly_hours: buildDaily('15:00', '20:30', { open: '09:00', close: '13:00', closed: false }),
    legacyOpenTime: '15:00',
    legacyCloseTime: '20:30',
  },
  {
    shopName: 'ClearView Opticals',
    category: 'Optical Shop',
    open_time: '10:00',
    close_time: '20:00',
    weekly_hours: buildDaily('10:00', '20:00', { open: '11:00', close: '19:00', closed: false }),
    legacyOpenTime: '09:30',
    legacyCloseTime: '18:00',
  },
  {
    shopName: 'Petal & Gift Corner',
    category: 'Florist & Gift Shop',
    open_time: '09:00',
    close_time: '21:00',
    weekly_hours: {
      mon: { open: '09:00', close: '21:00', closed: false },
      tue: { open: '09:00', close: '21:00', closed: false },
      wed: { open: '09:00', close: '21:00', closed: false },
      thu: { open: '09:00', close: '21:00', closed: false },
      fri: { open: '09:00', close: '21:30', closed: false },
      sat: { open: '09:00', close: '22:00', closed: false },
      sun: { open: '09:30', close: '21:00', closed: false },
    },
    legacyOpenTime: '09:00',
    legacyCloseTime: '21:00',
  },
];

export const SEED_DEMO_HOURS_BY_SHOP_NAME: Record<string, SeedDemoHourSpec> = Object.fromEntries(
  SEED_DEMO_HOURS.map((entry) => [entry.shopName, entry])
);
