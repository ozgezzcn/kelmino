/**
 * UTC calendar-day helpers. A day is identified by its `YYYY-MM-DD` key in UTC, so the
 * device time zone, DST and travel never change which day an instant belongs to.
 */
export const MS_PER_DAY = 86_400_000;

const KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

export function utcDateKey(instant: Date): string {
  return instant.toISOString().slice(0, 10);
}

/** Days since 1970-01-01 for a valid key, otherwise null. */
export function utcDayNumber(key: string): number | null {
  const m = KEY.exec(key);
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  // Reject keys such as 2026-02-30 that Date.UTC would silently roll over.
  if (Number.isNaN(ms) || utcDateKey(new Date(ms)) !== key) return null;
  return ms / MS_PER_DAY;
}

export function isUtcDateKey(value: unknown): value is string {
  return typeof value === 'string' && utcDayNumber(value) !== null;
}

function utcKeyFromDayNumber(day: number): string {
  return utcDateKey(new Date(day * MS_PER_DAY));
}

export function addUtcDays(key: string, days: number): string {
  const day = utcDayNumber(key);
  if (day === null) throw new RangeError(`Invalid UTC date key: ${key}`);
  return utcKeyFromDayNumber(day + days);
}

/** Milliseconds until the next UTC midnight, always in (0, 24h]. */
export function msUntilNextUtcMidnight(now: Date): number {
  const t = now.getTime();
  return (Math.floor(t / MS_PER_DAY) + 1) * MS_PER_DAY - t;
}

/** `HH:MM:SS`, rounding up so the display reaches 00:00:00 exactly at midnight. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
}

/** Monday of the UTC week containing `key` (ISO weeks start on Monday). */
export function utcWeekStart(key: string): string {
  const day = utcDayNumber(key);
  if (day === null) throw new RangeError(`Invalid UTC date key: ${key}`);
  const weekday = (new Date(day * MS_PER_DAY).getUTCDay() + 6) % 7; // Monday = 0
  return utcKeyFromDayNumber(day - weekday);
}
