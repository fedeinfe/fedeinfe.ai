// Which call times are free: the weekly hours, minus what is already in the calendar.
// Plain functions with no I/O, so the tests can run them on fixed dates.

export interface Interval {
  /** Milliseconds since the epoch. */
  start: number;
  end: number;
}

export interface Rules {
  /** The zone the weekly hours are written in. */
  timeZone: string;
  durationMinutes: number;
  /** Distance between two start times. */
  stepMinutes: number;
  /** Free time kept before and after every calendar event. */
  bufferMinutes: number;
  /** Nobody can book a call that starts sooner than this. */
  minNoticeHours: number;
  /** How many days ahead the calendar opens, today included. */
  daysAhead: number;
  /** Hours per weekday, 0 = Sunday. Each entry is a window as ["HH:MM", "HH:MM"]. */
  week: Record<number, [string, string][]>;
  /** Days with no calls whatever the weekday, such as public holidays. Takes a date as YYYY-MM-DD. */
  closed?: (date: string) => boolean;
}

/** Italy's national holidays: the fixed dates and Easter Monday. */
export function italianHoliday(date: string) {
  const fixed = ["01-01", "01-06", "04-25", "05-01", "06-02", "08-15", "10-04", "11-01", "12-08", "12-25", "12-26"];
  if (fixed.includes(date.slice(5))) return true;
  // Easter Sunday by the Gregorian computus, then the day after.
  const year = Number(date.slice(0, 4));
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return date === addDays(`${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`, 1);
}

const MINUTE = 60_000;

/** How far the zone's clock is ahead of UTC at that instant. */
function offset(instant: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(instant);
  const part = (type: string) => Number(parts.find((entry) => entry.type === type)!.value);
  const clock = Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"), part("second"));
  return clock - Math.floor(instant / 1000) * 1000;
}

/** The instant at which the zone's clock shows that date and time. */
export function wallTime(date: string, time: string, timeZone: string) {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const clock = Date.UTC(year!, month! - 1, day!, hour, minute);
  const guess = clock - offset(clock, timeZone);
  // Around a clock change the first guess can land on the other side of it.
  return clock - offset(guess, timeZone);
}

/** The zone's calendar date at that instant, as YYYY-MM-DD. */
export function localDate(instant: number, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(instant);
}

function addDays(date: string, days: number) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, day! + days)).toISOString().slice(0, 10);
}

/** Start times that can still be booked, in order. */
export function freeSlots(rules: Rules, busy: Interval[], now: number) {
  const earliest = now + rules.minNoticeHours * 60 * MINUTE;
  const buffer = rules.bufferMinutes * MINUTE;
  const duration = rules.durationMinutes * MINUTE;
  const today = localDate(now, rules.timeZone);
  const slots: number[] = [];

  for (let index = 0; index < rules.daysAhead; index++) {
    const date = addDays(today, index);
    if (rules.closed?.(date)) continue;
    const weekday = new Date(date + "T00:00:00Z").getUTCDay();
    for (const [from, to] of rules.week[weekday] ?? []) {
      const end = wallTime(date, to, rules.timeZone);
      for (let start = wallTime(date, from, rules.timeZone); start + duration <= end; start += rules.stepMinutes * MINUTE) {
        if (start < earliest) continue;
        const taken = busy.some((event) => start < event.end + buffer && start + duration > event.start - buffer);
        if (!taken) slots.push(start);
      }
    }
  }
  return slots;
}

/** The last instant the calendar has to be read for. */
export function horizon(rules: Rules, now: number) {
  return wallTime(addDays(localDate(now, rules.timeZone), rules.daysAhead), "00:00", rules.timeZone);
}
