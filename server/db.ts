import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './auth.ts';
import { SEED_MEDIA_BY_SHOP_NAME, SEED_SHOP_MEDIA } from '../src/data/mediaCatalog.ts';
import {
  SEED_DEMO_HOURS,
  SEED_DEMO_HOURS_BY_SHOP_NAME,
} from '../src/data/seedDemoHours.ts';

let dbInstance: DatabaseSync | null = null;

const DEFAULT_OWNER_AVATAR = '/src/assets/images/owner_avatar_default_1797527271024.jpg';

/**
 * Initializes and returns the singleton SQLite database connection (marketplace.db).
 * Creates users, businesses, bookings, and reviews tables and seeds 15 diverse shops + reviews on first run.
 */
export function getDb(): DatabaseSync {
  if (dbInstance) {
    return dbInstance;
  }

  const dbPath = path.resolve(process.cwd(), 'marketplace.db');
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');

  // Create relational schema matching project requirements
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('customer', 'owner')),
      profile_image TEXT NOT NULL DEFAULT '${DEFAULT_OWNER_AVATAR}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS businesses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      area TEXT NOT NULL,
      phone TEXT NOT NULL,
      description TEXT NOT NULL,
      open_time TEXT NOT NULL DEFAULT '09:30',
      close_time TEXT NOT NULL DEFAULT '18:00',
      shop_image TEXT NOT NULL DEFAULT '/defaults/shop-default.svg',
      owner_profile_image TEXT NOT NULL DEFAULT '${DEFAULT_OWNER_AVATAR}',
      owner_display_name TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      business_id INTEGER NOT NULL,
      customer_id INTEGER NOT NULL,
      customer_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      preferred_date TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Accepted', 'Completed')),
      created_at TEXT NOT NULL,
      FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE,
      FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      business_id INTEGER NOT NULL,
      customer_id INTEGER NOT NULL,
      customer_name TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE,
      FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      booking_id INTEGER,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS favorites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      business_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, business_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE
    );
  `);

  dbInstance = db;
  ensureOwnerDisplayNameColumn(db);
  seedInitialData(db);
  migrateSeedShopMedia(db);
  migrateSeedShopHours(db);
  return dbInstance;
}

/**
 * Adds owner_display_name column to pre-existing SQLite databases safely.
 */
function ensureOwnerDisplayNameColumn(db: DatabaseSync): void {
  const columns = db.prepare('PRAGMA table_info(businesses)').all() as Array<{ name: string }>;
  const hasColumn = columns.some((col) => col.name === 'owner_display_name');
  if (!hasColumn) {
    db.exec('ALTER TABLE businesses ADD COLUMN owner_display_name TEXT;');
  }
}

/**
 * Idempotently upgrades existing seeded shops in marketplace.db so every shop has
 * its own unique high-res storefront photo, unique owner portrait, and distinct owner display name.
 */
function migrateSeedShopMedia(db: DatabaseSync): void {
  const updateStmt = db.prepare(`
    UPDATE businesses
    SET shop_image = ?, owner_profile_image = ?, owner_display_name = ?
    WHERE name = ?
      AND (
        owner_profile_image = ?
        OR owner_display_name IS NULL
        OR owner_display_name = ''
        OR shop_image LIKE '/defaults/%'
        OR (name = 'BuildRight Hardware' AND shop_image = '/src/assets/images/shop_electrical_hardware_1797527270376.jpg')
      )
  `);

  for (const media of SEED_SHOP_MEDIA) {
    updateStmt.run(
      media.shopImage,
      media.ownerAvatar,
      media.ownerDisplayName,
      media.shopName,
      DEFAULT_OWNER_AVATAR
    );
  }
}

/**
 * Idempotently upgrades existing demo shops still carrying legacy default hours
 * to realistic, category-matched IST hours without overwriting owner-customized hours.
 */
function migrateSeedShopHours(db: DatabaseSync): void {
  const updateHoursStmt = db.prepare(`
    UPDATE businesses
    SET open_time = ?, close_time = ?
    WHERE name = ?
      AND open_time = ?
      AND close_time = ?
  `);

  for (const spec of SEED_DEMO_HOURS) {
    if (
      spec.open_time === spec.legacyOpenTime &&
      spec.close_time === spec.legacyCloseTime
    ) {
      continue;
    }
    updateHoursStmt.run(
      spec.open_time,
      spec.close_time,
      spec.shopName,
      spec.legacyOpenTime,
      spec.legacyCloseTime
    );
  }
}

function ensureUser(
  db: DatabaseSync,
  name: string,
  email: string,
  password: string,
  role: 'customer' | 'owner',
  profileImage: string,
  createdAt: string
): number {
  const existing = db
    .prepare('SELECT id FROM users WHERE email = ?')
    .get(email) as { id: number } | undefined;

  if (existing) {
    return existing.id;
  }

  const inserted = db
    .prepare(
      'INSERT INTO users (name, email, password_hash, role, profile_image, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run(name, email, hashPassword(password), role, profileImage, createdAt);

  return Number(inserted.lastInsertRowid);
}

/**
 * Seeds sample users, 15 realistic local businesses with images & varied IST hours, and sample reviews.
 */
function seedInitialData(db: DatabaseSync): void {
  const businessCountRow = db.prepare('SELECT COUNT(*) AS count FROM businesses').get() as
    | { count: number }
    | undefined;

  if (businessCountRow && businessCountRow.count > 0) {
    return;
  }

  const nowIso = new Date().toISOString();

  // Seed demo owner and customer accounts for immediate exploration
  const ownerId = ensureUser(
    db,
    'Rajesh Kulkarni',
    'owner@localmarket.in',
    'owner123',
    'owner',
    DEFAULT_OWNER_AVATAR,
    nowIso
  );
  const ananyaId = ensureUser(
    db,
    'Ananya Verma',
    'customer@localmarket.in',
    'customer123',
    'customer',
    DEFAULT_OWNER_AVATAR,
    nowIso
  );
  const rohanId = ensureUser(
    db,
    'Rohan Deshmukh',
    'rohan@localmarket.in',
    'customer123',
    'customer',
    DEFAULT_OWNER_AVATAR,
    nowIso
  );
  const snehaId = ensureUser(
    db,
    'Sneha Iyer',
    'sneha@localmarket.in',
    'customer123',
    'customer',
    DEFAULT_OWNER_AVATAR,
    nowIso
  );

  // Realistic, varied category-based IST hours (shared with src/data/seedDemoHours.ts).
  // No hardcoded Open/Closed status is stored—every shop is evaluated dynamically in IST.
  const seedBusinesses = [
    {
      name: 'Shree Ganesh Electricals',
      category: 'Electrician',
      area: 'Indiranagar, Bengaluru',
      phone: '+91 98450 11234',
      description:
        'Trusted home and shop wiring specialists for MCB board repairs, ceiling fan fitting, inverter backup setup, and short-circuit troubleshooting.',
      open_time: '09:00',
      close_time: '19:30',
      shop_image: '/src/assets/images/shop_electrical_hardware_1797527270376.jpg',
    },
    {
      name: 'QuickFix Plumbing Works',
      category: 'Plumber',
      area: 'Kothrud, Pune',
      phone: '+91 98220 44519',
      description:
        'Fast doorstep leak repair, bathroom tap and sanitary fittings, concealed pipe installation, and overhead water tank cleaning.',
      open_time: '08:30',
      close_time: '19:00',
      shop_image: '/defaults/shop-plumber.svg',
    },
    {
      name: 'Highway Auto Care',
      category: 'Mechanic',
      area: 'Sector 17, Chandigarh',
      phone: '+91 98140 77890',
      description:
        'Complete two-wheeler and car servicing, tubeless puncture repair, engine oil change, brake pad replacement, and battery checkups.',
      open_time: '09:00',
      close_time: '19:30',
      shop_image: '/defaults/shop-mechanic.svg',
    },
    {
      name: 'Narmada Fresh Mart',
      category: 'Grocery',
      area: 'Bandra West, Mumbai',
      phone: '+91 98201 33482',
      description:
        'Daily household essentials, unpolished grains, farm-fresh seasonal vegetables, dairy products, and prompt neighborhood home delivery.',
      open_time: '08:00',
      close_time: '22:00',
      shop_image: '/defaults/shop-grocery.svg',
    },
    {
      name: 'Crown Bakers & Sweets',
      category: 'Bakery & Cafe',
      area: 'Civil Lines, Jaipur',
      phone: '+91 98290 55120',
      description:
        'Warm morning bread loaves, custom eggless birthday cakes, savory puffs, mithai boxes, and freshly brewed filter coffee.',
      open_time: '07:00',
      close_time: '21:30',
      shop_image: '/src/assets/images/shop_bakery_cafe_1797527269109.jpg',
    },
    {
      name: 'Wellness Care Medicals',
      category: 'Pharmacy',
      area: 'Salt Lake, Kolkata',
      phone: '+91 98300 67211',
      description:
        'Licensed chemist stocking prescription medicines, first-aid kits, blood pressure monitors, glucometer strips, and baby care essentials.',
      open_time: '08:00',
      close_time: '23:30',
      shop_image: '/src/assets/images/shop_pharmacy_wellness_1797527270171.jpg',
    },
    {
      name: "Style Hub Men's Salon",
      category: 'Salon & Grooming',
      area: 'Gomti Nagar, Lucknow',
      phone: '+91 99350 88104',
      description:
        'Hygienic neighborhood grooming studio offering precision haircuts, beard trimming, charcoal facials, and relaxing head massages.',
      open_time: '10:00',
      close_time: '21:00',
      shop_image: '/defaults/shop-salon.svg',
    },
    {
      name: 'TechZone Repair Studio',
      category: 'Mobile & Computer Repair',
      area: 'Ameerpet, Hyderabad',
      phone: '+91 98490 21987',
      description:
        'Same-day smartphone screen replacement, laptop SSD/RAM upgrades, OS and software setup, and original charging accessories.',
      open_time: '10:00',
      close_time: '20:30',
      shop_image: '/src/assets/images/shop_tech_repair_1797527269733.jpg',
    },
    {
      name: 'Classic Stitch Tailors',
      category: 'Tailor & Boutique',
      area: 'Lajpat Nagar, New Delhi',
      phone: '+91 98110 43290',
      description:
        'Bespoke formal shirts, trousers, ethnic kurta sets, blouse fitting, and quick garment alterations with clean finishing.',
      open_time: '10:30',
      close_time: '21:00',
      shop_image: '/defaults/shop-tailor.svg',
    },
    {
      name: 'Student Point Stationery',
      category: 'Stationery & Xerox',
      area: 'Shivajinagar, Pune',
      phone: '+91 97650 31044',
      description:
        'Notebooks, engineering drawing sheets, high-speed color printouts, spiral binding, lamination, and college project supplies.',
      open_time: '10:00',
      close_time: '20:00',
      shop_image: '/defaults/shop-stationery.svg',
    },
    {
      name: 'BuildRight Hardware',
      category: 'Hardware & Paints',
      area: 'Vastrapur, Ahmedabad',
      phone: '+91 98250 74123',
      description:
        'Quality hand tools, interior and exterior wall paints, branded door locks, adhesives, and everyday home improvement fittings.',
      open_time: '09:00',
      close_time: '19:30',
      shop_image: '/src/assets/images/shop_electrical_hardware_1797527270376.jpg',
    },
    {
      name: 'Sparkle Wash & Iron',
      category: 'Laundry & Dry Cleaning',
      area: 'Jayanagar, Bengaluru',
      phone: '+91 98455 90812',
      description:
        'Gentle dry cleaning for silk sarees and suits, crisp steam ironing, stain removal, and scheduled doorstep pickup and drop.',
      open_time: '08:00',
      close_time: '20:30',
      shop_image: '/defaults/shop-laundry.svg',
    },
    {
      name: 'Bright Minds Academy',
      category: 'Tutoring & Coaching',
      area: 'Adyar, Chennai',
      phone: '+91 98401 66215',
      description:
        'Focused small-batch tuition for school and junior college students in Mathematics, Physics, Chemistry, and Computer Science.',
      open_time: '15:00',
      close_time: '20:30',
      shop_image: '/defaults/shop-tutoring.svg',
    },
    {
      name: 'ClearView Opticals',
      category: 'Optical Shop',
      area: 'MG Road, Kochi',
      phone: '+91 98470 15678',
      description:
        'Computerized eye testing, blue-light prescription glasses, lightweight frames, contact lenses, and UV-protected sunglasses.',
      open_time: '10:00',
      close_time: '20:00',
      shop_image: '/defaults/shop-optical.svg',
    },
    {
      name: 'Petal & Gift Corner',
      category: 'Florist & Gift Shop',
      area: 'Koregaon Park, Pune',
      phone: '+91 98230 89451',
      description:
        'Fresh rose and lily bouquets, festival floral decorations, indoor lucky bamboo plants, and personalized birthday gift hampers.',
      open_time: '09:00',
      close_time: '21:00',
      shop_image: '/defaults/shop-florist.svg',
    },
  ];

  const insertBiz = db.prepare(`
    INSERT INTO businesses (
      owner_id, name, category, area, phone, description, open_time, close_time, shop_image, owner_profile_image, owner_display_name, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const businessIdsByName = new Map<string, number>();

  for (const biz of seedBusinesses) {
    const uniqueMedia = SEED_MEDIA_BY_SHOP_NAME[biz.name];
    const hourSpec = SEED_DEMO_HOURS_BY_SHOP_NAME[biz.name];
    const res = insertBiz.run(
      ownerId,
      biz.name,
      biz.category,
      biz.area,
      biz.phone,
      biz.description,
      hourSpec?.open_time ?? biz.open_time,
      hourSpec?.close_time ?? biz.close_time,
      uniqueMedia?.shopImage ?? biz.shop_image,
      uniqueMedia?.ownerAvatar ?? DEFAULT_OWNER_AVATAR,
      uniqueMedia?.ownerDisplayName ?? 'Rajesh Kulkarni',
      nowIso
    );
    businessIdsByName.set(biz.name, Number(res.lastInsertRowid));
  }

  // Seed 1-2 realistic 4-star and 5-star customer reviews across the demo shops
  const seedReviews: Array<{
    businessName: string;
    customerId: number;
    customerName: string;
    rating: number;
    comment: string;
    daysAgo: number;
  }> = [
    {
      businessName: 'Shree Ganesh Electricals',
      customerId: ananyaId,
      customerName: 'Ananya Verma',
      rating: 5,
      comment: 'Fixed our inverter wiring and replaced two faulty MCB switches within an hour. Very neat work.',
      daysAgo: 6,
    },
    {
      businessName: 'Shree Ganesh Electricals',
      customerId: rohanId,
      customerName: 'Rohan Deshmukh',
      rating: 4,
      comment: 'Punctual electrician and transparent pricing for ceiling fan installation.',
      daysAgo: 3,
    },
    {
      businessName: 'QuickFix Plumbing Works',
      customerId: snehaId,
      customerName: 'Sneha Iyer',
      rating: 5,
      comment: 'Stopped a persistent kitchen sink leak quickly without breaking any tiles.',
      daysAgo: 5,
    },
    {
      businessName: 'Highway Auto Care',
      customerId: rohanId,
      customerName: 'Rohan Deshmukh',
      rating: 5,
      comment: 'Got my scooter serviced and oil changed in 45 minutes. Runs super smooth now.',
      daysAgo: 8,
    },
    {
      businessName: 'Highway Auto Care',
      customerId: ananyaId,
      customerName: 'Ananya Verma',
      rating: 4,
      comment: 'Honest advice on brake pads and reasonable service charges.',
      daysAgo: 2,
    },
    {
      businessName: 'Narmada Fresh Mart',
      customerId: snehaId,
      customerName: 'Sneha Iyer',
      rating: 5,
      comment: 'Always fresh vegetables and same-evening home delivery even for small grocery lists.',
      daysAgo: 4,
    },
    {
      businessName: 'Crown Bakers & Sweets',
      customerId: ananyaId,
      customerName: 'Ananya Verma',
      rating: 5,
      comment: 'Ordered an eggless chocolate truffle birthday cake—soft sponge and ready right on time.',
      daysAgo: 7,
    },
    {
      businessName: 'Crown Bakers & Sweets',
      customerId: snehaId,
      customerName: 'Sneha Iyer',
      rating: 4,
      comment: 'Fresh multigrain bread every morning and great filter coffee.',
      daysAgo: 1,
    },
    {
      businessName: 'Wellness Care Medicals',
      customerId: rohanId,
      customerName: 'Rohan Deshmukh',
      rating: 5,
      comment: 'Open early in the morning and stocks almost all prescribed medicines.',
      daysAgo: 9,
    },
    {
      businessName: "Style Hub Men's Salon",
      customerId: rohanId,
      customerName: 'Rohan Deshmukh',
      rating: 4,
      comment: 'Clean tools, polite staff, and zero waiting time when you book a slot.',
      daysAgo: 4,
    },
    {
      businessName: 'TechZone Repair Studio',
      customerId: ananyaId,
      customerName: 'Ananya Verma',
      rating: 5,
      comment: 'Replaced my cracked phone display in two hours with genuine parts and warranty.',
      daysAgo: 5,
    },
    {
      businessName: 'TechZone Repair Studio',
      customerId: snehaId,
      customerName: 'Sneha Iyer',
      rating: 5,
      comment: 'Upgraded my college laptop to an SSD and backed up all files safely.',
      daysAgo: 2,
    },
    {
      businessName: 'Classic Stitch Tailors',
      customerId: snehaId,
      customerName: 'Sneha Iyer',
      rating: 4,
      comment: 'Perfect fitting on formal trousers and timely alteration delivery.',
      daysAgo: 6,
    },
    {
      businessName: 'Student Point Stationery',
      customerId: rohanId,
      customerName: 'Rohan Deshmukh',
      rating: 5,
      comment: 'Best place near college for clean spiral binding and urgent color project printouts.',
      daysAgo: 3,
    },
    {
      businessName: 'BuildRight Hardware',
      customerId: ananyaId,
      customerName: 'Ananya Verma',
      rating: 4,
      comment: 'Wide selection of wall paint shades and sturdy door locks at fair rates.',
      daysAgo: 10,
    },
    {
      businessName: 'Sparkle Wash & Iron',
      customerId: snehaId,
      customerName: 'Sneha Iyer',
      rating: 5,
      comment: 'Returned my dry-cleaned blazer spotless and neatly pressed with doorstep pickup.',
      daysAgo: 4,
    },
    {
      businessName: 'Bright Minds Academy',
      customerId: ananyaId,
      customerName: 'Ananya Verma',
      rating: 5,
      comment: 'Small batch sizes make it easy to ask doubts. Great improvement in calculus scores.',
      daysAgo: 7,
    },
    {
      businessName: 'ClearView Opticals',
      customerId: rohanId,
      customerName: 'Rohan Deshmukh',
      rating: 4,
      comment: 'Thorough eye checkup and lightweight blue-cut frames delivered in two days.',
      daysAgo: 5,
    },
    {
      businessName: 'Petal & Gift Corner',
      customerId: snehaId,
      customerName: 'Sneha Iyer',
      rating: 5,
      comment: 'Beautiful fresh lily bouquet arranged with a handwritten card for our anniversary.',
      daysAgo: 2,
    },
  ];

  const insertReview = db.prepare(`
    INSERT INTO reviews (business_id, customer_id, customer_name, rating, comment, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  for (const rev of seedReviews) {
    const bizId = businessIdsByName.get(rev.businessName);
    if (!bizId) continue;
    const createdDate = new Date(Date.now() - rev.daysAgo * 86_400_000).toISOString();
    insertReview.run(bizId, rev.customerId, rev.customerName, rev.rating, rev.comment, createdDate);
  }
}
