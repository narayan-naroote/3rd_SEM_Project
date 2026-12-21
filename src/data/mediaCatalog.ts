/**
 * Centralized catalog of unique, category-matched shop photos and diverse Indian owner portraits.
 * Zero duplicate URLs across all 15 seeded shops and owners.
 * Also provides dynamic fallback pools when a new shop is registered without custom uploads.
 */

export interface SeedShopMedia {
  shopName: string;
  category: string;
  ownerDisplayName: string;
  shopImage: string;
  ownerAvatar: string;
  backupShopSvg: string;
}

export const SEED_SHOP_MEDIA: readonly SeedShopMedia[] = [
  {
    shopName: 'Shree Ganesh Electricals',
    category: 'Electrician',
    ownerDisplayName: 'Rajesh Kulkarni',
    shopImage: '/src/assets/images/shop_electrical_hardware_1797527270376.jpg',
    ownerAvatar: '/src/assets/images/owner_avatar_default_1797527271024.jpg',
    backupShopSvg: '/defaults/shop-default.svg',
  },
  {
    shopName: 'QuickFix Plumbing Works',
    category: 'Plumber',
    ownerDisplayName: 'Suresh Patil',
    shopImage: '/src/assets/images/shop_plumber_works_1797859120217.jpg',
    ownerAvatar: '/src/assets/images/owner_suresh_plumber_1797859157324.jpg',
    backupShopSvg: '/defaults/shop-plumber.svg',
  },
  {
    shopName: 'Highway Auto Care',
    category: 'Mechanic',
    ownerDisplayName: 'Gurpreet Singh',
    shopImage: '/src/assets/images/shop_mechanic_auto_1797859119717.jpg',
    ownerAvatar: '/src/assets/images/owner_gurpreet_mechanic_1797859159708.jpg',
    backupShopSvg: '/defaults/shop-mechanic.svg',
  },
  {
    shopName: 'Narmada Fresh Mart',
    category: 'Grocery',
    ownerDisplayName: 'Savita Joshi',
    shopImage: '/src/assets/images/shop_grocery_mart_1797859120806.jpg',
    ownerAvatar: '/src/assets/images/owner_meena_grocery_1797859157150.jpg',
    backupShopSvg: '/defaults/shop-grocery.svg',
  },
  {
    shopName: 'Crown Bakers & Sweets',
    category: 'Bakery & Cafe',
    ownerDisplayName: 'Farhan Khan',
    shopImage: '/src/assets/images/shop_bakery_cafe_1797527269109.jpg',
    ownerAvatar: '/src/assets/images/owner_farhan_bakery_1797859160142.jpg',
    backupShopSvg: '/defaults/shop-default.svg',
  },
  {
    shopName: 'Wellness Care Medicals',
    category: 'Pharmacy',
    ownerDisplayName: 'Dr. Meera Sharma',
    shopImage: '/src/assets/images/shop_pharmacy_wellness_1797527270171.jpg',
    ownerAvatar: '/src/assets/images/owner_anita_pharmacy_1797859161423.jpg',
    backupShopSvg: '/defaults/shop-default.svg',
  },
  {
    shopName: "Style Hub Men's Salon",
    category: 'Salon & Grooming',
    ownerDisplayName: 'Arjun Verma',
    shopImage: '/src/assets/images/shop_mens_salon_1797859120800.jpg',
    ownerAvatar: '/src/assets/images/owner_arjun_salon_1797859161418.jpg',
    backupShopSvg: '/defaults/shop-salon.svg',
  },
  {
    shopName: 'TechZone Repair Studio',
    category: 'Mobile & Computer Repair',
    ownerDisplayName: 'Kavita Reddy',
    shopImage: '/src/assets/images/shop_tech_repair_1797527269733.jpg',
    ownerAvatar: '/src/assets/images/owner_kavita_tech_1797859158988.jpg',
    backupShopSvg: '/defaults/shop-default.svg',
  },
  {
    shopName: 'Classic Stitch Tailors',
    category: 'Tailor & Boutique',
    ownerDisplayName: 'Mohan Lal Gupta',
    shopImage: '/src/assets/images/shop_tailor_boutique_1797859120385.jpg',
    ownerAvatar: '/src/assets/images/owner_mohan_tailor_1797859177718.jpg',
    backupShopSvg: '/defaults/shop-tailor.svg',
  },
  {
    shopName: 'Student Point Stationery',
    category: 'Stationery & Xerox',
    ownerDisplayName: 'Priya Deshpande',
    shopImage: '/src/assets/images/shop_stationery_books_1797859120624.jpg',
    ownerAvatar: '/src/assets/images/owner_priya_stationery_1797859176712.jpg',
    backupShopSvg: '/defaults/shop-stationery.svg',
  },
  {
    shopName: 'BuildRight Hardware',
    category: 'Hardware & Paints',
    ownerDisplayName: 'Vikram Mehta',
    shopImage: '/src/assets/images/shop_hardware_paints_1797859139304.jpg',
    ownerAvatar: '/src/assets/images/owner_vikram_hardware_1797859210107.jpg',
    backupShopSvg: '/defaults/shop-default.svg',
  },
  {
    shopName: 'Sparkle Wash & Iron',
    category: 'Laundry & Dry Cleaning',
    ownerDisplayName: 'Sunita Rao',
    shopImage: '/src/assets/images/shop_laundry_dryclean_1797859140865.jpg',
    ownerAvatar: '/src/assets/images/owner_sunita_laundry_1797859177565.jpg',
    backupShopSvg: '/defaults/shop-laundry.svg',
  },
  {
    shopName: 'Bright Minds Academy',
    category: 'Tutoring & Coaching',
    ownerDisplayName: 'Deepak Iyer',
    shopImage: '/src/assets/images/shop_tutoring_academy_1797859140918.jpg',
    ownerAvatar: '/src/assets/images/owner_deepak_tutor_1797859179162.jpg',
    backupShopSvg: '/defaults/shop-tutoring.svg',
  },
  {
    shopName: 'ClearView Opticals',
    category: 'Optical Shop',
    ownerDisplayName: 'Dr. Lakshmi Nair',
    shopImage: '/src/assets/images/shop_optical_eyewear_1797859140633.jpg',
    ownerAvatar: '/src/assets/images/owner_nair_optical_1797859177266.jpg',
    backupShopSvg: '/defaults/shop-optical.svg',
  },
  {
    shopName: 'Petal & Gift Corner',
    category: 'Florist & Gift Shop',
    ownerDisplayName: 'Pooja Kulkarni',
    shopImage: '/src/assets/images/shop_florist_gifts_1797859141158.jpg',
    ownerAvatar: '/src/assets/images/owner_pooja_florist_1797859178636.jpg',
    backupShopSvg: '/defaults/shop-florist.svg',
  },
];

export const SEED_MEDIA_BY_SHOP_NAME: Record<string, SeedShopMedia> = Object.fromEntries(
  SEED_SHOP_MEDIA.map((item) => [item.shopName, item])
);

/**
 * Category-grouped fallback shop photo pools for newly registered businesses
 * that do not upload a custom storefront photo.
 */
export const CATEGORY_SHOP_IMAGE_POOLS: Record<string, string[]> = {
  Electrician: [
    '/src/assets/images/shop_electrical_hardware_1797527270376.jpg',
    '/defaults/shop-default.svg',
  ],
  Plumber: ['/src/assets/images/shop_plumber_works_1797859120217.jpg', '/defaults/shop-plumber.svg'],
  Mechanic: [
    '/src/assets/images/shop_mechanic_auto_1797859119717.jpg',
    '/defaults/shop-mechanic.svg',
  ],
  Grocery: ['/src/assets/images/shop_grocery_mart_1797859120806.jpg', '/defaults/shop-grocery.svg'],
  'Bakery & Cafe': [
    '/src/assets/images/shop_bakery_cafe_1797527269109.jpg',
    '/defaults/shop-default.svg',
  ],
  Pharmacy: [
    '/src/assets/images/shop_pharmacy_wellness_1797527270171.jpg',
    '/defaults/shop-default.svg',
  ],
  'Salon & Grooming': [
    '/src/assets/images/shop_mens_salon_1797859120800.jpg',
    '/defaults/shop-salon.svg',
  ],
  'Mobile & Computer Repair': [
    '/src/assets/images/shop_tech_repair_1797527269733.jpg',
    '/defaults/shop-default.svg',
  ],
  'Tailor & Boutique': [
    '/src/assets/images/shop_tailor_boutique_1797859120385.jpg',
    '/defaults/shop-tailor.svg',
  ],
  'Stationery & Xerox': [
    '/src/assets/images/shop_stationery_books_1797859120624.jpg',
    '/defaults/shop-stationery.svg',
  ],
  'Hardware & Paints': [
    '/src/assets/images/shop_hardware_paints_1797859139304.jpg',
    '/defaults/shop-default.svg',
  ],
  'Laundry & Dry Cleaning': [
    '/src/assets/images/shop_laundry_dryclean_1797859140865.jpg',
    '/defaults/shop-laundry.svg',
  ],
  'Tutoring & Coaching': [
    '/src/assets/images/shop_tutoring_academy_1797859140918.jpg',
    '/defaults/shop-tutoring.svg',
  ],
  'Optical Shop': [
    '/src/assets/images/shop_optical_eyewear_1797859140633.jpg',
    '/defaults/shop-optical.svg',
  ],
  'Florist & Gift Shop': [
    '/src/assets/images/shop_florist_gifts_1797859141158.jpg',
    '/defaults/shop-florist.svg',
  ],
};

/**
 * General fallback pool of all unique high-res shop images (strictly separate from owner avatars).
 */
export const ALL_SHOP_FALLBACK_IMAGES: string[] = [
  '/src/assets/images/hero_local_marketplace_1797518501672.jpg',
  ...SEED_SHOP_MEDIA.map((item) => item.shopImage),
];

/**
 * Diverse pool of unique realistic Indian owner portraits (men & women of varied ages).
 * Strictly separate from shop cover photos.
 */
export const OWNER_AVATAR_POOL: string[] = SEED_SHOP_MEDIA.map((item) => item.ownerAvatar);

/**
 * Picks a distinct category-matched fallback shop photo that avoids repeating URLs already in use.
 */
export function pickFallbackShopImage(category: string, existingUrls: string[] = []): string {
  const used = new Set(existingUrls);
  const categoryPool = CATEGORY_SHOP_IMAGE_POOLS[category] ?? [];

  for (const candidate of categoryPool) {
    if (!used.has(candidate)) {
      return candidate;
    }
  }

  for (const candidate of ALL_SHOP_FALLBACK_IMAGES) {
    if (!used.has(candidate)) {
      return candidate;
    }
  }

  // Fallback to category SVG backup or rotate through category pool deterministically
  return categoryPool[existingUrls.length % categoryPool.length] || '/defaults/shop-default.svg';
}

/**
 * Picks a backup SVG storefront image matching the business category if a photo fails to load.
 */
export function getCategoryBackupSvg(category: string): string {
  const match = SEED_SHOP_MEDIA.find((item) => item.category === category);
  return match?.backupShopSvg || '/defaults/shop-default.svg';
}

/**
 * Picks a distinct owner portrait from the diverse men & women pool,
 * prioritizing portraits not currently used by existing listings.
 */
export function pickFallbackOwnerAvatar(existingAvatars: string[] = [], seedIndex = 0): string {
  const used = new Set(existingAvatars);
  for (const candidate of OWNER_AVATAR_POOL) {
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  const idx = Math.abs(seedIndex) % OWNER_AVATAR_POOL.length;
  return OWNER_AVATAR_POOL[idx];
}

/**
 * Builds crisp 1–2 letter initials from a person's name (e.g. "Rajesh Kulkarni" -> "RK").
 */
export function getOwnerInitials(name?: string): string {
  const clean = (name || 'Local Owner')
    .replace(/^(Dr|Mr|Mrs|Ms)\.?\s+/i, '')
    .trim();
  if (!clean) return 'LO';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
