// What the two endpoints do: list the free times, and turn a filled form into a calendar event.
import { calendar, type Booking } from "./calendar";
import { channels, limits, rules, teams, topics } from "./config";
import { confirmation, mailer, notice, type Booked } from "./mail";
import { freeSlots, horizon } from "./slots";

const MINUTE = 60_000;

export class Refusal extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string>;
  constructor(status: number, code: string, fields: Record<string, string> = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

const hits = new Map<string, number[]>();

/** Counts one more request under a key and refuses past the limit. Memory only: a restart clears it. */
export function limit(key: string, max: number, windowMinutes: number) {
  const since = Date.now() - windowMinutes * MINUTE;
  const recent = (hits.get(key) ?? []).filter((time) => time > since);
  if (recent.length >= max) throw new Refusal(429, "too-many");
  recent.push(Date.now());
  hits.set(key, recent);
  if (hits.size > 5000) for (const [entry, times] of hits) if (times.every((time) => time <= since)) hits.delete(entry);
}

let cache: { slots: number[]; expires: number } | undefined;

async function slots(fresh = false) {
  if (!fresh && cache && cache.expires > Date.now()) return cache.slots;
  const source = calendar();
  if (!source) throw new Refusal(503, "unavailable");
  const now = Date.now();
  const busy = await source.busy(now, horizon(rules, now));
  cache = { slots: freeSlots(rules, busy, now), expires: now + 30_000 };
  return cache.slots;
}

/** Free times for the page. Read from a short-lived copy, so many visitors cost one calendar read. */
export async function listSlots() {
  return {
    timeZone: rules.timeZone,
    durationMinutes: rules.durationMinutes,
    /** The end of the bookable window: the page lets people browse up to this month. */
    until: new Date(horizon(rules, Date.now())).toISOString(),
    slots: (await slots()).map((slot) => new Date(slot).toISOString()),
  };
}

/** One line of text: no line breaks or control characters, trimmed, cut to length. */
export function line(value: unknown, max: number) {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max) : "";
}

export const isEmail = (text: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text);

function read(input: Record<string, unknown>) {
  const fields: Record<string, string> = {};
  const name = line(input.name, 80);
  const email = line(input.email, 120).toLowerCase();
  const phone = line(input.phone, 24);
  const company = line(input.company, 100);
  const channel = channels.find((entry) => entry.id === input.channel)?.id ?? "phone";
  const team = teams.find((entry) => entry.id === input.team);
  const chosen = topics.filter((entry) => Array.isArray(input.topics) && input.topics.includes(entry.id));
  const note = typeof input.note === "string" ? input.note.replace(/[\u0000-\u0008\u000b-\u001f\u007f]+/g, " ").trim().slice(0, 800) : "";

  if (name.length < 2) fields.name = "Scrivi il tuo nome.";
  if (!isEmail(email)) fields.email = "Controlla l’indirizzo email.";
  const digits = phone.replace(/\D/g, "").length;
  if (phone && (!/^[+\d][\d\s().-]*$/.test(phone) || digits < 6 || digits > 15)) fields.phone = "Controlla il numero di telefono.";
  else if (!phone && channel === "phone") fields.phone = "Mi serve un numero a cui chiamarti.";
  if (!company) fields.company = "Scrivi il nome dell’azienda o dell’attività.";
  if (!team) fields.team = "Scegli quante persone siete.";
  if (chosen.length === 0) fields.topics = "Scegli almeno una voce.";
  if (Object.keys(fields).length > 0) throw new Refusal(422, "invalid", fields);

  return { name, email, phone, company, channel, team: team!.label, topics: chosen.map((entry) => entry.label), note };
}

// One booking at a time, so two people cannot take the same slot between the check and the write.
let queue: Promise<unknown> = Promise.resolve();

export async function book(input: Record<string, unknown>, visitor: string) {
  // The hidden field stays empty for people. A filled one gets the same answer as a real booking.
  const bot = line(input.website, 200) !== "" || !(Number(input.elapsed) >= limits.minFillSeconds * 1000);
  const details = read(input);
  const start = typeof input.slot === "string" ? Date.parse(input.slot) : NaN;
  if (Number.isNaN(start)) throw new Refusal(409, "slot-taken");
  const end = start + rules.durationMinutes * MINUTE;
  if (bot) return { start: new Date(start).toISOString(), end: new Date(end).toISOString(), channel: details.channel };

  limit("book:" + visitor, limits.perVisitorPerHour, 60);
  limit("book:" + details.email, limits.perVisitorPerHour, 60);
  limit("book:everyone", limits.perDay, 24 * 60);

  const source = calendar();
  if (!source) throw new Refusal(503, "unavailable");

  const mail = mailer();
  const result = queue.then(async () => {
    if (!(await slots(true)).includes(start)) throw new Refusal(409, "slot-taken");
    const booking: Booking = { ...details, start, end };
    let event = await source.book(booking, !mail);
    cache = undefined;
    if (mail) {
      try {
        await mail.send(confirmation({ ...booking, ...event }), "confirmation-" + event.id);
      } catch (cause) {
        // The visitor must hear back: without our email, Google's invitation goes out instead.
        console.error("[consulenza] conferma non inviata, uso l’invito di Google", cause);
        await source.cancel(event.id);
        event = await source.book(booking, true);
      }
      if (mail.notifyTo) {
        const booked: Booked = { ...booking, ...event };
        await mail.send(notice(booked, mail.notifyTo), "notice-" + event.id).catch((cause) => console.error("[consulenza] avviso non inviato", cause));
      }
    }
    return { start: new Date(start).toISOString(), end: new Date(end).toISOString(), channel: details.channel, videoUrl: event.videoUrl };
  });
  queue = result.catch(() => {});
  return result;
}

/** The JSON sent by a form on this site. */
export async function readForm(request: Request, site: URL | undefined) {
  // Only this site's own page may post: a page on another site gets nothing.
  // A browser sets both headers itself, so a foreign page cannot make them agree.
  const origin = URL.parse(request.headers.get("origin") ?? "");
  if (!origin || (origin.host !== request.headers.get("host") && origin.origin !== site?.origin)) throw new Refusal(403, "forbidden");
  if (Number(request.headers.get("content-length")) > 10_000) throw new Refusal(413, "too-large");
  const input = await request.json().catch(() => null);
  if (!input || typeof input !== "object") throw new Refusal(400, "invalid");
  return input as Record<string, unknown>;
}

/** Turns a handler's outcome into the JSON the page reads. */
export async function respond(work: () => Promise<unknown>, area = "consulenza") {
  const headers = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
  try {
    return new Response(JSON.stringify(await work()), { headers });
  } catch (cause) {
    if (cause instanceof Refusal) {
      return new Response(JSON.stringify({ error: cause.code, fields: cause.fields }), { status: cause.status, headers });
    }
    console.error("[" + area + "]", cause);
    return new Response(JSON.stringify({ error: "failed" }), { status: 502, headers });
  }
}
