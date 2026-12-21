import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { getDb } from './server/db.ts';
import {
  createAuthToken,
  hashPassword,
  requireAuth,
  requireRole,
  verifyPassword,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { sendBookingCreatedEmail, sendBookingStatusEmail } from './server/email.ts';
import { isBusinessOpenInIst } from './src/utils/timeIst.ts';
import {
  pickFallbackOwnerAvatar,
  pickFallbackShopImage,
} from './src/data/mediaCatalog.ts';
import {
  type AuthUser,
  type BookingStatus,
  type Business,
  type UserRole,
} from './src/types/marketplace.ts';

const DEFAULT_OWNER_AVATAR = '/src/assets/images/owner_avatar_default_1797527271024.jpg';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const TIME_24H_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_BOOKING_STATUSES: BookingStatus[] = ['Pending', 'Accepted', 'Completed'];

// Ensure local /uploads directory exists for Multer image uploads
const uploadsDir = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

// Configure Multer with safe randomized filenames and image MIME/extension allowlist
const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (_req, file, cb) => {
    const ext = ALLOWED_MIME_TO_EXT[file.mimetype] || '.jpg';
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB max per image
    files: 2,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TO_EXT[file.mimetype]) {
      cb(new Error('Only JPG, PNG, WebP, or GIF image files are allowed.'));
      return;
    }
    cb(null, true);
  },
});

/**
 * Middleware wrapper allowing both multipart/form-data (with Multer files)
 * and standard application/json payloads while returning clean 400 JSON errors.
 */
function handleBusinessImageUpload(req: Request, res: Response, next: NextFunction): void {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.includes('multipart/form-data')) {
    next();
    return;
  }

  const uploader = upload.fields([
    { name: 'shop_image', maxCount: 1 },
    { name: 'owner_profile_image', maxCount: 1 },
  ]);

  uploader(req, res, (err: unknown) => {
    if (err) {
      const message =
        err instanceof Error ? err.message : 'Invalid file upload. Please check image format and size.';
      res.status(400).json({ error: message });
      return;
    }
    next();
  });
}

const BUSINESS_WITH_RATINGS_SELECT = `
  SELECT
    b.*,
    COALESCE(NULLIF(b.owner_display_name, ''), u.name) AS owner_name,
    ROUND(AVG(r.rating), 1) AS average_rating,
    COUNT(r.id) AS review_count
  FROM businesses b
  JOIN users u ON b.owner_id = u.id
  LEFT JOIN reviews r ON r.business_id = b.id
`;

function isNonEmptyString(value: unknown, maxLength = 500): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= maxLength;
}

async function startServer() {
  // Initialize SQLite database and seed initial data on startup
  const db = getDb();

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Serve uploaded shop and owner profile images statically
  app.use('/uploads', express.static(uploadsDir));

  // =========================================================================
  // 1. AUTHENTICATION ROUTES
  // =========================================================================

  /**
   * POST /api/auth/register
   * Registers a new customer or business owner account and returns a Bearer token.
   */
  app.post('/api/auth/register', (req, res) => {
    const { name, email, password, role } = req.body ?? {};

    if (!isNonEmptyString(name, 100)) {
      res.status(400).json({ error: 'Full name is required (max 100 characters).' });
      return;
    }
    if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim().toLowerCase())) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
      return;
    }
    const validRole: UserRole | null = role === 'customer' || role === 'owner' ? role : null;
    if (!validRole) {
      res.status(400).json({ error: 'Role must be either "customer" or "owner".' });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(normalizedEmail) as { id: number } | undefined;

    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const passwordHash = hashPassword(password);
    const createdAt = new Date().toISOString();

    const result = db
      .prepare(
        'INSERT INTO users (name, email, password_hash, role, profile_image, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(
        name.trim(),
        normalizedEmail,
        passwordHash,
        validRole,
        DEFAULT_OWNER_AVATAR,
        createdAt
      );

    const user: AuthUser = {
      id: Number(result.lastInsertRowid),
      name: name.trim(),
      email: normalizedEmail,
      role: validRole,
      profile_image: DEFAULT_OWNER_AVATAR,
    };

    const token = createAuthToken(user);
    res.status(201).json({ token, user });
  });

  /**
   * POST /api/auth/login
   * Authenticates an existing user and returns a Bearer token.
   */
  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const row = db
      .prepare('SELECT id, name, email, password_hash, role, profile_image FROM users WHERE email = ?')
      .get(normalizedEmail) as
      | {
          id: number;
          name: string;
          email: string;
          password_hash: string;
          role: UserRole;
          profile_image: string;
        }
      | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const user: AuthUser = {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
      profile_image: row.profile_image,
    };
    const token = createAuthToken(user);
    res.json({ token, user });
  });

  /**
   * GET /api/auth/me
   * Returns the authenticated user associated with the Bearer token.
   */
  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  // =========================================================================
  // 2. BUSINESS LISTING ROUTES
  // =========================================================================

  /**
   * GET /api/businesses
   * Public listing route supporting ?search=, ?category=, and ?openNow=true filters.
   * Returns businesses with aggregated star ratings and review counts.
   */
  app.get('/api/businesses', (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const openNow = req.query.openNow === 'true' || req.query.openNow === '1';

    let sql = `${BUSINESS_WITH_RATINGS_SELECT} WHERE 1 = 1`;
    const params: string[] = [];

    if (search.length > 0) {
      sql += ` AND (LOWER(b.name) LIKE ? OR LOWER(b.description) LIKE ? OR LOWER(b.area) LIKE ? OR LOWER(b.category) LIKE ?)`;
      const pattern = `%${search.toLowerCase()}%`;
      params.push(pattern, pattern, pattern, pattern);
    }

    if (category.length > 0 && category !== 'All') {
      sql += ` AND b.category = ?`;
      params.push(category);
    }

    sql += ` GROUP BY b.id ORDER BY b.id ASC`;

    let businesses = db.prepare(sql).all(...params) as unknown as Business[];

    if (openNow) {
      const now = new Date();
      businesses = businesses.filter((biz) =>
        isBusinessOpenInIst(biz.open_time, biz.close_time, now)
      );
    }

    res.json({ businesses });
  });

  /**
   * GET /api/businesses/mine
   * Owner-only route returning businesses created by the authenticated owner.
   */
  app.get(
    '/api/businesses/mine',
    requireAuth,
    requireRole('owner'),
    (req: AuthenticatedRequest, res) => {
      const businesses = db
        .prepare(
          `${BUSINESS_WITH_RATINGS_SELECT}
           WHERE b.owner_id = ?
           GROUP BY b.id
           ORDER BY b.id DESC`
        )
        .all(req.user!.id);

      res.json({ businesses });
    }
  );

  /**
   * GET /api/businesses/suggest?q=<query>
   * Lightweight autocomplete endpoint returning matching categories and top 8 shops.
   */
  app.get('/api/businesses/suggest', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length === 0) {
      res.json({ categories: [], shops: [] });
      return;
    }

    const pattern = `%${q.toLowerCase()}%`;

    const categoryRows = db
      .prepare(
        `SELECT DISTINCT category
         FROM businesses
         WHERE LOWER(category) LIKE ?
         ORDER BY category ASC
         LIMIT 4`
      )
      .all(pattern) as Array<{ category: string }>;

    const shops = db
      .prepare(
        `SELECT id, name, category, area, open_time, close_time
         FROM businesses
         WHERE LOWER(name) LIKE ?
            OR LOWER(category) LIKE ?
            OR LOWER(description) LIKE ?
            OR LOWER(area) LIKE ?
         ORDER BY
           CASE
             WHEN LOWER(name) LIKE ? THEN 0
             WHEN LOWER(category) LIKE ? THEN 1
             ELSE 2
           END,
           name ASC
         LIMIT 8`
      )
      .all(pattern, pattern, pattern, pattern, `${q.toLowerCase()}%`, `${q.toLowerCase()}%`);

    res.json({
      categories: categoryRows.map((r) => r.category),
      shops,
    });
  });

  /**
   * GET /api/businesses/:id
   * Public route returning details for a single business by ID.
   */
  app.get('/api/businesses/:id', (req, res) => {
    const businessId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(businessId) || businessId <= 0) {
      res.status(400).json({ error: 'Invalid business ID.' });
      return;
    }

    const business = db
      .prepare(`${BUSINESS_WITH_RATINGS_SELECT} WHERE b.id = ? GROUP BY b.id`)
      .get(businessId);

    if (!business) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }

    res.json({ business });
  });

  /**
   * POST /api/businesses
   * Owner-only route to create a new business/service listing with optional Multer image uploads.
   */
  app.post(
    '/api/businesses',
    requireAuth,
    requireRole('owner'),
    handleBusinessImageUpload,
    (req: AuthenticatedRequest, res) => {
      const { name, category, area, phone, description, open_time, close_time } = req.body ?? {};

      if (!isNonEmptyString(name, 120)) {
        res.status(400).json({ error: 'Business name is required (max 120 characters).' });
        return;
      }
      if (!isNonEmptyString(category, 60)) {
        res.status(400).json({ error: 'Category is required.' });
        return;
      }
      if (!isNonEmptyString(area, 120)) {
        res.status(400).json({ error: 'Location / Area is required.' });
        return;
      }
      if (!isNonEmptyString(phone, 30)) {
        res.status(400).json({ error: 'Contact phone number is required.' });
        return;
      }
      if (!isNonEmptyString(description, 600)) {
        res.status(400).json({ error: 'Service description is required (max 600 characters).' });
        return;
      }

      const openTime =
        typeof open_time === 'string' && TIME_24H_REGEX.test(open_time.trim())
          ? open_time.trim()
          : '09:30';
      const closeTime =
        typeof close_time === 'string' && TIME_24H_REGEX.test(close_time.trim())
          ? close_time.trim()
          : '18:00';

      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const uploadedShopFile = files?.shop_image?.[0];
      const uploadedOwnerFile = files?.owner_profile_image?.[0];

      const existingMediaRows = db
        .prepare('SELECT shop_image, owner_profile_image FROM businesses')
        .all() as Array<{ shop_image: string; owner_profile_image: string }>;

      const shopImagePath = uploadedShopFile
        ? `/uploads/${uploadedShopFile.filename}`
        : pickFallbackShopImage(
            category.trim(),
            existingMediaRows.map((r) => r.shop_image)
          );
      const ownerAvatarPath = uploadedOwnerFile
        ? `/uploads/${uploadedOwnerFile.filename}`
        : pickFallbackOwnerAvatar(
            existingMediaRows.map((r) => r.owner_profile_image),
            existingMediaRows.length
          );

      // Sync owner's latest profile image to the users table if a new avatar was uploaded
      if (uploadedOwnerFile) {
        db.prepare('UPDATE users SET profile_image = ? WHERE id = ?').run(
          ownerAvatarPath,
          req.user!.id
        );
      }

      const createdAt = new Date().toISOString();
      const result = db
        .prepare(
          `INSERT INTO businesses (
            owner_id, name, category, area, phone, description, open_time, close_time, shop_image, owner_profile_image, owner_display_name, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          req.user!.id,
          name.trim(),
          category.trim(),
          area.trim(),
          phone.trim(),
          description.trim(),
          openTime,
          closeTime,
          shopImagePath,
          ownerAvatarPath,
          req.user!.name,
          createdAt
        );

      const created = db
        .prepare(`${BUSINESS_WITH_RATINGS_SELECT} WHERE b.id = ? GROUP BY b.id`)
        .get(Number(result.lastInsertRowid));

      res.status(201).json({ business: created });
    }
  );

  /**
   * PUT /api/businesses/:id
   * Owner-only route to update business details, IST operating hours, and optionally replace images.
   */
  app.put(
    '/api/businesses/:id',
    requireAuth,
    requireRole('owner'),
    handleBusinessImageUpload,
    (req: AuthenticatedRequest, res) => {
      const businessId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(businessId) || businessId <= 0) {
        res.status(400).json({ error: 'Invalid business ID.' });
        return;
      }

      const existing = db
        .prepare('SELECT id, owner_id, shop_image, owner_profile_image FROM businesses WHERE id = ?')
        .get(businessId) as
        | { id: number; owner_id: number; shop_image: string; owner_profile_image: string }
        | undefined;

      if (!existing) {
        res.status(404).json({ error: 'Business not found.' });
        return;
      }
      if (existing.owner_id !== req.user!.id) {
        res.status(403).json({ error: 'You can only edit businesses you own.' });
        return;
      }

      const { name, category, area, phone, description, open_time, close_time } = req.body ?? {};

      if (
        !isNonEmptyString(name, 120) ||
        !isNonEmptyString(category, 60) ||
        !isNonEmptyString(area, 120) ||
        !isNonEmptyString(phone, 30) ||
        !isNonEmptyString(description, 600)
      ) {
        res.status(400).json({ error: 'All business fields are required.' });
        return;
      }

      if (
        typeof open_time !== 'string' ||
        !TIME_24H_REGEX.test(open_time.trim()) ||
        typeof close_time !== 'string' ||
        !TIME_24H_REGEX.test(close_time.trim())
      ) {
        res.status(400).json({ error: 'Opening and closing times must use HH:MM 24-hour format.' });
        return;
      }

      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const uploadedShopFile = files?.shop_image?.[0];
      const uploadedOwnerFile = files?.owner_profile_image?.[0];

      const shopImagePath = uploadedShopFile
        ? `/uploads/${uploadedShopFile.filename}`
        : existing.shop_image;
      const ownerAvatarPath = uploadedOwnerFile
        ? `/uploads/${uploadedOwnerFile.filename}`
        : existing.owner_profile_image;

      if (uploadedOwnerFile) {
        db.prepare('UPDATE users SET profile_image = ? WHERE id = ?').run(
          ownerAvatarPath,
          req.user!.id
        );
      }

      db.prepare(
        `UPDATE businesses
         SET name = ?, category = ?, area = ?, phone = ?, description = ?,
             open_time = ?, close_time = ?, shop_image = ?, owner_profile_image = ?
         WHERE id = ? AND owner_id = ?`
      ).run(
        name.trim(),
        category.trim(),
        area.trim(),
        phone.trim(),
        description.trim(),
        open_time.trim(),
        close_time.trim(),
        shopImagePath,
        ownerAvatarPath,
        businessId,
        req.user!.id
      );

      const updated = db
        .prepare(`${BUSINESS_WITH_RATINGS_SELECT} WHERE b.id = ? GROUP BY b.id`)
        .get(businessId);

      res.json({ business: updated });
    }
  );

  /**
   * DELETE /api/businesses/:id
   * Owner-only route to delete a business listing (enforces ownership).
   */
  app.delete(
    '/api/businesses/:id',
    requireAuth,
    requireRole('owner'),
    (req: AuthenticatedRequest, res) => {
      const businessId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(businessId) || businessId <= 0) {
        res.status(400).json({ error: 'Invalid business ID.' });
        return;
      }

      const existing = db
        .prepare('SELECT id, owner_id FROM businesses WHERE id = ?')
        .get(businessId) as { id: number; owner_id: number } | undefined;

      if (!existing) {
        res.status(404).json({ error: 'Business not found.' });
        return;
      }
      if (existing.owner_id !== req.user!.id) {
        res.status(403).json({ error: 'You can only delete businesses you own.' });
        return;
      }

      db.prepare('DELETE FROM businesses WHERE id = ? AND owner_id = ?').run(
        businessId,
        req.user!.id
      );
      res.json({ deleted: true, id: businessId });
    }
  );

  // =========================================================================
  // 3. CUSTOMER REVIEWS ROUTES
  // =========================================================================

  /**
   * GET /api/businesses/:id/reviews
   * Returns all customer reviews for a given business, newest first.
   */
  app.get('/api/businesses/:id/reviews', (req, res) => {
    const businessId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(businessId) || businessId <= 0) {
      res.status(400).json({ error: 'Invalid business ID.' });
      return;
    }

    const reviews = db
      .prepare(
        `SELECT id, business_id, customer_id, customer_name, rating, comment, created_at
         FROM reviews
         WHERE business_id = ?
         ORDER BY id DESC`
      )
      .all(businessId);

    res.json({ reviews });
  });

  /**
   * POST /api/businesses/:id/reviews
   * Allows an authenticated customer to post a star rating (1–5) and review comment.
   */
  app.post(
    '/api/businesses/:id/reviews',
    requireAuth,
    requireRole('customer'),
    (req: AuthenticatedRequest, res) => {
      const businessId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(businessId) || businessId <= 0) {
        res.status(400).json({ error: 'Invalid business ID.' });
        return;
      }

      const business = db
        .prepare('SELECT id FROM businesses WHERE id = ?')
        .get(businessId) as { id: number } | undefined;

      if (!business) {
        res.status(404).json({ error: 'Business not found.' });
        return;
      }

      const { rating, comment } = req.body ?? {};
      const numericRating = Number(rating);
      if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
        res.status(400).json({ error: 'Rating must be a whole number from 1 to 5.' });
        return;
      }
      if (!isNonEmptyString(comment, 400)) {
        res.status(400).json({ error: 'Please write a short review comment (max 400 characters).' });
        return;
      }

      const createdAt = new Date().toISOString();
      const result = db
        .prepare(
          `INSERT INTO reviews (business_id, customer_id, customer_name, rating, comment, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(
          businessId,
          req.user!.id,
          req.user!.name,
          numericRating,
          comment.trim(),
          createdAt
        );

      const createdReview = db
        .prepare('SELECT * FROM reviews WHERE id = ?')
        .get(Number(result.lastInsertRowid));

      const stats = db
        .prepare(
          'SELECT ROUND(AVG(rating), 1) AS average_rating, COUNT(id) AS review_count FROM reviews WHERE business_id = ?'
        )
        .get(businessId) as { average_rating: number | null; review_count: number };

      res.status(201).json({
        review: createdReview,
        average_rating: stats.average_rating,
        review_count: stats.review_count,
      });
    }
  );

  // =========================================================================
  // 4. SERVICE BOOKING / REQUEST ROUTES
  // =========================================================================

  /**
   * POST /api/bookings
   * Submits a service booking/inquiry from an authenticated customer.
   */
  app.post(
    '/api/bookings',
    requireAuth,
    requireRole('customer'),
    (req: AuthenticatedRequest, res) => {
      const { business_id, customer_name, phone, preferred_date, message } = req.body ?? {};

      const businessId = Number(business_id);
      if (!Number.isInteger(businessId) || businessId <= 0) {
        res.status(400).json({ error: 'Valid business ID is required.' });
        return;
      }

      const business = db
        .prepare('SELECT id, name, owner_id FROM businesses WHERE id = ?')
        .get(businessId) as { id: number; name: string; owner_id: number } | undefined;

      if (!business) {
        res.status(404).json({ error: 'Selected business does not exist.' });
        return;
      }

      if (!isNonEmptyString(customer_name, 100)) {
        res.status(400).json({ error: 'Your name is required.' });
        return;
      }
      if (!isNonEmptyString(phone, 30)) {
        res.status(400).json({ error: 'Contact phone number is required.' });
        return;
      }
      if (!isNonEmptyString(preferred_date, 100)) {
        res.status(400).json({ error: 'Preferred date and time is required.' });
        return;
      }
      if (!isNonEmptyString(message, 600)) {
        res.status(400).json({ error: 'Please include a short message describing your request.' });
        return;
      }

      const createdAt = new Date().toISOString();
      const result = db
        .prepare(
          `INSERT INTO bookings (
            business_id, customer_id, customer_name, phone, preferred_date, message, status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, 'Pending', ?)`
        )
        .run(
          businessId,
          req.user!.id,
          customer_name.trim(),
          phone.trim(),
          preferred_date.trim(),
          message.trim(),
          createdAt
        );

      const newBookingId = Number(result.lastInsertRowid);

      // Automatically notify the shop owner in SQLite
      const ownerNotificationMessage = `You have a new service request from ${customer_name.trim()} for ${business.name}.`;
      db.prepare(
        `INSERT INTO notifications (user_id, booking_id, message, is_read, created_at)
         VALUES (?, ?, ?, 0, ?)`
      ).run(business.owner_id, newBookingId, ownerNotificationMessage, createdAt);

      // Optional non-blocking Nodemailer email alert to the shop owner
      const ownerRow = db
        .prepare('SELECT name, email FROM users WHERE id = ?')
        .get(business.owner_id) as { name: string; email: string } | undefined;
      if (ownerRow) {
        void sendBookingCreatedEmail({
          ownerEmail: ownerRow.email,
          ownerName: ownerRow.name,
          businessName: business.name,
          customerName: customer_name.trim(),
          customerPhone: phone.trim(),
          preferredDate: preferred_date.trim(),
          message: message.trim(),
        });
      }

      const booking = db
        .prepare(
          `SELECT bk.*, b.name AS business_name, b.category AS business_category,
                  b.area AS business_area, b.phone AS business_phone
           FROM bookings bk
           JOIN businesses b ON bk.business_id = b.id
           WHERE bk.id = ?`
        )
        .get(newBookingId);

      res.status(201).json({ booking });
    }
  );

  /**
   * GET /api/bookings/customer/:userId
   * Fetches all service requests submitted by the authenticated customer.
   */
  app.get(
    '/api/bookings/customer/:userId',
    requireAuth,
    requireRole('customer'),
    (req: AuthenticatedRequest, res) => {
      const targetUserId = Number.parseInt(req.params.userId, 10);
      if (!Number.isInteger(targetUserId) || targetUserId !== req.user!.id) {
        res.status(403).json({ error: 'You can only view your own service requests.' });
        return;
      }

      const bookings = db
        .prepare(
          `SELECT bk.*, b.name AS business_name, b.category AS business_category,
                  b.area AS business_area, b.phone AS business_phone
           FROM bookings bk
           JOIN businesses b ON bk.business_id = b.id
           WHERE bk.customer_id = ?
           ORDER BY bk.id DESC`
        )
        .all(req.user!.id);

      res.json({ bookings });
    }
  );

  /**
   * GET /api/bookings/owner/:ownerId
   * Fetches incoming customer service requests for all businesses owned by the logged-in owner.
   */
  app.get(
    '/api/bookings/owner/:ownerId',
    requireAuth,
    requireRole('owner'),
    (req: AuthenticatedRequest, res) => {
      const targetOwnerId = Number.parseInt(req.params.ownerId, 10);
      if (!Number.isInteger(targetOwnerId) || targetOwnerId !== req.user!.id) {
        res.status(403).json({ error: 'You can only view requests for your own businesses.' });
        return;
      }

      const bookings = db
        .prepare(
          `SELECT bk.*, b.name AS business_name, b.category AS business_category,
                  b.area AS business_area
           FROM bookings bk
           JOIN businesses b ON bk.business_id = b.id
           WHERE b.owner_id = ?
           ORDER BY bk.id DESC`
        )
        .all(req.user!.id);

      res.json({ bookings });
    }
  );

  /**
   * PATCH /api/bookings/:id/status
   * Owner-only route to update booking status ('Pending' | 'Accepted' | 'Completed').
   */
  app.patch(
    '/api/bookings/:id/status',
    requireAuth,
    requireRole('owner'),
    (req: AuthenticatedRequest, res) => {
      const bookingId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(bookingId) || bookingId <= 0) {
        res.status(400).json({ error: 'Invalid booking ID.' });
        return;
      }

      const { status } = req.body ?? {};
      if (!VALID_BOOKING_STATUSES.includes(status as BookingStatus)) {
        res
          .status(400)
          .json({ error: 'Status must be "Pending", "Accepted", or "Completed".' });
        return;
      }

      const bookingRow = db
        .prepare(
          `SELECT bk.id, bk.customer_id, bk.preferred_date, b.owner_id, b.name AS business_name
           FROM bookings bk
           JOIN businesses b ON bk.business_id = b.id
           WHERE bk.id = ?`
        )
        .get(bookingId) as
        | {
            id: number;
            customer_id: number;
            preferred_date: string;
            owner_id: number;
            business_name: string;
          }
        | undefined;

      if (!bookingRow) {
        res.status(404).json({ error: 'Booking request not found.' });
        return;
      }
      if (bookingRow.owner_id !== req.user!.id) {
        res.status(403).json({ error: 'You can only update requests for your own businesses.' });
        return;
      }

      db.prepare('UPDATE bookings SET status = ? WHERE id = ?').run(status, bookingId);

      // Automatically notify the customer when the owner accepts or completes the request
      const nowIso = new Date().toISOString();
      if (status === 'Accepted' || status === 'Completed') {
        const customerMsg =
          status === 'Accepted'
            ? `Good news! ${bookingRow.business_name} accepted your service request for ${bookingRow.preferred_date}.`
            : `Your service request with ${bookingRow.business_name} has been marked as Completed.`;

        db.prepare(
          `INSERT INTO notifications (user_id, booking_id, message, is_read, created_at)
           VALUES (?, ?, ?, 0, ?)`
        ).run(bookingRow.customer_id, bookingId, customerMsg, nowIso);

        // Optional non-blocking Nodemailer email alert to the customer
        const customerRow = db
          .prepare('SELECT name, email FROM users WHERE id = ?')
          .get(bookingRow.customer_id) as { name: string; email: string } | undefined;
        if (customerRow) {
          void sendBookingStatusEmail({
            customerEmail: customerRow.email,
            customerName: customerRow.name,
            businessName: bookingRow.business_name,
            preferredDate: bookingRow.preferred_date,
            status,
          });
        }
      }

      const updated = db
        .prepare(
          `SELECT bk.*, b.name AS business_name, b.category AS business_category,
                  b.area AS business_area
           FROM bookings bk
           JOIN businesses b ON bk.business_id = b.id
           WHERE bk.id = ?`
        )
        .get(bookingId);

      res.json({ booking: updated });
    }
  );

  // =========================================================================
  // 5. TWO-WAY NOTIFICATIONS ROUTES
  // =========================================================================

  /**
   * GET /api/notifications/:userId
   * Fetches all notifications for the logged-in user (newest first) along with unread count.
   */
  app.get('/api/notifications/:userId', requireAuth, (req: AuthenticatedRequest, res) => {
    const targetUserId = Number.parseInt(req.params.userId, 10);
    if (!Number.isInteger(targetUserId) || targetUserId !== req.user!.id) {
      res.status(403).json({ error: 'You can only view your own notifications.' });
      return;
    }

    const notifications = db
      .prepare(
        `SELECT id, user_id, booking_id, message, is_read, created_at
         FROM notifications
         WHERE user_id = ?
         ORDER BY id DESC`
      )
      .all(req.user!.id);

    const unreadRow = db
      .prepare('SELECT COUNT(*) AS unreadCount FROM notifications WHERE user_id = ? AND is_read = 0')
      .get(req.user!.id) as { unreadCount: number } | undefined;

    res.json({
      notifications,
      unreadCount: unreadRow?.unreadCount ?? 0,
    });
  });

  /**
   * PATCH /api/notifications/:id/read
   * Marks a single notification owned by the logged-in user as read.
   */
  app.patch('/api/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
    const notificationId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(notificationId) || notificationId <= 0) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }

    const row = db
      .prepare('SELECT id, user_id FROM notifications WHERE id = ?')
      .get(notificationId) as { id: number; user_id: number } | undefined;

    if (!row) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    if (row.user_id !== req.user!.id) {
      res.status(403).json({ error: 'You can only update your own notifications.' });
      return;
    }

    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(
      notificationId,
      req.user!.id
    );

    res.json({ updated: true, id: notificationId });
  });

  /**
   * PATCH /api/notifications/user/:userId/read-all
   * Marks all notifications for the logged-in user as read.
   */
  app.patch(
    '/api/notifications/user/:userId/read-all',
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      const targetUserId = Number.parseInt(req.params.userId, 10);
      if (!Number.isInteger(targetUserId) || targetUserId !== req.user!.id) {
        res.status(403).json({ error: 'You can only update your own notifications.' });
        return;
      }

      db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
      res.json({ updated: true });
    }
  );

  // =========================================================================
  // 6. FAVORITES (HEART BOOKMARK) ROUTES
  // =========================================================================

  /**
   * GET /api/favorites
   * Returns all favorited business IDs for the authenticated user.
   */
  app.get('/api/favorites', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare('SELECT business_id FROM favorites WHERE user_id = ? ORDER BY id DESC')
      .all(req.user!.id) as { business_id: number }[];

    res.json({ favoriteIds: rows.map((row) => row.business_id) });
  });

  /**
   * POST /api/favorites/:businessId
   * Marks a business as a favorite for the authenticated user.
   */
  app.post('/api/favorites/:businessId', requireAuth, (req: AuthenticatedRequest, res) => {
    const businessId = Number.parseInt(req.params.businessId, 10);
    if (!Number.isInteger(businessId) || businessId <= 0) {
      res.status(400).json({ error: 'Invalid business ID.' });
      return;
    }

    const exists = db
      .prepare('SELECT id FROM businesses WHERE id = ?')
      .get(businessId) as { id: number } | undefined;
    if (!exists) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }

    db.prepare('INSERT OR IGNORE INTO favorites (user_id, business_id) VALUES (?, ?)').run(
      req.user!.id,
      businessId
    );

    res.status(201).json({ favorited: true, businessId });
  });

  /**
   * DELETE /api/favorites/:businessId
   * Removes a business from the authenticated user's favorites.
   */
  app.delete('/api/favorites/:businessId', requireAuth, (req: AuthenticatedRequest, res) => {
    const businessId = Number.parseInt(req.params.businessId, 10);
    if (!Number.isInteger(businessId) || businessId <= 0) {
      res.status(400).json({ error: 'Invalid business ID.' });
      return;
    }

    db.prepare('DELETE FROM favorites WHERE user_id = ? AND business_id = ?').run(
      req.user!.id,
      businessId
    );

    res.json({ favorited: false, businessId });
  });

  // =========================================================================
  // 7. VITE DEV MIDDLEWARE / PRODUCTION STATIC HOSTING
  // =========================================================================
  const distDir = path.resolve(process.cwd(), 'dist');
  const isProduction = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (isProduction) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Local Business Market Place running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Local Business Market Place server:', err);
  process.exit(1);
});
