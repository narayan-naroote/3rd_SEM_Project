/**
 * Utility helpers for Indian Standard Time (Asia/Kolkata) operating status.
 * Calculates whether a business is currently Open or Closed based on IST wall-clock time.
 */

/**
 * Returns the current hour and minute in Asia/Kolkata (IST) along with formatted clock text.
 */
export function getCurrentIstTime(now: Date = new Date()): {
  minutesSinceMidnight: number;
  formattedTime: string;
} {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const hourStr = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const minuteStr = parts.find((p) => p.type === 'minute')?.value ?? '00';
  const hour = Number.parseInt(hourStr, 10) % 24;
  const minute = Number.parseInt(minuteStr, 10);

  const formattedTime = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(now);

  return {
    minutesSinceMidnight: hour * 60 + minute,
    formattedTime: `${formattedTime} IST`,
  };
}

/**
 * Parses a "HH:MM" 24-hour time string into total minutes since midnight.
 */
export function parseTimeToMinutes(timeStr: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec((timeStr || '').trim());
  if (!match) return 0;
  const hours = Math.min(23, Math.max(0, Number.parseInt(match[1], 10)));
  const minutes = Math.min(59, Math.max(0, Number.parseInt(match[2], 10)));
  return hours * 60 + minutes;
}

/**
 * Formats "09:30" -> "9:30 AM" and "18:00" -> "6:00 PM".
 */
export function formatTime12Hour(timeStr: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec((timeStr || '').trim());
  if (!match) return timeStr;
  let hours = Number.parseInt(match[1], 10);
  const minutes = match[2];
  const period = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  if (hours === 0) hours = 12;
  return `${hours}:${minutes} ${period}`;
}

/**
 * Formats operating hours for display, e.g., "9:30 AM – 6:00 PM IST".
 */
export function formatOperatingHours(openingTime: string, closingTime: string): string {
  return `${formatTime12Hour(openingTime)} – ${formatTime12Hour(closingTime)} IST`;
}

/**
 * Determines whether a business is currently Open in Indian Standard Time (Asia/Kolkata).
 * Handles both standard daytime schedules (e.g. 09:30 - 18:00) and overnight schedules.
 */
export function isBusinessOpenInIst(
  openingTime: string,
  closingTime: string,
  now: Date = new Date()
): boolean {
  const { minutesSinceMidnight } = getCurrentIstTime(now);
  const openMins = parseTimeToMinutes(openingTime);
  const closeMins = parseTimeToMinutes(closingTime);

  if (openMins === closeMins) {
    return true; // 24-hour service when open and close times match
  }

  if (closeMins > openMins) {
    return minutesSinceMidnight >= openMins && minutesSinceMidnight < closeMins;
  }

  // Overnight window (e.g., 20:00 to 04:00)
  return minutesSinceMidnight >= openMins || minutesSinceMidnight < closeMins;
}
