/**
 * Utility helpers for Indian Standard Time (Asia/Kolkata) operating status.
 * Supports both 24-hour ("09:00", "21:30") and 12-hour ("9:00 AM", "9:30 PM") formats,
 * as well as standard daytime and overnight operating windows.
 */

export type ShopLiveStatus = 'Open' | 'Closed';

/**
 * Returns the current hour and minute in IST (Asia/Kolkata) using
 * Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour12: false, ... }),
 * with a deterministic UTC+5:30 calculation fallback.
 */
export function getCurrentIstTime(now: Date = new Date()): {
  hours: number;
  minutes: number;
  minutesSinceMidnight: number;
  formattedTime: string;
} {
  let hours: number;
  let minutes: number;

  try {
    const parts = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(now);

    const rawHour = parts.find((p) => p.type === 'hour')?.value;
    const rawMinute = parts.find((p) => p.type === 'minute')?.value;

    if (rawHour !== undefined && rawMinute !== undefined) {
      hours = Number.parseInt(rawHour, 10) % 24;
      minutes = Number.parseInt(rawMinute, 10) % 60;
    } else {
      throw new Error('Missing time parts');
    }
  } catch {
    // Reliable fallback: convert UTC timestamp directly to IST (UTC + 5 hours 30 minutes)
    const istMs = now.getTime() + 330 * 60_000;
    const istDate = new Date(istMs);
    hours = istDate.getUTCHours();
    minutes = istDate.getUTCMinutes();
  }

  let formattedTime: string;
  try {
    const label = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(now);
    formattedTime = `${label.toUpperCase()} IST`;
  } catch {
    const period = hours >= 12 ? 'PM' : 'AM';
    const h12 = hours % 12 === 0 ? 12 : hours % 12;
    formattedTime = `${h12}:${String(minutes).padStart(2, '0')} ${period} IST`;
  }

  return {
    hours,
    minutes,
    minutesSinceMidnight: hours * 60 + minutes,
    formattedTime,
  };
}

/**
 * Parses either a 24-hour ("09:00", "21:30", "09:00:00") or 12-hour ("9:00 AM", "9:30 PM", "12:00 AM")
 * time string into total minutes since midnight (0 to 1439).
 * Returns null if the string cannot be parsed.
 */
export function parseTimeToMinutesStrict(timeStr: string): number | null {
  const cleaned = (timeStr || '')
    .replace(/\u202f|\u00a0/g, ' ')
    .trim()
    .toUpperCase();

  if (!cleaned) return null;

  // 12-hour format: e.g. "9:00 AM", "09:30PM", "12:15 AM", "9 AM"
  const match12 = /^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*(AM|PM)$/.exec(cleaned);
  if (match12) {
    let hours = Number.parseInt(match12[1], 10);
    const minutes = Number.parseInt(match12[2] ?? '0', 10);
    const period = match12[3];

    if (hours < 1 || hours > 12 || minutes < 0 || minutes > 59) return null;
    if (period === 'AM') {
      hours = hours === 12 ? 0 : hours;
    } else {
      hours = hours === 12 ? 12 : hours + 12;
    }
    return hours * 60 + minutes;
  }

  // 24-hour format: e.g. "09:00", "9:30", "21:30", "21:30:00", "24:00"
  const match24 = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(cleaned);
  if (match24) {
    let hours = Number.parseInt(match24[1], 10);
    const minutes = Number.parseInt(match24[2], 10);
    if (minutes < 0 || minutes > 59) return null;
    if (hours === 24 && minutes === 0) return 0;
    if (hours < 0 || hours > 23) return null;
    return hours * 60 + minutes;
  }

  return null;
}

/**
 * Parses a time string into total minutes since midnight (defaults to 0 if unparseable).
 */
export function parseTimeToMinutes(timeStr: string): number {
  return parseTimeToMinutesStrict(timeStr) ?? 0;
}

/**
 * Dedicated live IST status helper.
 * Compares the shop's opening and closing times against the current live IST (Asia/Kolkata) clock:
 * - Standard daytime hours (e.g. 09:00 to 21:00): openMinutes <= currentMinutes < closeMinutes
 * - Overnight hours (e.g. 18:00 to 02:00): currentMinutes >= openMinutes || currentMinutes < closeMinutes
 * - Equal open/close times (e.g. 00:00 to 00:00): treated as 24-hour open service
 * - Supports both 24-hour ("09:00", "21:30") and 12-hour ("9:00 AM", "9:30 PM") strings
 */
export function getShopLiveStatus(
  openTime: string,
  closeTime: string,
  now: Date = new Date()
): ShopLiveStatus {
  const openMinutes = parseTimeToMinutesStrict(openTime);
  const closeMinutes = parseTimeToMinutesStrict(closeTime);

  if (openMinutes === null || closeMinutes === null) {
    return 'Closed';
  }

  const { minutesSinceMidnight: currentMinutes } = getCurrentIstTime(now);

  // 24-hour shop when opening and closing minutes are identical
  if (openMinutes === closeMinutes) {
    return 'Open';
  }

  // Standard daytime window (e.g. 09:00 -> 21:00)
  if (closeMinutes > openMinutes) {
    return currentMinutes >= openMinutes && currentMinutes < closeMinutes ? 'Open' : 'Closed';
  }

  // Overnight window (e.g. 18:00 -> 02:00)
  return currentMinutes >= openMinutes || currentMinutes < closeMinutes ? 'Open' : 'Closed';
}

/**
 * Boolean convenience wrapper around getShopLiveStatus (kept for API & server compatibility).
 */
export function isBusinessOpenInIst(
  openingTime: string,
  closingTime: string,
  now: Date = new Date()
): boolean {
  return getShopLiveStatus(openingTime, closingTime, now) === 'Open';
}

/**
 * Formats a 24-hour or 12-hour time string into clean 12-hour display (e.g. "09:30" -> "9:30 AM").
 */
export function formatTime12Hour(timeStr: string): string {
  const totalMinutes = parseTimeToMinutesStrict(timeStr);
  if (totalMinutes === null) return timeStr;
  const hours24 = Math.floor(totalMinutes / 60);
  const minutes = String(totalMinutes % 60).padStart(2, '0');
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${minutes} ${period}`;
}

/**
 * Formats operating hours for display, e.g., "9:30 AM – 6:00 PM IST".
 */
export function formatOperatingHours(openingTime: string, closingTime: string): string {
  return `${formatTime12Hour(openingTime)} – ${formatTime12Hour(closingTime)} IST`;
}

export interface ShopStatusSummary {
  status: ShopLiveStatus;
  isOpen: boolean;
  /** Compact unified status label, e.g. "Open · 9:00 AM – 7:30 PM" or "Closed · Opens at 8:00 AM". */
  badgeLabel: string;
  /** Full formatted hours string including IST suffix. */
  hoursLabel: string;
  /** Opening time formatted as 12-hour string, e.g. "9:00 AM". */
  opensAt: string;
  /** Closing time formatted as 12-hour string, e.g. "7:30 PM". */
  closesAt: string;
}

/**
 * Unified live IST status summary shared by demo shops and user-registered shops
 * across Home cards, Customer Portal cards, search results, modals, and Owner Portal.
 */
export function getShopStatusSummary(
  openTime: string,
  closeTime: string,
  now: Date = new Date()
): ShopStatusSummary {
  const openMinutes = parseTimeToMinutesStrict(openTime);
  const closeMinutes = parseTimeToMinutesStrict(closeTime);
  const status = getShopLiveStatus(openTime, closeTime, now);
  const isOpen = status === 'Open';
  const opensAt = formatTime12Hour(openTime);
  const closesAt = formatTime12Hour(closeTime);

  if (openMinutes !== null && closeMinutes !== null && openMinutes === closeMinutes) {
    return {
      status: 'Open',
      isOpen: true,
      badgeLabel: 'Open · 24 Hours',
      hoursLabel: 'Open 24 Hours (IST)',
      opensAt,
      closesAt,
    };
  }

  return {
    status,
    isOpen,
    badgeLabel: isOpen
      ? `Open · ${opensAt} – ${closesAt}`
      : `Closed · Opens at ${opensAt}`,
    hoursLabel: formatOperatingHours(openTime, closeTime),
    opensAt,
    closesAt,
  };
}

/**
 * Formats an exact Date or ISO string into a crisp IST receipt timestamp,
 * e.g. "21 Dec 2026, 7:20 PM IST".
 */
export function formatIstReceiptTimestamp(input: Date | string = new Date()): string {
  const date = typeof input === 'string' ? new Date(input) : input;
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;

  try {
    const datePart = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(safeDate);

    const timePart = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
      .format(safeDate)
      .toUpperCase();

    return `${datePart}, ${timePart} IST`;
  } catch {
    const istDate = new Date(safeDate.getTime() + 330 * 60_000);
    const months = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ];
    const h24 = istDate.getUTCHours();
    const min = String(istDate.getUTCMinutes()).padStart(2, '0');
    const period = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${istDate.getUTCDate()} ${months[istDate.getUTCMonth()]} ${istDate.getUTCFullYear()}, ${h12}:${min} ${period} IST`;
  }
}

