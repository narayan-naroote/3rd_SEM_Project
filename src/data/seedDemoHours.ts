/**
 * Single source of truth for realistic, category-matched demo shop operating hours (24-hour IST).
 *
 * Notice: No hardcoded `status: "Open"` or `status: "Closed"` values exist here.
 * Every shop's live status is computed dynamically in Asia/Kolkata (IST) via getShopLiveStatus().
 */

export interface SeedDemoHourSpec {
  shopName: string;
  category: string;
  open_time: string;
  close_time: string;
  /** Previous default seed hours used only for safe, one-time migration of existing records. */
  legacyOpenTime: string;
  legacyCloseTime: string;
}

export const SEED_DEMO_HOURS: SeedDemoHourSpec[] = [
  {
    shopName: 'Shree Ganesh Electricals',
    category: 'Electrician',
    open_time: '09:00',
    close_time: '19:30',
    legacyOpenTime: '09:30',
    legacyCloseTime: '18:00',
  },
  {
    shopName: 'QuickFix Plumbing Works',
    category: 'Plumber',
    open_time: '08:30',
    close_time: '19:00',
    legacyOpenTime: '09:30',
    legacyCloseTime: '18:00',
  },
  {
    shopName: 'Highway Auto Care',
    category: 'Mechanic',
    open_time: '09:00',
    close_time: '19:30',
    legacyOpenTime: '09:30',
    legacyCloseTime: '18:00',
  },
  {
    shopName: 'Narmada Fresh Mart',
    category: 'Grocery',
    open_time: '08:00',
    close_time: '22:00',
    legacyOpenTime: '07:00',
    legacyCloseTime: '21:30',
  },
  {
    shopName: 'Crown Bakers & Sweets',
    category: 'Bakery & Cafe',
    open_time: '07:00',
    close_time: '21:30',
    legacyOpenTime: '07:00',
    legacyCloseTime: '21:00',
  },
  {
    shopName: 'Wellness Care Medicals',
    category: 'Pharmacy',
    open_time: '08:00',
    close_time: '23:30',
    legacyOpenTime: '07:00',
    legacyCloseTime: '22:00',
  },
  {
    shopName: "Style Hub Men's Salon",
    category: 'Salon & Grooming',
    open_time: '10:00',
    close_time: '21:00',
    legacyOpenTime: '10:00',
    legacyCloseTime: '20:30',
  },
  {
    shopName: 'TechZone Repair Studio',
    category: 'Mobile & Computer Repair',
    open_time: '10:00',
    close_time: '20:30',
    legacyOpenTime: '09:30',
    legacyCloseTime: '18:00',
  },
  {
    shopName: 'Classic Stitch Tailors',
    category: 'Tailor & Boutique',
    open_time: '10:30',
    close_time: '21:00',
    legacyOpenTime: '10:00',
    legacyCloseTime: '19:00',
  },
  {
    shopName: 'Student Point Stationery',
    category: 'Stationery & Xerox',
    open_time: '10:00',
    close_time: '20:00',
    legacyOpenTime: '08:30',
    legacyCloseTime: '20:00',
  },
  {
    shopName: 'BuildRight Hardware',
    category: 'Hardware & Paints',
    open_time: '09:00',
    close_time: '19:30',
    legacyOpenTime: '09:30',
    legacyCloseTime: '18:00',
  },
  {
    shopName: 'Sparkle Wash & Iron',
    category: 'Laundry & Dry Cleaning',
    open_time: '08:00',
    close_time: '20:30',
    legacyOpenTime: '08:00',
    legacyCloseTime: '20:00',
  },
  {
    shopName: 'Bright Minds Academy',
    category: 'Tutoring & Coaching',
    open_time: '15:00',
    close_time: '20:30',
    legacyOpenTime: '15:00',
    legacyCloseTime: '20:30',
  },
  {
    shopName: 'ClearView Opticals',
    category: 'Optical Shop',
    open_time: '10:00',
    close_time: '20:00',
    legacyOpenTime: '09:30',
    legacyCloseTime: '18:00',
  },
  {
    shopName: 'Petal & Gift Corner',
    category: 'Florist & Gift Shop',
    open_time: '09:00',
    close_time: '21:00',
    legacyOpenTime: '09:00',
    legacyCloseTime: '21:00',
  },
];

export const SEED_DEMO_HOURS_BY_SHOP_NAME: Record<string, SeedDemoHourSpec> = Object.fromEntries(
  SEED_DEMO_HOURS.map((entry) => [entry.shopName, entry])
);
