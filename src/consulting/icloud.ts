// Reads what is busy in an iCloud calendar over CalDAV. iCloud is only read: calls are never written there.
import ICAL from "ical.js";
import { rules } from "./config.ts";
import { wallTime, type Interval } from "./slots.ts";

const two = (value: number) => String(value).padStart(2, "0");

function zone(name: string | undefined) {
  if (!name) return rules.timeZone;
  try {
    new Intl.DateTimeFormat("en", { timeZone: name });
    return name;
  } catch {
    return rules.timeZone;
  }
}

/** The instant of a time written in a calendar file, which is a clock time in some zone. */
function instant(time: ICAL.Time, zoneName: string | undefined) {
  if (time.isDate) return wallTime(`${time.year}-${two(time.month)}-${two(time.day)}`, "00:00", rules.timeZone);
  if (time.zone?.tzid === "UTC") return Date.UTC(time.year, time.month - 1, time.day, time.hour, time.minute, time.second);
  return wallTime(`${time.year}-${two(time.month)}-${two(time.day)}`, `${two(time.hour)}:${two(time.minute)}`, zone(zoneName));
}

/** Events marked as free, and cancelled ones, leave the time open. */
function blocks(component: ICAL.Component) {
  const shown = String(component.getFirstPropertyValue("transp") ?? "").toUpperCase();
  const status = String(component.getFirstPropertyValue("status") ?? "").toUpperCase();
  return shown !== "TRANSPARENT" && status !== "CANCELLED";
}

const zoneOf = (component: ICAL.Component, name: string) => component.getFirstProperty(name)?.getParameter("tzid") as string | undefined;

/** The busy stretches in one calendar file between two instants, repeating events included. */
export function busyInFile(text: string, from: number, to: number): Interval[] {
  const events = new ICAL.Component(ICAL.parse(text)).getAllSubcomponents("vevent");
  const masters = events.filter((event) => !event.hasProperty("recurrence-id"));
  const uids = new Set(masters.map((event) => event.getFirstPropertyValue("uid")));
  const changed = events.filter((event) => event.hasProperty("recurrence-id"));
  const busy: Interval[] = [];

  const add = (component: ICAL.Component, start: ICAL.Time, end: ICAL.Time) => {
    const interval = { start: instant(start, zoneOf(component, "dtstart")), end: instant(end, zoneOf(component, "dtend") ?? zoneOf(component, "dtstart")) };
    if (interval.end > from && interval.start < to && blocks(component)) busy.push(interval);
    return interval.start;
  };

  // A changed occurrence whose series is not in the file stands on its own.
  for (const component of [...masters, ...changed.filter((event) => !uids.has(event.getFirstPropertyValue("uid")))]) {
    const event = new ICAL.Event(component, {
      exceptions: changed.filter((other) => other.getFirstPropertyValue("uid") === component.getFirstPropertyValue("uid")),
      strictExceptions: false,
    });
    if (!event.isRecurring()) {
      add(component, event.startDate, event.endDate);
      continue;
    }
    const occurrences = event.iterator();
    for (let count = 0, next = occurrences.next(); next && count < 20_000; count++, next = occurrences.next()) {
      const details = event.getOccurrenceDetails(next);
      if (add(details.item.component, details.startDate, details.endDate) >= to) break;
    }
  }
  return busy;
}

const tag = (name: string) => new RegExp(`<(?:[\\w-]+:)?${name}[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`, "g");
const first = (text: string, name: string) => tag(name).exec(text)?.[1];
const decode = (text: string) =>
  text
    .replace(/^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/, "$1")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
const stamp = (value: number) => new Date(value).toISOString().replace(/[-:]|\.\d+/g, "");

export function icloud(user: string, password: string) {
  const authorization = "Basic " + Buffer.from(user + ":" + password).toString("base64");
  const only = (process.env.BOOKING_ICLOUD_CALENDARS ?? "").split(",").map((name) => name.trim().toLowerCase()).filter(Boolean);
  let known = { urls: [] as string[], expires: 0 };

  async function dav(url: string, method: string, depth: string, body: string) {
    const response = await fetch(url, {
      method,
      headers: { authorization, depth, "content-type": "application/xml; charset=utf-8" },
      body,
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error("iCloud " + response.status + " on " + method);
    return response.text();
  }

  const ask = (property: string) => `<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop>${property}</d:prop></d:propfind>`;

  /** The addresses of the event calendars, found once an hour. */
  async function calendars() {
    if (known.expires > Date.now()) return known.urls;
    const base = "https://caldav.icloud.com/";
    const principal = first(first(await dav(base, "PROPFIND", "0", ask("<d:current-user-principal/>")), "current-user-principal") ?? "", "href");
    if (!principal) throw new Error("iCloud: no principal");
    const principalUrl = new URL(decode(principal), base).href;
    const home = first(first(await dav(principalUrl, "PROPFIND", "0", ask("<c:calendar-home-set/>")), "calendar-home-set") ?? "", "href");
    if (!home) throw new Error("iCloud: no calendar home");
    const homeUrl = new URL(decode(home), principalUrl).href;
    const listing = await dav(homeUrl, "PROPFIND", "1", ask("<d:resourcetype/><d:displayname/><c:supported-calendar-component-set/>"));
    const urls = [...listing.matchAll(tag("response"))]
      .map((match) => match[1]!)
      .filter((entry) => /<(?:[\w-]+:)?calendar[\s/>]/.test(first(entry, "resourcetype") ?? "") && /name=["']VEVENT["']/.test(entry))
      .filter((entry) => only.length === 0 || only.includes(decode(first(entry, "displayname") ?? "").trim().toLowerCase()))
      .map((entry) => new URL(decode(first(entry, "href") ?? ""), homeUrl).href);
    known = { urls, expires: Date.now() + 60 * 60_000 };
    return urls;
  }

  return async function busy(from: number, to: number): Promise<Interval[]> {
    const query = `<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="${stamp(from)}" end="${stamp(to)}"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`;
    const answers = await Promise.all((await calendars()).map((url) => dav(url, "REPORT", "1", query)));
    return answers.flatMap((answer) => [...answer.matchAll(tag("calendar-data"))].flatMap((match) => busyInFile(decode(match[1]!), from, to)));
  };
}
