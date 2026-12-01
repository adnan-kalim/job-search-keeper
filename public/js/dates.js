// Dates are stored as local "YYYY-MM-DD" strings. These helpers never go
// through UTC, so a late-evening entry stays on the day it happened.

const DAY_MS = 24 * 60 * 60 * 1000;

// The design shows weeks as Sunday–Saturday ("15–21 Nov").
export const WEEK_STARTS_ON = 0;

export function toISODate(date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function parseISODate(value) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function today() {
  return toISODate(new Date());
}

export function addDays(isoDate, days) {
  const date = parseISODate(isoDate);
  date.setDate(date.getDate() + days);
  return toISODate(date);
}

export function startOfWeek(isoDate) {
  const date = parseISODate(isoDate);
  const offset = (date.getDay() - WEEK_STARTS_ON + 7) % 7;
  return addDays(isoDate, -offset);
}

export function daysBetween(fromIso, toIso) {
  return Math.round((parseISODate(toIso) - parseISODate(fromIso)) / DAY_MS);
}

export function formatShort(isoDate) {
  if (!isoDate) {
    return '';
  }
  return parseISODate(isoDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function formatWithWeekday(isoDate) {
  if (!isoDate) {
    return '';
  }
  return parseISODate(isoDate).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

// "Today", "Yesterday", "Fri 27 Nov", or "Fri 27 Nov 2025" outside this year.
export function formatDayHeading(isoDate) {
  const now = today();
  if (isoDate === now) {
    return 'Today';
  }
  if (isoDate === addDays(now, -1)) {
    return 'Yesterday';
  }
  const label = formatWithWeekday(isoDate);
  const year = isoDate.slice(0, 4);
  if (year === now.slice(0, 4)) {
    return label;
  }
  return `${label} ${year}`;
}

// "Mon 23"
export function formatWeekdayAndDay(isoDate) {
  const date = parseISODate(isoDate);
  const weekday = date.toLocaleDateString('en-GB', { weekday: 'short' });
  return `${weekday} ${date.getDate()}`;
}

export function weekdayLetter(isoDate) {
  return parseISODate(isoDate).toLocaleDateString('en-GB', { weekday: 'narrow' });
}

export function formatLong(isoDate) {
  return parseISODate(isoDate).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}

export function formatMinutes(minutes) {
  const total = Math.round(minutes || 0);
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours === 0) {
    return `${rest}m`;
  }
  if (rest === 0) {
    return `${hours}h`;
  }
  return `${hours}h ${rest}m`;
}

export function timeOfDayGreeting(date = new Date()) {
  const hour = date.getHours();
  if (hour < 12) {
    return 'Good morning';
  }
  if (hour < 18) {
    return 'Good afternoon';
  }
  return 'Good evening';
}

export function formatRelativeTime(isoTimestamp) {
  if (!isoTimestamp) {
    return 'never';
  }
  const minutes = Math.round((Date.now() - new Date(isoTimestamp).getTime()) / 60000);
  if (minutes < 1) {
    return 'just now';
  }
  if (minutes < 60) {
    return `${minutes} min ago`;
  }
  const hours = Math.round(minutes / 60);
  if (hours < 24) {
    return `${hours} h ago`;
  }
  return new Date(isoTimestamp).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
