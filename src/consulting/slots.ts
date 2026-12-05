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
