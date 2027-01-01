export const MINUTES_PER_DAY = 1440;
export const PERIOD_STARTS = { morning: 360, afternoon: 1080, latenight: 1380 };
export const DEFAULT_PHASE_STARTS = Object.freeze({
  dawn: 300, morning: 360, afternoon: 720, sunset: 1020, evening: 1140, latenight: 1380
});
const PERIOD_DEFAULTS = { morning: 540, afternoon: 1140, latenight: 1380 };
const DAY_MS = 86400000;

export function periodAt(minute) {
  if (minute < PERIOD_STARTS.morning || minute >= PERIOD_STARTS.latenight) return 'latenight';
  return minute < PERIOD_STARTS.afternoon ? 'morning' : 'afternoon';
}

export function validMinute(minute) {
  return Number.isInteger(minute) && minute >= 0 && minute < MINUTES_PER_DAY;
}

export function normalizePhaseStarts(value) {
  const keys = Object.keys(DEFAULT_PHASE_STARTS);
  const minutes = keys.map(key => value?.[key]);
  if (minutes.some((minute, index) => !validMinute(minute) || (index > 0 && minute <= minutes[index - 1]))) return null;
  return Object.fromEntries(keys.map((key, index) => [key, minutes[index]]));
}

export function phaseAt(minute, starts = DEFAULT_PHASE_STARTS) {
  return Object.keys(starts).findLast(key => starts[key] <= minute) ?? 'latenight';
}

export function liveMinute(minute, period) {
  return validMinute(minute) && periodAt(minute) === period ? minute : PERIOD_DEFAULTS[period];
}

export function formatClock(minute) {
  const pad = value => String(value).padStart(2, '0');
  return `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;
}

export function parseClock(value) {
  if (!/^\d{2}:\d{2}$/.test(value)) return null;
  const [hours, minutes] = value.split(':').map(Number);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}

export function shiftClock(minute, change) {
  const total = minute + change;
  const days = Math.floor(total / MINUTES_PER_DAY);
  return { days, minute: total - days * MINUTES_PER_DAY };
}

export function nextPeriodOffset(minute, direction, starts = DEFAULT_PHASE_STARTS) {
  const boundaries = Object.values(starts);
  if (direction > 0) {
    return (boundaries.find(boundary => boundary > minute) ?? boundaries[0] + MINUTES_PER_DAY) - minute;
  }
  return (boundaries.findLast(boundary => boundary < minute) ?? boundaries.at(-1) - MINUTES_PER_DAY) - minute;
}

export function utcDate(year, month, day) {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date;
}

export function dateKey(date) {
  const year = date.getUTCFullYear();
  if (!Number.isInteger(year) || year < 1 || year > 9999) return null;
  return date.toISOString().slice(0, 10);
}

export function parseDateKey(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = utcDate(year, month, day);
  return dateKey(date) === value ? date : null;
}

export function addCalendarDays(date, days) {
  return new Date(date.getTime() + days * DAY_MS);
}

export function calendarDay(base, date) {
  return Math.round((date - base) / DAY_MS) + 1;
}
