import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getDb } from './db.ts';
import type { AuthUser, UserRole } from '../src/types/marketplace.ts';

export const SESSION_COOKIE_NAME = 'marketplace_session';
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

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
      `SELECT u.id, u.name, u.email, u.role, u.phone, u.address, u.profile_image, s.expires_at
       FROM sessions s
       JOIN users u ON s.user_id = u.id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | (AuthUser & {
        expires_at: string;
      })
    | undefined;

  if (!row) return null;

  if (Date.now() > new Date(row.expires_at).getTime()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    phone: row.phone || '',
    address: row.address || '',
    profile_image: row.profile_image,
  };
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

  const user = lookupSessionUser(extracted.token);
  if (!user) {
    if (extracted.source === 'cookie') {
      clearSessionCookie(res);
    }
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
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
