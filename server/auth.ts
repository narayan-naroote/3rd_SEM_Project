import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getDb } from './db.ts';
import type { AuthUser, UserRole } from '../src/types/marketplace.ts';

export const SESSION_COOKIE_NAME = 'marketplace_session';
export const AUTH_USER_TABLE = 'users';
export const AUTH_STORAGE_LABEL = `sqlite:marketplace.db (table: ${AUTH_USER_TABLE})`;
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isAuthDebugEnabled(): boolean {
  return process.env.DEBUG_AUTH === 'true' || process.env.NODE_ENV !== 'production';
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export interface StoredUserRecord {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  phone: string | null;
  address: string | null;
  city: string | null;
  bio: string | null;
  profile_image: string;
  created_at: string;
}

export function getDefaultAvatarUrl(role: UserRole): string {
  return role === 'owner' ? '/defaults/avatar-owner.svg' : '/defaults/avatar-customer.svg';
}

export function mapRecordToAuthUser(row: Omit<StoredUserRecord, 'password_hash'>): AuthUser {
  const safeRole: UserRole = row.role === 'owner' ? 'owner' : 'customer';
  const rawImg = typeof row.profile_image === 'string' ? row.profile_image.trim() : '';
  const avatar =
    !rawImg ||
    (safeRole === 'customer' &&
      rawImg === '/src/assets/images/owner_avatar_default_1797527271024.jpg')
      ? getDefaultAvatarUrl(safeRole)
      : rawImg;
  const safeEmail = typeof row.email === 'string' ? normalizeEmail(row.email) : '';
  const safeName = typeof row.name === 'string' ? row.name.trim() : '';
  return {
    id: row.id,
    name: safeName,
    email: safeEmail,
    role: safeRole,
    phone: typeof row.phone === 'string' ? row.phone : '',
    address: typeof row.address === 'string' ? row.address : '',
    city: typeof row.city === 'string' ? row.city : '',
    bio: typeof row.bio === 'string' ? row.bio : '',
    profile_image: avatar,
    avatar,
    createdAt: row.created_at || new Date().toISOString(),
  };
}

export function getSavedUserCount(): number {
  const db = getDb();
  const row = db
    .prepare(`SELECT COUNT(*) AS count FROM ${AUTH_USER_TABLE}`)
    .get() as { count: number } | undefined;
  return row ? Number(row.count) : 0;
}

export function findUserRecordByEmail(rawEmail: string): StoredUserRecord | undefined {
  const db = getDb();
  const normalized = normalizeEmail(rawEmail);
  return db
    .prepare(
      `SELECT id, name, email, password_hash, role, phone, address, city, bio, profile_image, created_at
       FROM ${AUTH_USER_TABLE}
       WHERE LOWER(TRIM(email)) = ?`
    )
    .get(normalized) as StoredUserRecord | undefined;
}

export interface AuthServiceDebugInfo {
  storage: string;
  totalUsers: number;
}

export type AuthServiceResult =
  | {
      ok: true;
      user: AuthUser;
      token: string;
      debug?: AuthServiceDebugInfo;
    }
  | {
      ok: false;
      status: number;
      code:
        | 'VALIDATION_ERROR'
        | 'INVALID_EMAIL'
        | 'EMAIL_EXISTS'
        | 'EMAIL_NOT_FOUND'
        | 'WRONG_PASSWORD'
        | 'STORAGE_ERROR';
      error: string;
      debug?: AuthServiceDebugInfo;
    };

/**
 * Single shared Sign-Up path writing normalized user records to SQLite `users` table.
 * Verifies persistence by reading the inserted row back before returning success.
 */
export function registerUserRecord(input: {
  name: unknown;
  email: unknown;
  password: unknown;
  role: unknown;
  profileImage?: string;
}): AuthServiceResult {
  const debugEnabled = isAuthDebugEnabled();
  const { name, email, password, role, profileImage = '' } = input;

  if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: 'Full name is required (max 100 characters).',
    };
  }
  if (typeof email !== 'string' || !EMAIL_REGEX.test(normalizeEmail(email))) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_EMAIL',
      error: 'Please enter a valid email address (e.g. name@example.com).',
    };
  }
  const passwordError = validatePasswordStrength(password);
  if (passwordError) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: passwordError,
    };
  }
  const validRole: UserRole | null = role === 'customer' || role === 'owner' ? role : null;
  if (!validRole) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: 'Role must be either "customer" or "owner".',
    };
  }

  const normalizedEmail = normalizeEmail(email);

  try {
    const existing = findUserRecordByEmail(normalizedEmail);
    if (existing) {
      return {
        ok: false,
        status: 409,
        code: 'EMAIL_EXISTS',
        error: 'An account with this email already exists. Please sign in instead.',
        debug: debugEnabled
          ? { storage: AUTH_STORAGE_LABEL, totalUsers: getSavedUserCount() }
          : undefined,
      };
    }

    const db = getDb();
    const passwordHash = hashPassword(password as string);
    const createdAt = new Date().toISOString();
    const finalAvatar = profileImage.trim() || getDefaultAvatarUrl(validRole);

    const insertResult = db
      .prepare(
        `INSERT INTO ${AUTH_USER_TABLE}
         (name, email, password_hash, role, phone, address, city, bio, profile_image, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        name.trim(),
        normalizedEmail,
        passwordHash,
        validRole,
        '',
        '',
        '',
        '',
        finalAvatar,
        createdAt
      );

    // Confirm the write actually persisted in the single shared table
    const persisted = db
      .prepare(
        `SELECT id, name, email, role, phone, address, city, bio, profile_image, created_at
         FROM ${AUTH_USER_TABLE}
         WHERE id = ?`
      )
      .get(Number(insertResult.lastInsertRowid)) as
      | Omit<StoredUserRecord, 'password_hash'>
      | undefined;

    if (!persisted) {
      return {
        ok: false,
        status: 500,
        code: 'STORAGE_ERROR',
        error: 'Account could not be confirmed in database storage. Please try again.',
      };
    }

    const user = mapRecordToAuthUser(persisted);
    const token = createAuthToken(user);
    const totalUsers = getSavedUserCount();

    if (debugEnabled) {
      console.log(
        `[DEBUG_AUTH][REGISTER] storage=${AUTH_STORAGE_LABEL} totalUsers=${totalUsers} role=${user.role} email=${user.email}`
      );
    }

    return {
      ok: true,
      user,
      token,
      debug: debugEnabled ? { storage: AUTH_STORAGE_LABEL, totalUsers } : undefined,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes('UNIQUE constraint failed')) {
      return {
        ok: false,
        status: 409,
        code: 'EMAIL_EXISTS',
        error: 'An account with this email already exists. Please sign in instead.',
      };
    }
    console.error('[AUTH][REGISTER_ERROR]', err);
    return {
      ok: false,
      status: 500,
      code: 'STORAGE_ERROR',
      error: 'Unable to save your account right now due to a database error. Please try again.',
    };
  }
}

/**
 * Single shared Sign-In path reading from the exact same SQLite `users` table.
 * Distinguishes clearly between no account found, wrong password, and DB/storage errors.
 * Never filters by role so both customers and owners sign in seamlessly.
 */
export function authenticateUser(input: {
  email: unknown;
  password: unknown;
}): AuthServiceResult {
  const debugEnabled = isAuthDebugEnabled();
  const { email, password } = input;

  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: 'Please enter both your email address and password.',
    };
  }

  const normalizedEmail = normalizeEmail(email);
  if (!EMAIL_REGEX.test(normalizedEmail)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_EMAIL',
      error: 'Please enter a valid email address.',
    };
  }

  try {
    const totalUsers = getSavedUserCount();
    const row = findUserRecordByEmail(normalizedEmail);

    if (!row) {
      if (debugEnabled) {
        console.log(
          `[DEBUG_AUTH][LOGIN] storage=${AUTH_STORAGE_LABEL} totalUsers=${totalUsers} result=EMAIL_NOT_FOUND email=${normalizedEmail}`
        );
      }
      return {
        ok: false,
        status: 401,
        code: 'EMAIL_NOT_FOUND',
        error:
          'No account found with this email address. Please check the spelling or create an account.',
        debug: debugEnabled ? { storage: AUTH_STORAGE_LABEL, totalUsers } : undefined,
      };
    }

    if (!verifyPassword(password, row.password_hash)) {
      if (debugEnabled) {
        console.log(
          `[DEBUG_AUTH][LOGIN] storage=${AUTH_STORAGE_LABEL} totalUsers=${totalUsers} result=WRONG_PASSWORD email=${normalizedEmail}`
        );
      }
      return {
        ok: false,
        status: 401,
        code: 'WRONG_PASSWORD',
        error: 'Incorrect password for this account. Please try again.',
        debug: debugEnabled ? { storage: AUTH_STORAGE_LABEL, totalUsers } : undefined,
      };
    }

    const user = mapRecordToAuthUser(row);
    const token = createAuthToken(user);

    if (debugEnabled) {
      console.log(
        `[DEBUG_AUTH][LOGIN] storage=${AUTH_STORAGE_LABEL} totalUsers=${totalUsers} result=OK role=${user.role} email=${user.email}`
      );
    }

    return {
      ok: true,
      user,
      token,
      debug: debugEnabled ? { storage: AUTH_STORAGE_LABEL, totalUsers } : undefined,
    };
  } catch (err) {
    console.error('[AUTH][LOGIN_ERROR]', err);
    return {
      ok: false,
      status: 500,
      code: 'STORAGE_ERROR',
      error: 'Unable to sign in right now due to a database error. Please try again.',
    };
  }
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  authToken?: string;
}

/**
 * Hashes a plain-text password using Node.js scrypt with a unique random 16-byte salt.
 * Plain-text passwords are NEVER stored in the database.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derivedKey}`;
}

/**
 * Verifies a plain-text password against a stored "salt:hash" string in constant time.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;

  try {
    const keyBuffer = Buffer.from(keyHex, 'hex');
    const derivedBuffer = crypto.scryptSync(password, salt, 64);
    if (keyBuffer.length !== derivedBuffer.length) return false;
    return crypto.timingSafeEqual(keyBuffer, derivedBuffer);
  } catch {
    return false;
  }
}

/**
 * Enforces strong password security requirements for new registrations:
 * - At least 8 characters (max 128)
 * - Uppercase, lowercase, digit, and special character
 */
export function validatePasswordStrength(password: unknown): string | null {
  if (typeof password !== 'string') {
    return 'Password is required.';
  }
  if (password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (password.length > 128) {
    return 'Password must be 128 characters or fewer.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must include at least one uppercase letter (A-Z).';
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must include at least one lowercase letter (a-z).';
  }
  if (!/[0-9]/.test(password)) {
    return 'Password must include at least one number (0-9).';
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return 'Password must include at least one special character (e.g. !@#$%).';
  }
  return null;
}

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

/**
 * Creates a cryptographically random opaque session token stored hashed in SQLite
 * so login sessions remain valid across page reloads and server restarts.
 */
export function createAuthToken(user: AuthUser): string {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(rawToken);
  const nowIso = new Date().toISOString();
  const expiresIso = new Date(Date.now() + TOKEN_TTL_MS).toISOString();

  const db = getDb();
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
  ).run(tokenHash, user.id, expiresIso, nowIso);

  return rawToken;
}

/**
 * Deletes a session token from SQLite upon logout (true server-side revocation).
 */
export function revokeAuthToken(rawToken: string): void {
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashSessionToken(rawToken));
}

function isSecureRequest(req?: Request): boolean {
  if (!req) return true;
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim().toLowerCase() === 'https') {
    return true;
  }
  return false;
}

/**
 * Sets the persistent HttpOnly session cookie compatible with both HTTPS preview iframes
 * (SameSite=None; Secure; Partitioned) and local HTTP development (SameSite=Lax).
 */
export function setSessionCookie(res: Response, token: string, req?: Request): void {
  const maxAgeSeconds = Math.floor(TOKEN_TTL_MS / 1000);
  const secure = isSecureRequest(req);
  const attrs = secure
    ? `Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=None; Partitioned`
    : `Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; SameSite=Lax`;
  res.setHeader('Set-Cookie', `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; ${attrs}`);
}

/**
 * Clears the persistent HttpOnly session cookie on logout.
 */
export function clearSessionCookie(res: Response, req?: Request): void {
  const secure = isSecureRequest(req);
  const attrs = secure
    ? 'Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned'
    : 'Path=/; Max-Age=0; HttpOnly; SameSite=Lax';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE_NAME}=; ${attrs}`);
}

function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function extractToken(req: Request): { token: string; source: 'bearer' | 'cookie' } | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice('Bearer '.length).trim();
    if (token) return { token, source: 'bearer' };
  }

  const cookies = parseCookieHeader(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    return { token: cookieToken, source: 'cookie' };
  }

  return null;
}

function isSameOriginOrCustomHeader(req: Request): boolean {
  const customHeader = req.headers['x-requested-with'];
  if (typeof customHeader === 'string' && customHeader.length > 0) {
    return true;
  }

  const origin = req.headers.origin;
  if (!origin || typeof origin !== 'string') return false;

  try {
    const originHost = new URL(origin).host.toLowerCase();
    const forwardedHost =
      typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host'].split(',')[0].trim().toLowerCase()
        : '';
    const host = typeof req.headers.host === 'string' ? req.headers.host.toLowerCase() : '';
    return originHost === forwardedHost || originHost === host;
  } catch {
    return false;
  }
}

/**
 * Looks up a valid, unexpired session in SQLite and returns the authenticated user.
 */
function lookupSessionUser(rawToken: string): AuthUser | null {
  const db = getDb();
  const tokenHash = hashSessionToken(rawToken);
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.role, u.phone, u.address, u.city, u.bio, u.profile_image, u.created_at, s.expires_at
       FROM sessions s
       JOIN ${AUTH_USER_TABLE} u ON s.user_id = u.id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | (Omit<StoredUserRecord, 'password_hash'> & {
        expires_at: string;
      })
    | undefined;

  if (!row) return null;

  if (Date.now() > new Date(row.expires_at).getTime()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  return mapRecordToAuthUser(row);
}

/**
 * Express middleware that verifies either Authorization Bearer token or persistent HttpOnly cookie,
 * enforces CSRF protection for cookie-authenticated mutating requests, and loads the user from SQLite.
 */
export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const extracted = extractToken(req);
  if (!extracted) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase());
  if (extracted.source === 'cookie' && isMutating && !isSameOriginOrCustomHeader(req)) {
    res.status(403).json({ error: 'Request blocked by origin security check.' });
    return;
  }

  let user: AuthUser | null;
  try {
    user = lookupSessionUser(extracted.token);
  } catch (err) {
    console.error('[AUTH][SESSION_LOOKUP_ERROR]', err);
    res.status(503).json({
      code: 'STORAGE_ERROR',
      error: 'Unable to load your account information right now. Please try again.',
    });
    return;
  }

  if (!user) {
    if (extracted.source === 'cookie') {
      clearSessionCookie(res, req);
    }
    res.status(401).json({
      code: 'SESSION_EXPIRED',
      error: 'Session expired or invalid. Please sign in again.',
    });
    return;
  }

  req.user = user;
  req.authToken = extracted.token;
  next();
}

/**
 * Express middleware that enforces a specific user role ('customer' or 'owner').
 */
export function requireRole(role: UserRole) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.user.role !== role) {
      res.status(403).json({
        error: `Access denied. This action requires a ${role} account.`,
      });
      return;
    }
    next();
  };
}
