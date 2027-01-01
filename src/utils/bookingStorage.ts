import type { Booking, ShopId } from '../types/marketplace';

/**
 * Consistent localStorage key used to persist customer service requests alongside shops.
 */
export const LOCAL_MARKETPLACE_BOOKINGS_KEY = 'local_marketplace_bookings';

export interface RequestReceiptData {
  requestId: string;
  shopName: string;
  ownerName: string;
  serviceRequested: string;
  preferredSlot?: string;
  submittedAtIst: string;
}

/**
 * Generates a realistic receipt-style request ID (e.g. "#REQ-4821") for numeric or string IDs.
 */
export function formatRequestId(bookingId: ShopId): string {
  const raw = String(bookingId);
  const parsed = Number(raw);
  if (Number.isFinite(parsed) && /^\d+$/.test(raw)) {
    const num = Math.abs(Math.trunc(parsed));
    const code = num < 1000 ? 1000 + ((num * 7919) % 8999) : num % 10000;
    return `#REQ-${String(code).padStart(4, '0')}`;
  }

  let hash = 0;
  for (let i = 0; i < raw.length; i += 1) {
    hash = (hash * 31 + raw.charCodeAt(i)) % 9000;
  }
  return `#REQ-${String(1000 + Math.abs(hash)).padStart(4, '0')}`;
}

/**
 * Loads persisted customer bookings from localStorage.
 * Optionally filters to a specific customer ID.
 */
export function loadBookingsFromStorage(customerId?: number): Booking[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(LOCAL_MARKETPLACE_BOOKINGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const all = parsed as Booking[];
    return customerId !== undefined
      ? all.filter((entry) => String(entry.customer_id) === String(customerId))
      : all;
  } catch (err) {
    console.warn('[Storage] Failed to parse local_marketplace_bookings:', err);
    return [];
  }
}

/**
 * Saves a newly submitted booking to localStorage under 'local_marketplace_bookings'.
 * Throws if writing fails so callers can avoid showing false success confirmation.
 */
export function saveBookingToStorage(booking: Booking): Booking[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return [booking];
  }

  const existing = loadBookingsFromStorage();
  const next = [booking, ...existing.filter((item) => String(item.id) !== String(booking.id))];
  window.localStorage.setItem(LOCAL_MARKETPLACE_BOOKINGS_KEY, JSON.stringify(next));
  return next;
}

/**
 * Updates a locally saved booking status (e.g., Accepted / Completed) if present in localStorage.
 */
export function updateBookingStatusInStorage(bookingId: ShopId, status: Booking['status']): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const existing = loadBookingsFromStorage();
    const target = String(bookingId);
    const changed = existing.some((item) => String(item.id) === target && item.status !== status);
    if (!changed) return;
    const next = existing.map((item) =>
      String(item.id) === target ? { ...item, status } : item
    );
    window.localStorage.setItem(LOCAL_MARKETPLACE_BOOKINGS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors on status patch
  }
}

/**
 * Merges server bookings with any locally persisted bookings, keeping newest first
 * and preferring the server version (e.g., latest Accepted/Completed status) when IDs match.
 */
export function mergeBookings(serverBookings: Booking[], localBookings: Booking[]): Booking[] {
  const byId = new Map<string, Booking>();
  for (const local of localBookings) {
    byId.set(String(local.id), local);
  }
  for (const server of serverBookings) {
    byId.set(String(server.id), server);
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}
