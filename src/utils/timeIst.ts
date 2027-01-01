import type { DayHours, DayOfWeekKey, WeeklyHours } from '../types/marketplace';

/**
 * Utility helpers for accurate Indian Standard Time (Asia/Kolkata) live operating hours.
 * Supports:
 * - Both 24-hour ("09:00", "21:30", "24:00") and 12-hour ("9:00 AM", "9:30 PM") formats
 * - Standard daytime windows and cross-midnight (overnight) operating windows
 * - Different operating hours (or Closed) per day of the week via weeklyHours
 * - Automatic spillover check for yesterday's overnight shift (e.g. Sat 6 PM – 2 AM checked Sun 1 AM)
 */

export type ShopLiveStatus = 'Open' | 'Closed';

export const DAY_ORDER_MON_FIRST: DayOfWeekKey[] = [
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
  'sun',
];

const WEEKDAY_INDEX_KEYS: DayOfWeekKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export const DAY_LABELS: Record<DayOfWeekKey, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

export const DAY_SHORT_LABELS: Record<DayOfWeekKey, string> = {
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  sat: 'Sat',
  sun: 'Sun',
};

const SHORT_WEEKDAY_TO_KEY: Record<string, DayOfWeekKey> = {
  sun: 'sun',
  mon: 'mon',
  tue: 'tue',
  wed: 'wed',
  thu: 'thu',
  fri: 'fri',
  sat: 'sat',
};

/**
 * Safely parses a weekly_hours value stored as JSON string or object.
 */
export function parseWeeklyHours(raw: unknown): WeeklyHours | null {
  if (!raw) return null;
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      obj = JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return null;
  }

  const record = obj as Record<string, unknown>;
  const normalized: WeeklyHours = {};
  let hasAny = false;

  for (const key of WEEKDAY_INDEX_KEYS) {
    const entry = record[key];
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Partial<DayHours>;
    if (item.closed === true) {
      normalized[key] = {
        open: typeof item.open === 'string' ? item.open : '09:00',
        close: typeof item.close === 'string' ? item.close : '18:00',
        closed: true,
      };
      hasAny = true;
    } else if (typeof item.open === 'string' && typeof item.close === 'string') {
      if (
        parseTimeToMinutesStrict(item.open) !== null &&
        parseTimeToMinutesStrict(item.close) !== null
      ) {
        normalized[key] = {
          open: item.open.trim(),
          close: item.close.trim(),
          closed: false,
        };
        hasAny = true;
      }
    }
  }

  return hasAny ? normalized : null;
}

/**
 * Returns the exact milliseconds remaining until the next whole minute rollover in IST,
 * ensuring the live clock flips shops between OPEN NOW and CLOSED right on time.
 */
export function msUntilNextMinute(now: Date = new Date()): number {
  const remainder = now.getTime() % 60_000;
  return Math.max(250, 60_000 - remainder + 50);
}

/**
 * Returns the current hour, minute, weekday key, and formatted label in IST (Asia/Kolkata)
 * using Intl.DateTimeFormat with a deterministic UTC+5:30 calculation fallback.
 */
export function getCurrentIstTime(now: Date = new Date()): {
  hours: number;
  minutes: number;
  minutesSinceMidnight: number;
  dayKey: DayOfWeekKey;
  yesterdayKey: DayOfWeekKey;
  dayLabel: string;
  formattedTime: string;
} {
  let hours: number;
  let minutes: number;
  let dayKey: DayOfWeekKey;

  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(now);

    const rawHour = parts.find((p) => p.type === 'hour')?.value;
    const rawMinute = parts.find((p) => p.type === 'minute')?.value;
    const rawWeekday = parts.find((p) => p.type === 'weekday')?.value?.toLowerCase().slice(0, 3);

    if (rawHour !== undefined && rawMinute !== undefined && rawWeekday) {
      hours = Number.parseInt(rawHour, 10) % 24;
      minutes = Number.parseInt(rawMinute, 10) % 60;
      dayKey = SHORT_WEEKDAY_TO_KEY[rawWeekday] ?? WEEKDAY_INDEX_KEYS[0];
    } else {
      throw new Error('Missing time parts');
    }
  } catch {
    // Deterministic fallback: convert UTC timestamp directly to IST (UTC + 5 hours 30 minutes)
    const istDate = new Date(now.getTime() + 330 * 60_000);
    hours = istDate.getUTCHours();
    minutes = istDate.getUTCMinutes();
    dayKey = WEEKDAY_INDEX_KEYS[istDate.getUTCDay()];
  }

  const dayIdx = WEEKDAY_INDEX_KEYS.indexOf(dayKey);
  const yesterdayKey = WEEKDAY_INDEX_KEYS[(dayIdx + 6) % 7];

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
    dayKey,
    yesterdayKey,
    dayLabel: DAY_LABELS[dayKey],
    formattedTime,
  };
}

/**
 * Parses either a 24-hour ("09:00", "21:30", "09:00:00", "24:00") or
 * 12-hour ("9:00 AM", "9:30 PM", "12:00 AM") time string into minutes since midnight (0–1439).
 */
export function parseTimeToMinutesStrict(timeStr: string): number | null {
  const cleaned = (timeStr || '')
    .replace(/\u202f|\u00a0/g, ' ')
    .trim()
    .toUpperCase();

  if (!cleaned) return null;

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

function getEffectiveDayHours(
  openTime: string,
  closeTime: string,
  dayKey: DayOfWeekKey,
  weeklyHours?: WeeklyHours | null
): DayHours {
  const dayOverride = weeklyHours?.[dayKey];
  if (dayOverride) {
    return dayOverride;
  }
  return { open: openTime, close: closeTime, closed: false };
}

/**
 * Evaluates live IST status taking into account:
 * 1. Yesterday's overnight operating window spilling past midnight into today (e.g., Fri 6 PM – 2 AM checked Sat 1 AM)
 * 2. Today's day-of-week schedule (including explicit Closed days)
 * 3. Standard daytime, overnight, and 24-hour schedules in both AM/PM and 24-hour formats
 */
export function getShopLiveStatus(
  openTime: string,
  closeTime: string,
  now: Date = new Date(),
  weeklyHours?: WeeklyHours | null
): ShopLiveStatus {
  const parsedWeekly = parseWeeklyHours(weeklyHours);
  const { minutesSinceMidnight: currentMinutes, dayKey, yesterdayKey } = getCurrentIstTime(now);

  // 1. Check whether yesterday's overnight shift is still active right now
  const yesterdayHours = getEffectiveDayHours(openTime, closeTime, yesterdayKey, parsedWeekly);
  if (!yesterdayHours.closed) {
    const yOpen = parseTimeToMinutesStrict(yesterdayHours.open);
    const yClose = parseTimeToMinutesStrict(yesterdayHours.close);
    if (yOpen !== null && yClose !== null && yClose < yOpen && currentMinutes < yClose) {
      return 'Open';
    }
  }

  // 2. Check today's hours
  const todayHours = getEffectiveDayHours(openTime, closeTime, dayKey, parsedWeekly);
  if (todayHours.closed) {
    return 'Closed';
  }

  const openMinutes = parseTimeToMinutesStrict(todayHours.open);
  const closeMinutes = parseTimeToMinutesStrict(todayHours.close);
  if (openMinutes === null || closeMinutes === null) {
    return 'Closed';
  }

  // Equal open & close (e.g. 00:00 – 00:00) indicates 24-hour open service
  if (openMinutes === closeMinutes) {
    return 'Open';
  }

  if (closeMinutes > openMinutes) {
    return currentMinutes >= openMinutes && currentMinutes < closeMinutes ? 'Open' : 'Closed';
  }

  // Overnight window starting today (e.g. 18:00 -> 02:00)
  return currentMinutes >= openMinutes ? 'Open' : 'Closed';
}

/**
 * Boolean convenience wrapper around getShopLiveStatus.
 */
export function isBusinessOpenInIst(
  openingTime: string,
  closingTime: string,
  now: Date = new Date(),
  weeklyHours?: WeeklyHours | null
): boolean {
  return getShopLiveStatus(openingTime, closingTime, now, weeklyHours) === 'Open';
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
  const openMin = parseTimeToMinutesStrict(openingTime);
  const closeMin = parseTimeToMinutesStrict(closingTime);
  if (openMin !== null && closeMin !== null && openMin === closeMin) {
    return 'Open 24 Hours (IST)';
  }
  return `${formatTime12Hour(openingTime)} – ${formatTime12Hour(closingTime)} IST`;
}

export interface WeeklyScheduleRow {
  dayKey: DayOfWeekKey;
  dayLabel: string;
  shortLabel: string;
  isToday: boolean;
  closed: boolean;
  open: string;
  close: string;
  hoursText: string;
}

export interface ShopStatusSummary {
  status: ShopLiveStatus;
  isOpen: boolean;
  /** Exact uppercase badge text: "OPEN NOW" or "CLOSED". */
  badgeLabel: 'OPEN NOW' | 'CLOSED';
  /** Concise contextual timing note, e.g. "Closes at 7:30 PM", "Opens at 9:00 AM", or "Closed Today". */
  statusDetail: string;
  /** Full today's hours string including IST suffix. */
  hoursLabel: string;
  /** Current IST weekday label, e.g. "Tuesday". */
  todayDayLabel: string;
  /** Today's effective opening time formatted as 12-hour string, e.g. "9:00 AM". */
  opensAt: string;
  /** Today's effective closing time formatted as 12-hour string, e.g. "7:30 PM". */
  closesAt: string;
  /** True when the shop is open/closed specifically due to today's closed day flag. */
  isClosedToday: boolean;
  /** True when a shop has custom per-day operating hours. */
  hasWeeklyHours: boolean;
  /** Full Monday–Sunday formatted schedule for Shop Details view. */
  weeklySchedule: WeeklyScheduleRow[];
}

function findNextOpenDayLabel(
  openTime: string,
  closeTime: string,
  currentDayKey: DayOfWeekKey,
  weeklyHours?: WeeklyHours | null
): string | null {
  const startIdx = WEEKDAY_INDEX_KEYS.indexOf(currentDayKey);
  for (let offset = 1; offset <= 7; offset += 1) {
    const candidateKey = WEEKDAY_INDEX_KEYS[(startIdx + offset) % 7];
    const candidateHours = getEffectiveDayHours(openTime, closeTime, candidateKey, weeklyHours);
    if (!candidateHours.closed) {
      const openFormatted = formatTime12Hour(candidateHours.open);
      return offset === 1
        ? `Opens tomorrow at ${openFormatted}`
        : `Opens ${DAY_SHORT_LABELS[candidateKey]} at ${openFormatted}`;
    }
  }
  return null;
}

/**
 * Unified live IST status summary shared by every page and component in LOCORA.
 */
export function getShopStatusSummary(
  openTime: string,
  closeTime: string,
  now: Date = new Date(),
  weeklyHours?: WeeklyHours | null
): ShopStatusSummary {
  const parsedWeekly = parseWeeklyHours(weeklyHours);
  const { dayKey, yesterdayKey, dayLabel, minutesSinceMidnight } = getCurrentIstTime(now);

  const todayHours = getEffectiveDayHours(openTime, closeTime, dayKey, parsedWeekly);
  const yesterdayHours = getEffectiveDayHours(openTime, closeTime, yesterdayKey, parsedWeekly);

  const yOpen = !yesterdayHours.closed ? parseTimeToMinutesStrict(yesterdayHours.open) : null;
  const yClose = !yesterdayHours.closed ? parseTimeToMinutesStrict(yesterdayHours.close) : null;
  const openFromOvernight =
    yOpen !== null && yClose !== null && yClose < yOpen && minutesSinceMidnight < yClose;

  const isOpen = getShopLiveStatus(openTime, closeTime, now, parsedWeekly) === 'Open';
  const todayOpenMin = parseTimeToMinutesStrict(todayHours.open);
  const todayCloseMin = parseTimeToMinutesStrict(todayHours.close);
  const is24Hours =
    !todayHours.closed && todayOpenMin !== null && todayCloseMin !== null && todayOpenMin === todayCloseMin;

  const opensAt = formatTime12Hour(todayHours.open);
  const closesAt = formatTime12Hour(todayHours.close);

  let hoursLabel: string;
  if (todayHours.closed) {
    hoursLabel = 'Closed Today';
  } else if (is24Hours) {
    hoursLabel = 'Open 24 Hours (IST)';
  } else {
    hoursLabel = `${opensAt} – ${closesAt} IST`;
  }

  let statusDetail: string;
  if (isOpen) {
    if (openFromOvernight && todayHours.closed) {
      statusDetail = `Closes at ${formatTime12Hour(yesterdayHours.close)}`;
    } else if (is24Hours) {
      statusDetail = 'Open 24 Hours';
    } else if (openFromOvernight && (todayOpenMin === null || minutesSinceMidnight < todayOpenMin)) {
      statusDetail = `Closes at ${formatTime12Hour(yesterdayHours.close)}`;
    } else {
      statusDetail = `Closes at ${closesAt}`;
    }
  } else if (todayHours.closed) {
    statusDetail =
      findNextOpenDayLabel(openTime, closeTime, dayKey, parsedWeekly) ?? 'Closed Today';
  } else if (todayOpenMin !== null && minutesSinceMidnight < todayOpenMin) {
    statusDetail = `Opens at ${opensAt}`;
  } else {
    statusDetail =
      findNextOpenDayLabel(openTime, closeTime, dayKey, parsedWeekly) ?? `Opens at ${opensAt}`;
  }

  const weeklySchedule: WeeklyScheduleRow[] = DAY_ORDER_MON_FIRST.map((key) => {
    const entry = getEffectiveDayHours(openTime, closeTime, key, parsedWeekly);
    const eOpen = parseTimeToMinutesStrict(entry.open);
    const eClose = parseTimeToMinutesStrict(entry.close);
    const isAllDay = !entry.closed && eOpen !== null && eClose !== null && eOpen === eClose;

    return {
      dayKey: key,
      dayLabel: DAY_LABELS[key],
      shortLabel: DAY_SHORT_LABELS[key],
      isToday: key === dayKey,
      closed: Boolean(entry.closed),
      open: entry.open,
      close: entry.close,
      hoursText: entry.closed
        ? 'Closed'
        : isAllDay
          ? 'Open 24 Hours'
          : `${formatTime12Hour(entry.open)} – ${formatTime12Hour(entry.close)}`,
    };
  });

  return {
    status: isOpen ? 'Open' : 'Closed',
    isOpen,
    badgeLabel: isOpen ? 'OPEN NOW' : 'CLOSED',
    statusDetail,
    hoursLabel,
    todayDayLabel: dayLabel,
    opensAt,
    closesAt,
    isClosedToday: Boolean(todayHours.closed) && !openFromOvernight,
    hasWeeklyHours: Boolean(parsedWeekly),
    weeklySchedule,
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
