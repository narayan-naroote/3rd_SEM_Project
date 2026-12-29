import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { getDb } from './server/db.ts';
import {
  authenticateUser,
  clearSessionCookie,
  getDefaultAvatarUrl,
  normalizeEmail,
  registerUserRecord,
  requireAuth,
  requireRole,
  revokeAuthToken,
  setSessionCookie,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { sendBookingCreatedEmail, sendBookingStatusEmail } from './server/email.ts';
import {
  broadcastRealtimeEvent,
  emitRealtimeEvent,
  registerRealtimeClient,
} from './server/realtime.ts';
import { isBusinessOpenInIst, parseWeeklyHours } from './src/utils/timeIst.ts';
import { pickFallbackShopImage } from './src/data/mediaCatalog.ts';
import {
  type AuthUser,
  type BookingStatus,
  type Business,
  type Notification,
  type NotificationType,
  type UserRole,
} from './src/types/marketplace.ts';

const DEFAULT_OWNER_AVATAR = '/src/assets/images/owner_avatar_default_1797527271024.jpg';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const TIME_24H_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const VALID_BOOKING_STATUSES: BookingStatus[] = [
  'Pending',
  'Accepted',
  'Rejected',
  'Completed',
  'Cancelled',
];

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
    fileSize: 2 * 1024 * 1024, // 2 MB max per image
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TO_EXT[file.mimetype]) {
      cb(new Error('Only JPG, PNG, WebP, or GIF image files are allowed.'));
      return;
    }
    cb(null, true);
  },
});

// Short-lived in-memory idempotency cache preventing duplicate shop rows on double-clicks/retries
const recentShopCreations = new Map<string, { business: Record<string, unknown>; expiresAt: number }>();

function pruneRecentShopCreations(now = Date.now()): void {
  if (recentShopCreations.size < 200) return;
  for (const [key, entry] of recentShopCreations.entries()) {
    if (entry.expiresAt <= now) {
      recentShopCreations.delete(key);
    }
  }
}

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

  const uploader = upload.fields([{ name: 'shop_image', maxCount: 1 }]);

  uploader(req, res, (err: unknown) => {
    if (err) {
      const isSizeError =
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code?: string }).code === 'LIMIT_FILE_SIZE';
      const message = isSizeError
        ? 'Shop photo must be 2 MB or smaller.'
        : err instanceof Error
          ? err.message
          : 'Invalid file upload. Please check image format and size.';
      res.status(400).json({ error: message });
      return;
    }
    next();
  });
}

// Dedicated uploader for Owner Profile Picture / Business Logo (max 2 MB, JPG/PNG/WebP only)
const PROFILE_ALLOWED_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const profileAvatarUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => {
      const ext = PROFILE_ALLOWED_MIME[file.mimetype] || '.jpg';
      cb(null, `owner-${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: {
    fileSize: 2 * 1024 * 1024, // 2 MB strict limit
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (!PROFILE_ALLOWED_MIME[file.mimetype]) {
      cb(new Error('Only JPG, PNG, or WebP images are allowed (max 2 MB).'));
      return;
    }
    cb(null, true);
  },
});

function handleOwnerProfileUpload(req: Request, res: Response, next: NextFunction): void {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.includes('multipart/form-data')) {
    next();
    return;
  }

  profileAvatarUpload.single('profile_image')(req, res, (err: unknown) => {
    if (err) {
      const isSizeError =
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code?: string }).code === 'LIMIT_FILE_SIZE';
      const message = isSizeError
        ? 'Profile picture must be 2 MB or smaller.'
        : err instanceof Error
          ? err.message
          : 'Invalid profile picture upload.';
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
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Serve uploaded shop and owner profile images statically
  app.use('/uploads', express.static(uploadsDir));

  // =========================================================================
  // 1. AUTHENTICATION ROUTES
  // =========================================================================

  /**
   * POST /api/auth/register
   * Registers a new customer or business owner account via the single shared auth service.
   */
  app.post('/api/auth/register', handleOwnerProfileUpload, (req, res) => {
    const { name, email, password, role } = req.body ?? {};
    const uploadedFile = req.file as Express.Multer.File | undefined;

    const cleanupUploadedFile = () => {
      if (uploadedFile && uploadedFile.path && fs.existsSync(uploadedFile.path)) {
        try {
          fs.unlinkSync(uploadedFile.path);
        } catch {
          // ignore cleanup failure
        }
      }
    };

    const validRole: UserRole | null = role === 'customer' || role === 'owner' ? role : null;
    const profileImage = uploadedFile
      ? `/uploads/${uploadedFile.filename}`
      : validRole
        ? getDefaultAvatarUrl(validRole)
        : '';

    const result = registerUserRecord({ name, email, password, role, profileImage });
    if (!result.ok) {
      cleanupUploadedFile();
      res.status(result.status).json({
        code: result.code,
        error: result.error,
        ...(result.debug ? { debug: result.debug } : {}),
      });
      return;
    }

    setSessionCookie(res, result.token, req);
    res.status(201).json({
      token: result.token,
      user: result.user,
      ...(result.debug ? { debug: result.debug } : {}),
    });
  });

  /**
   * POST /api/auth/login
   * Authenticates an existing user via the single shared auth service.
   */
  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body ?? {};
    const result = authenticateUser({ email, password });

    if (!result.ok) {
      res.status(result.status).json({
        code: result.code,
        error: result.error,
        ...(result.debug ? { debug: result.debug } : {}),
      });
      return;
    }

    setSessionCookie(res, result.token, req);
    res.json({
      token: result.token,
      user: result.user,
      ...(result.debug ? { debug: result.debug } : {}),
    });
  });

  /**
   * POST /api/auth/logout
   * Revokes the active session token in SQLite and clears the session cookie.
   */
  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.authToken) {
      revokeAuthToken(req.authToken);
    }
    clearSessionCookie(res, req);
    res.json({ loggedOut: true });
  });

  /**
   * GET /api/auth/me
   * Returns the authenticated user associated with the persistent session cookie or Bearer token.
   */
  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user, token: req.authToken });
  });

  /**
   * PUT /api/auth/profile
   * Updates the authenticated user's own name, email, phone, address, city, bio,
   * and optional profile photo (max 2MB JPG/PNG/WebP) or restores default avatar.
   */
  app.put('/api/auth/profile', requireAuth, handleOwnerProfileUpload, (req: AuthenticatedRequest, res) => {
    const { name, email, phone, address, city, bio, remove_photo } = req.body ?? {};
    const uploadedFile = req.file as Express.Multer.File | undefined;

    const cleanupUploadedFile = () => {
      if (uploadedFile && uploadedFile.path && fs.existsSync(uploadedFile.path)) {
        try {
          fs.unlinkSync(uploadedFile.path);
        } catch {
          // ignore cleanup failure
        }
      }
    };

    if (!isNonEmptyString(name, 100)) {
      cleanupUploadedFile();
      res.status(400).json({ error: 'Full name is required (max 100 characters).' });
      return;
    }
    if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim().toLowerCase())) {
      cleanupUploadedFile();
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const cleanPhone = typeof phone === 'string' ? phone.trim() : '';
    if (cleanPhone.length > 30) {
      cleanupUploadedFile();
      res.status(400).json({ error: 'Mobile number must be 30 characters or fewer.' });
      return;
    }
    const cleanAddress = typeof address === 'string' ? address.trim() : '';
    if (cleanAddress.length > 250) {
      cleanupUploadedFile();
      res.status(400).json({ error: 'Address must be 250 characters or fewer.' });
      return;
    }
    const cleanCity = typeof city === 'string' ? city.trim() : '';
    if (cleanCity.length > 100) {
      cleanupUploadedFile();
      res.status(400).json({ error: 'City must be 100 characters or fewer.' });
      return;
    }
    const cleanBio = typeof bio === 'string' ? bio.trim() : '';
    if (cleanBio.length > 400) {
      cleanupUploadedFile();
      res.status(400).json({ error: 'Personal note must be 400 characters or fewer.' });
      return;
    }

    const normalizedEmail = normalizeEmail(email);
    const conflict = db
      .prepare('SELECT id FROM users WHERE LOWER(TRIM(email)) = ? AND id != ?')
      .get(normalizedEmail, req.user!.id) as { id: number } | undefined;

    if (conflict) {
      cleanupUploadedFile();
      res.status(409).json({ error: 'That email address is already used by another account.' });
      return;
    }

    const shouldRemovePhoto = remove_photo === 'true' || remove_photo === true;
    const nextAvatar = uploadedFile
      ? `/uploads/${uploadedFile.filename}`
      : shouldRemovePhoto
        ? getDefaultAvatarUrl(req.user!.role)
        : req.user!.profile_image || getDefaultAvatarUrl(req.user!.role);

    db.prepare(
      'UPDATE users SET name = ?, email = ?, phone = ?, address = ?, city = ?, bio = ?, profile_image = ? WHERE id = ?'
    ).run(
      name.trim(),
      normalizedEmail,
      cleanPhone,
      cleanAddress,
      cleanCity,
      cleanBio,
      nextAvatar,
      req.user!.id
    );

    if (req.user!.role === 'owner') {
      db.prepare(
        'UPDATE businesses SET owner_display_name = ?, owner_profile_image = ? WHERE owner_id = ?'
      ).run(name.trim(), nextAvatar, req.user!.id);

      const ownerShops = db
        .prepare(`${BUSINESS_WITH_RATINGS_SELECT} WHERE b.owner_id = ? GROUP BY b.id`)
        .all(req.user!.id) as Array<Record<string, unknown>>;
      for (const rawShop of ownerShops) {
        broadcastRealtimeEvent({
          type: 'business_updated',
          business: {
            ...rawShop,
            weekly_hours: parseWeeklyHours(rawShop.weekly_hours),
          },
        });
      }
    }

    const updatedUser: AuthUser = {
      ...req.user!,
      name: name.trim(),
      email: normalizedEmail,
      phone: cleanPhone,
      address: cleanAddress,
      city: cleanCity,
      bio: cleanBio,
      profile_image: nextAvatar,
      avatar: nextAvatar,
    };

    res.json({ user: updatedUser, message: 'Profile updated successfully.' });
  });

  /**
   * GET /api/owner/profile
   * Returns the authenticated owner's account profile and primary business listing (if any).
   */
  app.get(
    '/api/owner/profile',
    requireAuth,
    requireRole('owner'),
    (req: AuthenticatedRequest, res) => {
      const primaryRaw = db
        .prepare(
          `${BUSINESS_WITH_RATINGS_SELECT}
           WHERE b.owner_id = ?
           GROUP BY b.id
           ORDER BY b.id ASC
           LIMIT 1`
        )
        .get(req.user!.id) as Record<string, unknown> | undefined;

      res.json({
        user: req.user,
        business: primaryRaw
          ? {
              ...primaryRaw,
              weekly_hours: parseWeeklyHours(primaryRaw.weekly_hours),
            }
          : null,
      });
    }
  );

  /**
   * PUT /api/owner/profile
   * Permanently updates the owner's personal profile, avatar/logo (max 2MB JPG/PNG/WebP),
   * and primary business details (email remains read-only). Broadcasts business_updated live.
   */
  app.put(
    '/api/owner/profile',
    requireAuth,
    requireRole('owner'),
    handleOwnerProfileUpload,
    (req: AuthenticatedRequest, res) => {
      const {
        owner_name,
        business_name,
        email,
        category,
        phone,
        area,
        city,
        description,
        open_time,
        close_time,
        business_id,
        remove_photo,
      } = req.body ?? {};
      const uploadedFile = req.file as Express.Multer.File | undefined;

      const cleanupUploadedFile = () => {
        if (uploadedFile && uploadedFile.path && fs.existsSync(uploadedFile.path)) {
          try {
            fs.unlinkSync(uploadedFile.path);
          } catch {
            // ignore cleanup failure
          }
        }
      };

      if (!isNonEmptyString(owner_name, 100)) {
        cleanupUploadedFile();
        res.status(400).json({ error: 'Owner full name is required (max 100 characters).' });
        return;
      }

      const normalizedEmail =
        typeof email === 'string' && email.trim()
          ? normalizeEmail(email)
          : req.user!.email;
      if (!EMAIL_REGEX.test(normalizedEmail)) {
        cleanupUploadedFile();
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (normalizedEmail !== req.user!.email) {
        const conflict = db
          .prepare('SELECT id FROM users WHERE LOWER(TRIM(email)) = ? AND id != ?')
          .get(normalizedEmail, req.user!.id) as { id: number } | undefined;
        if (conflict) {
          cleanupUploadedFile();
          res.status(409).json({ error: 'That email address is already used by another account.' });
          return;
        }
      }

      const cleanPhone = typeof phone === 'string' ? phone.trim() : '';
      const cleanArea = typeof area === 'string' ? area.trim() : '';
      const cleanCity = typeof city === 'string' ? city.trim() : '';
      const cleanBusinessName = typeof business_name === 'string' ? business_name.trim() : '';
      const cleanCategory = typeof category === 'string' ? category.trim() : '';
      const cleanDescription = typeof description === 'string' ? description.trim() : '';
      const cleanOpen =
        typeof open_time === 'string' && TIME_24H_REGEX.test(open_time.trim())
          ? open_time.trim()
          : '09:00';
      const cleanClose =
        typeof close_time === 'string' && TIME_24H_REGEX.test(close_time.trim())
          ? close_time.trim()
          : '20:00';

      if (cleanPhone.length > 30) {
        cleanupUploadedFile();
        res.status(400).json({ error: 'Phone number must be 30 characters or fewer.' });
        return;
      }
      if (cleanArea.length > 200) {
        cleanupUploadedFile();
        res.status(400).json({ error: 'Address / service area must be 200 characters or fewer.' });
        return;
      }
      if (cleanCity.length > 100) {
        cleanupUploadedFile();
        res.status(400).json({ error: 'City must be 100 characters or fewer.' });
        return;
      }
      if (cleanBusinessName.length > 120) {
        cleanupUploadedFile();
        res.status(400).json({ error: 'Business name must be 120 characters or fewer.' });
        return;
      }
      if (cleanDescription.length > 600) {
        cleanupUploadedFile();
        res.status(400).json({ error: 'Short bio / description must be 600 characters or fewer.' });
        return;
      }

      const shouldRemovePhoto = remove_photo === 'true' || remove_photo === true;
      const nextAvatar = uploadedFile
        ? `/uploads/${uploadedFile.filename}`
        : shouldRemovePhoto
          ? getDefaultAvatarUrl('owner')
          : req.user!.profile_image || getDefaultAvatarUrl('owner');

      // Update authenticated owner's own user record only
      db.prepare(
        'UPDATE users SET name = ?, email = ?, phone = ?, address = ?, city = ?, bio = ?, profile_image = ? WHERE id = ?'
      ).run(
        owner_name.trim(),
        normalizedEmail,
        cleanPhone,
        cleanArea,
        cleanCity,
        cleanDescription,
        nextAvatar,
        req.user!.id
      );

      let updatedBusiness: Record<string, unknown> | null = null;
      const parsedBizId = business_id ? Number.parseInt(String(business_id), 10) : NaN;
      const targetBiz = Number.isInteger(parsedBizId) && parsedBizId > 0
        ? (db
            .prepare('SELECT id, owner_id FROM businesses WHERE id = ? AND owner_id = ?')
            .get(parsedBizId, req.user!.id) as { id: number; owner_id: number } | undefined)
        : (db
            .prepare('SELECT id, owner_id FROM businesses WHERE owner_id = ? ORDER BY id ASC LIMIT 1')
            .get(req.user!.id) as { id: number; owner_id: number } | undefined);

      if (targetBiz) {
        db.prepare(
          `UPDATE businesses
           SET name = COALESCE(NULLIF(?, ''), name),
               category = COALESCE(NULLIF(?, ''), category),
               phone = COALESCE(NULLIF(?, ''), phone),
               area = COALESCE(NULLIF(?, ''), area),
               description = COALESCE(NULLIF(?, ''), description),
               open_time = ?,
               close_time = ?,
               owner_display_name = ?,
               owner_profile_image = ?
           WHERE id = ? AND owner_id = ?`
        ).run(
          cleanBusinessName,
          cleanCategory,
          cleanPhone,
          cleanArea,
          cleanDescription,
          cleanOpen,
          cleanClose,
          owner_name.trim(),
          nextAvatar,
          targetBiz.id,
          req.user!.id
        );

        db.prepare(
          'UPDATE businesses SET owner_display_name = ?, owner_profile_image = ? WHERE owner_id = ? AND id != ?'
        ).run(owner_name.trim(), nextAvatar, req.user!.id, targetBiz.id);

        const rawUpdated = db
          .prepare(`${BUSINESS_WITH_RATINGS_SELECT} WHERE b.id = ? GROUP BY b.id`)
          .get(targetBiz.id) as Record<string, unknown> | undefined;
        if (rawUpdated) {
          updatedBusiness = {
            ...rawUpdated,
            weekly_hours: parseWeeklyHours(rawUpdated.weekly_hours),
          };
          broadcastRealtimeEvent({ type: 'business_updated', business: updatedBusiness });
        }

        const siblingShops = db
          .prepare(`${BUSINESS_WITH_RATINGS_SELECT} WHERE b.owner_id = ? AND b.id != ? GROUP BY b.id`)
          .all(req.user!.id, targetBiz.id) as Array<Record<string, unknown>>;
        for (const sibling of siblingShops) {
          broadcastRealtimeEvent({
            type: 'business_updated',
            business: {
              ...sibling,
              weekly_hours: parseWeeklyHours(sibling.weekly_hours),
            },
          });
        }
      } else if (cleanBusinessName && cleanCategory && cleanPhone && cleanArea && cleanDescription) {
        // Owner has no shop yet — create their public listing immediately with their profile picture
        const existingMedia = db
          .prepare('SELECT shop_image FROM businesses')
          .all() as Array<{ shop_image: string }>;
        const fallbackShopImage = pickFallbackShopImage(
          cleanCategory,
          existingMedia.map((r) => r.shop_image)
        );
        const inserted = db
          .prepare(
            `INSERT INTO businesses (
              owner_id, name, category, area, phone, description, open_time, close_time, shop_image, owner_profile_image, owner_display_name, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            req.user!.id,
            cleanBusinessName,
            cleanCategory,
            cleanArea,
            cleanPhone,
            cleanDescription,
            cleanOpen,
            cleanClose,
            fallbackShopImage,
            nextAvatar,
            owner_name.trim(),
            new Date().toISOString()
          );
        const rawCreated = db
          .prepare(`${BUSINESS_WITH_RATINGS_SELECT} WHERE b.id = ? GROUP BY b.id`)
          .get(Number(inserted.lastInsertRowid)) as Record<string, unknown> | undefined;
        if (rawCreated) {
          updatedBusiness = {
            ...rawCreated,
            weekly_hours: parseWeeklyHours(rawCreated.weekly_hours),
          };
          broadcastRealtimeEvent({ type: 'business_updated', business: updatedBusiness });
        }
      }

      const updatedUser: AuthUser = {
        ...req.user!,
        name: owner_name.trim(),
        email: normalizedEmail,
        phone: cleanPhone,
        address: cleanArea,
        city: cleanCity,
        bio: cleanDescription,
        profile_image: nextAvatar,
        avatar: nextAvatar,
      };

      res.json({
        user: updatedUser,
        business: updatedBusiness,
        message: 'Profile updated successfully',
      });
    }
  );

  /**
   * GET /api/events/stream
   * Authenticated Server-Sent Events stream delivering real-time notifications
   * and live booking status updates to the logged-in customer or owner.
   */
  app.get('/api/events/stream', requireAuth, (req: AuthenticatedRequest, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const userId = req.user!.id;
    const unsubscribe = registerRealtimeClient(userId, res);

    res.write(`data: ${JSON.stringify({ type: 'connected', userId })}\n\n`);

    req.on('close', () => {
      unsubscribe();
    });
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

    let businesses = (db.prepare(sql).all(...params) as Array<Record<string, unknown>>).map(
      (row) => ({
        ...row,
        weekly_hours: parseWeeklyHours(row.weekly_hours),
      })
    ) as unknown as Business[];

    if (openNow) {
      const now = new Date();
      businesses = businesses.filter((biz) =>
        isBusinessOpenInIst(biz.open_time, biz.close_time, now, biz.weekly_hours)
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
      const businesses = (
        db
          .prepare(
            `${BUSINESS_WITH_RATINGS_SELECT}
             WHERE b.owner_id = ?
             GROUP BY b.id
             ORDER BY b.id DESC`
          )
          .all(req.user!.id) as Array<Record<string, unknown>>
      ).map((row) => ({
        ...row,
        weekly_hours: parseWeeklyHours(row.weekly_hours),
      }));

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

    const shops = (
      db
        .prepare(
          `SELECT id, name, category, area, open_time, close_time, weekly_hours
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
        .all(pattern, pattern, pattern, pattern, `${q.toLowerCase()}%`, `${q.toLowerCase()}%`) as Array<
        Record<string, unknown>
      >
    ).map((row) => ({
      ...row,
      weekly_hours: parseWeeklyHours(row.weekly_hours),
    }));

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

    const rawBusiness = db
      .prepare(`${BUSINESS_WITH_RATINGS_SELECT} WHERE b.id = ? GROUP BY b.id`)
      .get(businessId) as Record<string, unknown> | undefined;

    if (!rawBusiness) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }

    res.json({
      business: {
        ...rawBusiness,
        weekly_hours: parseWeeklyHours(rawBusiness.weekly_hours),
      },
    });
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
      const { name, category, area, phone, description, open_time, close_time, client_request_id } =
        req.body ?? {};
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const uploadedShopFile = files?.shop_image?.[0];

      const cleanupUploadedShopFile = () => {
        if (uploadedShopFile && uploadedShopFile.path && fs.existsSync(uploadedShopFile.path)) {
          try {
            fs.unlinkSync(uploadedShopFile.path);
          } catch {
            // ignore cleanup failure
          }
        }
      };

      if (!isNonEmptyString(name, 120)) {
        cleanupUploadedShopFile();
        res.status(400).json({ error: 'Business name is required (max 120 characters).' });
        return;
      }
      if (!isNonEmptyString(category, 60)) {
        cleanupUploadedShopFile();
        res.status(400).json({ error: 'Category is required.' });
        return;
      }
      if (!isNonEmptyString(area, 120)) {
        cleanupUploadedShopFile();
        res.status(400).json({ error: 'Location / Area is required.' });
        return;
      }
      if (!isNonEmptyString(phone, 30)) {
        cleanupUploadedShopFile();
        res.status(400).json({ error: 'Contact phone number is required.' });
        return;
      }
      if (!isNonEmptyString(description, 600)) {
        cleanupUploadedShopFile();
        res.status(400).json({ error: 'Service description is required (max 600 characters).' });
        return;
      }

      const trimmedName = name.trim();
      const trimmedCategory = category.trim();
      const trimmedArea = area.trim();
      const trimmedPhone = phone.trim();
      const trimmedDescription = description.trim();
      const nowMs = Date.now();
      pruneRecentShopCreations(nowMs);

      const cleanReqId =
        typeof client_request_id === 'string' && client_request_id.trim().length > 0
          ? client_request_id.trim().slice(0, 80)
          : '';
      const idempotencyKey = cleanReqId ? `${req.user!.id}:req:${cleanReqId}` : '';
      const signatureKey = `${req.user!.id}:sig:${trimmedName.toLowerCase()}::${trimmedArea.toLowerCase()}`;

      // Guard against accidental double-clicks or retries creating duplicate shop records
      const cachedDuplicate =
        (idempotencyKey ? recentShopCreations.get(idempotencyKey) : undefined) ||
        recentShopCreations.get(signatureKey);
      if (cachedDuplicate && cachedDuplicate.expiresAt > nowMs) {
        cleanupUploadedShopFile();
        res.status(200).json({ business: cachedDuplicate.business, deduplicated: true });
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

      // Only query existing category images when no shop photo was uploaded (avoids unnecessary full-table scan)
      let shopImagePath: string;
      if (uploadedShopFile) {
        shopImagePath = `/uploads/${uploadedShopFile.filename}`;
      } else {
        const categoryMediaRows = db
          .prepare('SELECT shop_image FROM businesses WHERE category = ?')
          .all(trimmedCategory) as Array<{ shop_image: string }>;
        shopImagePath = pickFallbackShopImage(
          trimmedCategory,
          categoryMediaRows.map((r) => r.shop_image)
        );
      }

      // Reuse authenticated owner's profile photo directly (zero extra user DB read, never overwritten here)
      const ownerAvatarPath =
        req.user!.profile_image?.trim() || getDefaultAvatarUrl('owner');

      const parsedWeeklyHours = parseWeeklyHours(req.body?.weekly_hours);
      const weeklyHoursJson = parsedWeeklyHours ? JSON.stringify(parsedWeeklyHours) : null;

      const createdAt = new Date().toISOString();
      const result = db
        .prepare(
          `INSERT INTO businesses (
            owner_id, name, category, area, phone, description, open_time, close_time, weekly_hours, shop_image, owner_profile_image, owner_display_name, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          req.user!.id,
          trimmedName,
          trimmedCategory,
          trimmedArea,
          trimmedPhone,
          trimmedDescription,
          openTime,
          closeTime,
          weeklyHoursJson,
          shopImagePath,
          ownerAvatarPath,
          req.user!.name,
          createdAt
        );

      // Build response directly without a redundant post-insert JOIN + GROUP BY round-trip
      const created: Record<string, unknown> = {
        id: Number(result.lastInsertRowid),
        owner_id: req.user!.id,
        name: trimmedName,
        category: trimmedCategory,
        area: trimmedArea,
        phone: trimmedPhone,
        description: trimmedDescription,
        open_time: openTime,
        close_time: closeTime,
        weekly_hours: parsedWeeklyHours ?? null,
        shop_image: shopImagePath,
        owner_profile_image: ownerAvatarPath,
        owner_display_name: req.user!.name,
        owner_name: req.user!.name,
        average_rating: null,
        review_count: 0,
        created_at: createdAt,
      };

      const cacheEntry = { business: created, expiresAt: nowMs + 30_000 };
      if (idempotencyKey) recentShopCreations.set(idempotencyKey, cacheEntry);
      recentShopCreations.set(signatureKey, cacheEntry);

      broadcastRealtimeEvent({ type: 'business_updated', business: created });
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

      const shopImagePath = uploadedShopFile
        ? `/uploads/${uploadedShopFile.filename}`
        : existing.shop_image;
      // Preserve the owner's existing account profile photo separately from the shop photo
      const ownerAvatarPath =
        req.user!.profile_image?.trim() ||
        existing.owner_profile_image ||
        getDefaultAvatarUrl('owner');

      const hasWeeklyHoursField =
        req.body !== undefined && Object.prototype.hasOwnProperty.call(req.body, 'weekly_hours');
      const parsedWeeklyHours = hasWeeklyHoursField ? parseWeeklyHours(req.body.weekly_hours) : undefined;
      const weeklyHoursJson =
        parsedWeeklyHours === undefined
          ? undefined
          : parsedWeeklyHours
            ? JSON.stringify(parsedWeeklyHours)
            : null;

      if (weeklyHoursJson !== undefined) {
        db.prepare(
          `UPDATE businesses
           SET name = ?, category = ?, area = ?, phone = ?, description = ?,
               open_time = ?, close_time = ?, weekly_hours = ?, shop_image = ?, owner_profile_image = ?
           WHERE id = ? AND owner_id = ?`
        ).run(
          name.trim(),
          category.trim(),
          area.trim(),
          phone.trim(),
          description.trim(),
          open_time.trim(),
          close_time.trim(),
          weeklyHoursJson,
          shopImagePath,
          ownerAvatarPath,
          businessId,
          req.user!.id
        );
      } else {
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
      }

      const updatedRaw = db
        .prepare(`${BUSINESS_WITH_RATINGS_SELECT} WHERE b.id = ? GROUP BY b.id`)
        .get(businessId) as Record<string, unknown>;
      const updated = {
        ...updatedRaw,
        weekly_hours: parseWeeklyHours(updatedRaw.weekly_hours),
      };

      broadcastRealtimeEvent({ type: 'business_updated', business: updated });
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
   * GET /api/reviews/mine
   * Returns all reviews submitted by the currently authenticated customer.
   */
  app.get(
    '/api/reviews/mine',
    requireAuth,
    requireRole('customer'),
    (req: AuthenticatedRequest, res) => {
      const reviews = db
        .prepare(
          `SELECT id, business_id, customer_id, customer_name, rating, comment, created_at
           FROM reviews
           WHERE customer_id = ?
           ORDER BY id DESC`
        )
        .all(req.user!.id);
      res.json({ reviews });
    }
  );

  /**
   * GET /api/businesses/:id/bookings
   * Returns real service requests for a specific business:
   * - Shop owner sees ALL requests belonging to their business.
   * - Logged-in customer sees ONLY their own requests for that business.
   * - Unrelated users receive an empty list with zero PII leaked.
   */
  app.get('/api/businesses/:id/bookings', requireAuth, (req: AuthenticatedRequest, res) => {
    const businessId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(businessId) || businessId <= 0) {
      res.status(400).json({ error: 'Invalid business ID.' });
      return;
    }

    const biz = db
      .prepare('SELECT id, owner_id FROM businesses WHERE id = ?')
      .get(businessId) as { id: number; owner_id: number } | undefined;

    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }

    const isShopOwner = biz.owner_id === req.user!.id;
    const bookings = db
      .prepare(
        `SELECT bk.*,
                COALESCE(bk.customer_email, cu.email) AS customer_email,
                b.name AS business_name,
                b.category AS business_category,
                b.area AS business_area,
                b.phone AS business_phone,
                b.owner_id AS business_owner_id,
                ow.email AS business_owner_email,
                COALESCE(NULLIF(b.owner_display_name, ''), ow.name) AS business_owner_name
         FROM bookings bk
         JOIN businesses b ON bk.business_id = b.id
         LEFT JOIN users cu ON bk.customer_id = cu.id
         LEFT JOIN users ow ON b.owner_id = ow.id
         WHERE bk.business_id = ?
           AND (b.owner_id = ? OR bk.customer_id = ?)
         ORDER BY bk.id DESC`
      )
      .all(businessId, req.user!.id, req.user!.id);

    res.json({ bookings, isShopOwner });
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

      // Only customers with a Completed service request for this shop may submit a review
      const completedBooking = db
        .prepare(
          "SELECT id FROM bookings WHERE business_id = ? AND customer_id = ? AND status = 'Completed' LIMIT 1"
        )
        .get(businessId, req.user!.id) as { id: number } | undefined;

      if (!completedBooking) {
        res.status(403).json({
          error:
            'You can submit a review only after the shop owner marks your service request as Completed.',
        });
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
    async (req: AuthenticatedRequest, res) => {
      const { business_id, customer_name, phone, preferred_date, message, client_request_id } =
        req.body ?? {};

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

      // Duplicate-request guard: prevent repeated button clicks from inserting duplicate bookings or notifications
      const trimmedMsg = message.trim();
      const trimmedName = customer_name.trim();
      const trimmedPhone = phone.trim();
      const trimmedDate = preferred_date.trim();
      const cleanReqId =
        typeof client_request_id === 'string' && client_request_id.trim().length > 0
          ? client_request_id.trim().slice(0, 80)
          : '';
      const nowMs = Date.now();
      const idempKey = cleanReqId ? `bk:${req.user!.id}:req:${cleanReqId}` : '';
      const sigKey = `bk:${req.user!.id}:sig:${businessId}:${trimmedDate.toLowerCase()}::${trimmedMsg.toLowerCase()}`;
      const cached =
        (idempKey ? recentShopCreations.get(idempKey) : undefined) ||
        recentShopCreations.get(sigKey);
      if (cached && cached.expiresAt > nowMs) {
        res.status(200).json({ booking: cached.business, deduplicated: true });
        return;
      }

      const createdAt = new Date().toISOString();
      const result = db
        .prepare(
          `INSERT INTO bookings (
            business_id, customer_id, customer_name, customer_email, phone, preferred_date, message, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?)`
        )
        .run(
          businessId,
          req.user!.id,
          trimmedName,
          req.user!.email,
          trimmedPhone,
          trimmedDate,
          trimmedMsg,
          createdAt,
          createdAt
        );

      const newBookingId = Number(result.lastInsertRowid);

      // Persist owner notification in SQLite with title & type
      const ownerTitle = 'New Service Request';
      const ownerNotificationMessage = `You have received a new service request from ${trimmedName} for ${business.name}.`;
      const notifResult = db
        .prepare(
          `INSERT INTO notifications (user_id, booking_id, title, message, type, is_read, created_at)
           VALUES (?, ?, ?, ?, 'new_request', 0, ?)`
        )
        .run(business.owner_id, newBookingId, ownerTitle, ownerNotificationMessage, createdAt);

      const ownerNotification = db
        .prepare(
          `SELECT n.id, n.user_id, n.booking_id, n.title, n.message, n.type, n.is_read, n.created_at,
                  bk.business_id, b.name AS business_name, b.category AS business_category, b.area AS business_area,
                  bk.customer_name, COALESCE(bk.customer_email, cu.email) AS customer_email,
                  bk.phone AS customer_phone, bk.preferred_date, bk.message AS request_details,
                  bk.status AS booking_status, bk.created_at AS booking_created_at
           FROM notifications n
           LEFT JOIN bookings bk ON n.booking_id = bk.id
           LEFT JOIN businesses b ON bk.business_id = b.id
           LEFT JOIN users cu ON bk.customer_id = cu.id
           WHERE n.id = ?`
        )
        .get(Number(notifResult.lastInsertRowid)) as unknown as Notification;

      const ownerUnreadRow = db
        .prepare('SELECT COUNT(*) AS unreadCount FROM notifications WHERE user_id = ? AND is_read = 0')
        .get(business.owner_id) as { unreadCount: number } | undefined;

      const booking = db
        .prepare(
          `SELECT bk.*, b.name AS business_name, b.category AS business_category,
                  b.area AS business_area, b.phone AS business_phone,
                  b.owner_id AS business_owner_id,
                  ou.email AS business_owner_email,
                  COALESCE(NULLIF(b.owner_display_name, ''), ou.name) AS business_owner_name
           FROM bookings bk
           JOIN businesses b ON bk.business_id = b.id
           LEFT JOIN users ou ON b.owner_id = ou.id
           WHERE bk.id = ?`
        )
        .get(newBookingId) as Record<string, unknown>;

      const cacheEntry = { business: booking, expiresAt: nowMs + 30_000 };
      if (idempKey) recentShopCreations.set(idempKey, cacheEntry);
      recentShopCreations.set(sigKey, cacheEntry);

      // Push real-time SSE events immediately to both owner and customer
      emitRealtimeEvent(business.owner_id, {
        type: 'notification',
        notification: ownerNotification,
        unreadCount: ownerUnreadRow?.unreadCount ?? 1,
      });
      emitRealtimeEvent(business.owner_id, {
        type: 'booking_created',
        booking,
      });
      emitRealtimeEvent(req.user!.id, {
        type: 'booking_created',
        booking,
      });

      // Attempt real email delivery to the shop owner and report accurate provider status
      const ownerRow = db
        .prepare('SELECT name, email FROM users WHERE id = ?')
        .get(business.owner_id) as { name: string; email: string } | undefined;

      const emailStatus = ownerRow
        ? await sendBookingCreatedEmail({
            ownerEmail: ownerRow.email,
            ownerName: ownerRow.name,
            businessName: business.name,
            customerName: customer_name.trim(),
            customerPhone: phone.trim(),
            preferredDate: preferred_date.trim(),
            message: message.trim(),
            requestId: newBookingId,
          })
        : { status: 'failed' as const, provider: 'none' as const, error: 'Shop owner email missing.' };

      res.status(201).json({ booking, emailStatus });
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
                  b.area AS business_area, b.phone AS business_phone,
                  b.owner_id AS business_owner_id,
                  COALESCE(NULLIF(b.owner_display_name, ''), ou.name) AS business_owner_name,
                  b.owner_profile_image AS business_owner_profile_image
           FROM bookings bk
           JOIN businesses b ON bk.business_id = b.id
           LEFT JOIN users ou ON b.owner_id = ou.id
           WHERE bk.customer_id = ?
           ORDER BY bk.id DESC`
        )
        .all(req.user!.id);

      res.json({ bookings });
    }
  );

  /**
   * PATCH /api/bookings/:id/cancel
   * Customer-only route to cancel a Pending request they created.
   * Creates an owner notification and emits real-time SSE updates to both sides.
   */
  app.patch(
    '/api/bookings/:id/cancel',
    requireAuth,
    requireRole('customer'),
    (req: AuthenticatedRequest, res) => {
      const bookingId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(bookingId) || bookingId <= 0) {
        res.status(400).json({ error: 'Invalid booking ID.' });
        return;
      }

      const row = db
        .prepare(
          `SELECT bk.id, bk.customer_id, bk.customer_name, bk.status, b.owner_id, b.name AS business_name
           FROM bookings bk
           JOIN businesses b ON bk.business_id = b.id
           WHERE bk.id = ?`
        )
        .get(bookingId) as
        | {
            id: number;
            customer_id: number;
            customer_name: string;
            status: BookingStatus;
            owner_id: number;
            business_name: string;
          }
        | undefined;

      if (!row) {
        res.status(404).json({ error: 'Service request not found.' });
        return;
      }
      if (row.customer_id !== req.user!.id) {
        res.status(403).json({ error: 'You can only cancel your own service requests.' });
        return;
      }
      if (row.status !== 'Pending') {
        res.status(400).json({
          error: 'Only Pending requests can be cancelled.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      db.prepare("UPDATE bookings SET status = 'Cancelled', updated_at = ? WHERE id = ?").run(
        nowIso,
        bookingId
      );

      const notifTitle = 'Request Cancelled';
      const notifMsg = `${row.customer_name} cancelled their request for ${row.business_name}.`;
      const notifRes = db
        .prepare(
          `INSERT INTO notifications (user_id, booking_id, title, message, type, is_read, created_at)
           VALUES (?, ?, ?, ?, 'request_cancelled', 0, ?)`
        )
        .run(row.owner_id, bookingId, notifTitle, notifMsg, nowIso);

      const ownerNotification = db
        .prepare(
          `SELECT n.id, n.user_id, n.booking_id, n.title, n.message, n.type, n.is_read, n.created_at,
                  bk.business_id, b.name AS business_name, b.category AS business_category, b.area AS business_area,
                  bk.customer_name, COALESCE(bk.customer_email, cu.email) AS customer_email,
                  bk.phone AS customer_phone, bk.preferred_date, bk.message AS request_details,
                  bk.status AS booking_status, bk.created_at AS booking_created_at
           FROM notifications n
           LEFT JOIN bookings bk ON n.booking_id = bk.id
           LEFT JOIN businesses b ON bk.business_id = b.id
           LEFT JOIN users cu ON bk.customer_id = cu.id
           WHERE n.id = ?`
        )
        .get(Number(notifRes.lastInsertRowid)) as unknown as Notification;

      const ownerUnreadRow = db
        .prepare('SELECT COUNT(*) AS unreadCount FROM notifications WHERE user_id = ? AND is_read = 0')
        .get(row.owner_id) as { unreadCount: number } | undefined;

      const updated = db
        .prepare(
          `SELECT bk.*, b.name AS business_name, b.category AS business_category,
                  b.area AS business_area, b.phone AS business_phone,
                  b.owner_id AS business_owner_id,
                  COALESCE(NULLIF(b.owner_display_name, ''), ou.name) AS business_owner_name,
                  b.owner_profile_image AS business_owner_profile_image
           FROM bookings bk
           JOIN businesses b ON bk.business_id = b.id
           LEFT JOIN users ou ON b.owner_id = ou.id
           WHERE bk.id = ?`
        )
        .get(bookingId);

      emitRealtimeEvent(row.owner_id, {
        type: 'notification',
        notification: ownerNotification,
        unreadCount: ownerUnreadRow?.unreadCount ?? 1,
      });
      emitRealtimeEvent(row.owner_id, { type: 'booking_updated', booking: updated });
      emitRealtimeEvent(row.customer_id, { type: 'booking_updated', booking: updated });

      res.json({ booking: updated });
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
          `SELECT bk.*, COALESCE(bk.customer_email, cu.email) AS customer_email,
                  b.name AS business_name, b.category AS business_category, b.area AS business_area
           FROM bookings bk
           JOIN businesses b ON bk.business_id = b.id
           LEFT JOIN users cu ON bk.customer_id = cu.id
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
    async (req: AuthenticatedRequest, res) => {
      const bookingId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(bookingId) || bookingId <= 0) {
        res.status(400).json({ error: 'Invalid booking ID.' });
        return;
      }

      const { status } = req.body ?? {};
      if (!VALID_BOOKING_STATUSES.includes(status as BookingStatus)) {
        res
          .status(400)
          .json({ error: 'Status must be "Pending", "Accepted", "Rejected", or "Completed".' });
        return;
      }

      const bookingRow = db
        .prepare(
          `SELECT bk.id, bk.customer_id, bk.customer_email, bk.preferred_date, bk.status AS current_status,
                  b.owner_id, b.name AS business_name
           FROM bookings bk
           JOIN businesses b ON bk.business_id = b.id
           WHERE bk.id = ?`
        )
        .get(bookingId) as
        | {
            id: number;
            customer_id: number;
            customer_email: string | null;
            preferred_date: string;
            current_status: BookingStatus;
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

      // Duplicate-notification guard: skip re-inserting notifications or re-sending email if status unchanged
      if (bookingRow.current_status === status) {
        const current = db
          .prepare(
            `SELECT bk.*, b.name AS business_name, b.category AS business_category,
                    b.area AS business_area, b.phone AS business_phone
             FROM bookings bk
             JOIN businesses b ON bk.business_id = b.id
             WHERE bk.id = ?`
          )
          .get(bookingId);
        res.json({ booking: current, notificationCreated: false, emailStatus: null });
        return;
      }

      const nowIso = new Date().toISOString();
      const rawAmount = req.body?.amount_paid;
      const numericAmount =
        typeof rawAmount === 'number' && Number.isFinite(rawAmount) && rawAmount >= 0
          ? rawAmount
          : null;
      if (status === 'Completed') {
        db.prepare(
          'UPDATE bookings SET status = ?, updated_at = ?, completed_at = COALESCE(completed_at, ?), amount_paid = COALESCE(?, amount_paid) WHERE id = ?'
        ).run(status, nowIso, nowIso, numericAmount, bookingId);
      } else if (status === 'Accepted') {
        db.prepare(
          'UPDATE bookings SET status = ?, updated_at = ?, accepted_at = COALESCE(accepted_at, ?) WHERE id = ?'
        ).run(status, nowIso, nowIso, bookingId);
      } else if (status === 'Rejected') {
        db.prepare(
          'UPDATE bookings SET status = ?, updated_at = ?, rejected_at = COALESCE(rejected_at, ?) WHERE id = ?'
        ).run(status, nowIso, nowIso, bookingId);
      } else {
        db.prepare('UPDATE bookings SET status = ?, updated_at = ? WHERE id = ?').run(
          status,
          nowIso,
          bookingId
        );
      }

      let notificationCreated = false;
      let emailStatus = null;

      if (status === 'Accepted' || status === 'Rejected' || status === 'Completed') {
        const notifMeta: { title: string; message: string; type: NotificationType } =
          status === 'Accepted'
            ? {
                title: 'Request Accepted',
                message: `Your request has been accepted by ${bookingRow.business_name}.`,
                type: 'request_accepted',
              }
            : status === 'Rejected'
              ? {
                  title: 'Request Rejected',
                  message: `Your request has been rejected by ${bookingRow.business_name}.`,
                  type: 'request_rejected',
                }
              : {
                  title: 'Service Completed',
                  message: `Your service request from ${bookingRow.business_name} has been completed.`,
                  type: 'request_completed',
                };

        // Prevent duplicate notification rows for the same booking + notification type
        const existingNotif = db
          .prepare('SELECT id FROM notifications WHERE user_id = ? AND booking_id = ? AND type = ?')
          .get(bookingRow.customer_id, bookingId, notifMeta.type) as { id: number } | undefined;

        if (!existingNotif) {
          const notifResult = db
            .prepare(
              `INSERT INTO notifications (user_id, booking_id, title, message, type, is_read, created_at)
               VALUES (?, ?, ?, ?, ?, 0, ?)`
            )
            .run(
              bookingRow.customer_id,
              bookingId,
              notifMeta.title,
              notifMeta.message,
              notifMeta.type,
              nowIso
            );

          notificationCreated = true;

          const customerNotif = db
            .prepare(
              'SELECT id, user_id, booking_id, title, message, type, is_read, created_at FROM notifications WHERE id = ?'
            )
            .get(Number(notifResult.lastInsertRowid)) as unknown as Notification;

          const customerUnreadRow = db
            .prepare('SELECT COUNT(*) AS unreadCount FROM notifications WHERE user_id = ? AND is_read = 0')
            .get(bookingRow.customer_id) as { unreadCount: number } | undefined;

          // Push real-time notification immediately to the customer
          emitRealtimeEvent(bookingRow.customer_id, {
            type: 'notification',
            notification: customerNotif,
            unreadCount: customerUnreadRow?.unreadCount ?? 1,
          });
        }

        // Send actual email to customer's registered email address and capture truthful delivery status
        const customerRow = db
          .prepare('SELECT name, email FROM users WHERE id = ?')
          .get(bookingRow.customer_id) as { name: string; email: string } | undefined;

        const targetEmail = customerRow?.email || bookingRow.customer_email || '';
        emailStatus = await sendBookingStatusEmail({
          customerEmail: targetEmail,
          customerName: customerRow?.name || 'Customer',
          businessName: bookingRow.business_name,
          preferredDate: bookingRow.preferred_date,
          status,
          requestId: bookingId,
        });
      }

      const updated = db
        .prepare(
          `SELECT bk.*, b.name AS business_name, b.category AS business_category,
                  b.area AS business_area, b.phone AS business_phone
           FROM bookings bk
           JOIN businesses b ON bk.business_id = b.id
           WHERE bk.id = ?`
        )
        .get(bookingId);

      // Push live booking status update to BOTH customer and owner so neither needs to refresh
      emitRealtimeEvent(bookingRow.customer_id, {
        type: 'booking_updated',
        booking: updated,
      });
      emitRealtimeEvent(bookingRow.owner_id, {
        type: 'booking_updated',
        booking: updated,
      });

      res.json({ booking: updated, notificationCreated, emailStatus });
    }
  );

  // =========================================================================
  // 5. TWO-WAY REAL-TIME NOTIFICATIONS ROUTES
  // =========================================================================

  /**
   * GET /api/notifications/:userId
   * Fetches all notifications for the logged-in user (newest first) along with unread count.
   * Preserves full history so offline users see missed notifications immediately on next login.
   */
  app.get('/api/notifications/:userId', requireAuth, (req: AuthenticatedRequest, res) => {
    const targetUserId = Number.parseInt(req.params.userId, 10);
    if (!Number.isInteger(targetUserId) || targetUserId !== req.user!.id) {
      res.status(403).json({ error: 'You can only view your own notifications.' });
      return;
    }

    const notifications = db
      .prepare(
        `SELECT n.id, n.user_id, n.booking_id, n.title, n.message, n.type, n.is_read, n.created_at,
                bk.business_id, b.name AS business_name, b.category AS business_category, b.area AS business_area,
                bk.customer_name, COALESCE(bk.customer_email, cu.email) AS customer_email,
                bk.phone AS customer_phone, bk.preferred_date, bk.message AS request_details,
                bk.status AS booking_status, bk.created_at AS booking_created_at
         FROM notifications n
         LEFT JOIN bookings bk ON n.booking_id = bk.id
         LEFT JOIN businesses b ON bk.business_id = b.id
         LEFT JOIN users cu ON bk.customer_id = cu.id
         WHERE n.user_id = ?
           AND (n.booking_id IS NULL OR b.owner_id = ? OR bk.customer_id = ?)
         ORDER BY n.id DESC`
      )
      .all(req.user!.id, req.user!.id, req.user!.id);

    const unreadRow = db
      .prepare(
        `SELECT COUNT(*) AS unreadCount
         FROM notifications n
         LEFT JOIN bookings bk ON n.booking_id = bk.id
         LEFT JOIN businesses b ON bk.business_id = b.id
         WHERE n.user_id = ?
           AND n.is_read = 0
           AND (n.booking_id IS NULL OR b.owner_id = ? OR bk.customer_id = ?)`
      )
      .get(req.user!.id, req.user!.id, req.user!.id) as { unreadCount: number } | undefined;

    res.json({
      notifications,
      unreadCount: unreadRow?.unreadCount ?? 0,
    });
  });

  /**
   * PATCH /api/notifications/:id/read
   * Marks a single notification owned by the logged-in user as read and syncs open tabs.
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

    const unreadRow = db
      .prepare('SELECT COUNT(*) AS unreadCount FROM notifications WHERE user_id = ? AND is_read = 0')
      .get(req.user!.id) as { unreadCount: number } | undefined;

    emitRealtimeEvent(req.user!.id, {
      type: 'notifications_read',
      notificationId,
      unreadCount: unreadRow?.unreadCount ?? 0,
    });

    res.json({ updated: true, id: notificationId, unreadCount: unreadRow?.unreadCount ?? 0 });
  });

  /**
   * PATCH /api/notifications/user/:userId/read-all
   * Marks all notifications for the logged-in user as read and syncs open tabs.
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

      emitRealtimeEvent(req.user!.id, {
        type: 'notifications_read',
        all: true,
        unreadCount: 0,
      });

      res.json({ updated: true, unreadCount: 0 });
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
