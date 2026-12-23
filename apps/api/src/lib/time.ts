import { badRequest } from './errors';

// Shops are in India. IST is UTC+05:30 all year (no daylight saving).
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface DayRange {
  start: Date;
  end: Date;
}

/** The IST calendar day for a YYYY-MM-DD string, as [start, end) in UTC. */
export function istDayRange(date: string): DayRange {
  const start = new Date(`${date}T00:00:00+05:30`);
  if (Number.isNaN(start.getTime())) throw badRequest('INVALID_DATE', `Invalid date: ${date}`);
  return { start, end: new Date(start.getTime() + DAY_MS) };
}

/** Today's date in IST as YYYY-MM-DD. */
export function istToday(now: Date = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}
