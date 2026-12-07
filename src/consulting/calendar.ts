// The calendar the calls are booked in. Google Calendar in production; a stand-in for local work.
import { randomUUID } from "node:crypto";
import { callerPhone, rules, type Channel } from "./config";
import { icloud } from "./icloud";
import type { Interval } from "./slots";

export interface Booking {
  start: number;
  end: number;
  name: string;
  email: string;
  phone: string;
  company: string;
  team: string;
  topics: string[];
  note: string;
  channel: Channel;
}

export interface Calendar {
  /** What is already taken between two instants, across every calendar that counts. */
  busy(from: number, to: number): Promise<Interval[]>;
  /**
   * Writes the call with the visitor as guest. With invite, Google emails them its own invitation;
   * without, the site sends its confirmation instead.
   */
  book(booking: Booking, invite: boolean): Promise<Event>;
  /** Removes a call without telling anyone: used when the confirmation could not be sent. */
  cancel(id: string): Promise<void>;
}

export interface Event {
  id: string;
  /** The iCalendar UID, shared with the file attached to the confirmation. */
  uid: string;
  /** The Google Meet link, for video calls. */
  videoUrl?: string;
  /** The event in Google Calendar. */
  link?: string;
}

const API = "https://www.googleapis.com/calendar/v3";

function summary(booking: Booking) {
  return "Call con Federico Infelici · " + booking.company;
}

function description(booking: Booking) {
  return [
    "Call conoscitiva di " + rules.durationMinutes + " minuti sull’automazione dei processi.",
    "",
    "Nome: " + booking.name,
    "Azienda: " + booking.company,
    "Persone: " + booking.team,
    "Da automatizzare: " + booking.topics.join(", "),
    booking.note ? "Note: " + booking.note : undefined,
    booking.phone ? "Telefono: " + booking.phone : undefined,
    "",
    "Per spostare o annullare rispondi a questo invito o scrivi a info@fedeinfe.ai.",
  ]
    .filter((line) => line !== undefined)
    .join("\n");
}

function google(clientId: string, clientSecret: string, refreshToken: string): Calendar {
  const target = process.env.BOOKING_CALENDAR || "primary";
  let token = { value: "", expires: 0 };
  let calendars = { ids: [] as string[], expires: 0 };

  async function accessToken() {
    if (token.expires > Date.now()) return token.value;
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error("Google token " + response.status);
    const data = (await response.json()) as { access_token: string; expires_in: number };
    token = { value: data.access_token, expires: Date.now() + (data.expires_in - 60) * 1000 };
    return token.value;
  }

  async function call<T>(path: string, init: RequestInit = {}) {
    const response = await fetch(API + path, {
      ...init,
      headers: { authorization: "Bearer " + (await accessToken()), "content-type": "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error("Google Calendar " + response.status + " on " + path.split("?")[0]);
    return (response.status === 204 ? undefined : await response.json()) as T;
  }

  /** The calendars that make a time busy: every calendar the account can write to. */
  async function busyCalendars() {
    if (calendars.expires > Date.now()) return calendars.ids;
    const data = await call<{ items?: { id: string }[] }>("/users/me/calendarList?minAccessRole=writer&maxResults=50");
    calendars = { ids: (data.items ?? []).map((item) => item.id), expires: Date.now() + 10 * 60_000 };
    return calendars.ids;
  }

  return {
    async busy(from, to) {
      const data = await call<{ calendars: Record<string, { busy?: { start: string; end: string }[] }> }>("/freeBusy", {
        method: "POST",
        body: JSON.stringify({
          timeMin: new Date(from).toISOString(),
          timeMax: new Date(to).toISOString(),
          items: (await busyCalendars()).map((id) => ({ id })),
        }),
      });
      return Object.values(data.calendars).flatMap((entry) =>
        (entry.busy ?? []).map((event) => ({ start: Date.parse(event.start), end: Date.parse(event.end) })),
      );
    },

    async book(booking, invite) {
      const video = booking.channel === "video";
      const event = await call<{ id: string; iCalUID: string; htmlLink?: string; hangoutLink?: string }>(
        "/calendars/" + encodeURIComponent(target) + "/events?sendUpdates=" + (invite ? "all" : "none") + "&conferenceDataVersion=1",
        {
          method: "POST",
          body: JSON.stringify({
            summary: summary(booking),
            description: description(booking),
            location: video ? undefined : "Telefonata: ti chiamo al " + booking.phone + " dal " + callerPhone,
            start: { dateTime: new Date(booking.start).toISOString(), timeZone: rules.timeZone },
            end: { dateTime: new Date(booking.end).toISOString(), timeZone: rules.timeZone },
            attendees: [{ email: booking.email, displayName: booking.name }],
            guestsCanInviteOthers: false,
            guestsCanModify: false,
            reminders: { useDefault: true },
            conferenceData: video
              ? { createRequest: { requestId: randomUUID(), conferenceSolutionKey: { type: "hangoutsMeet" } } }
              : undefined,
          }),
        },
      );
      return { id: event.id, uid: event.iCalUID, videoUrl: event.hangoutLink, link: event.htmlLink };
    },

    async cancel(id) {
      await call("/calendars/" + encodeURIComponent(target) + "/events/" + encodeURIComponent(id) + "?sendUpdates=none", { method: "DELETE" });
    },
  };
}

/** For local work: an evening already taken, and bookings that only reach the terminal. */
function standIn(): Calendar {
  const taken: Interval[] = [];
  return {
    async busy(from) {
      const day = 24 * 60 * 60_000;
      const evening = Math.floor(from / day) * day + 2 * day + 17 * 60 * 60_000;
      return [{ start: evening, end: evening + 45 * 60_000 }, ...taken];
    },
    async book(booking, invite) {
      const id = randomUUID();
      taken.push({ start: booking.start, end: booking.end });
      console.log("[consulenza] prenotazione di prova" + (invite ? " (invito di Google)" : "") + "\n" + summary(booking) + "\n" + new Date(booking.start).toISOString() + "\n" + description(booking));
      return { id, uid: id + "@fedeinfe.ai", videoUrl: booking.channel === "video" ? "https://meet.google.com/prova-locale" : undefined };
    },
    async cancel() {},
  };
}

let current: Calendar | null | undefined;

/**
 * The calendar in use, or null when none is connected and the page has to say so.
 * Calls are written to one Google account. Other Google accounts and iCloud are only read,
 * so a time is free when it is free everywhere. If one of them cannot be read no time is offered:
 * better a page that asks to write than a call on top of another commitment.
 */
export function calendar() {
  if (current !== undefined) return current;
  const env = process.env;
  const { BOOKING_GOOGLE_CLIENT_ID: id, BOOKING_GOOGLE_CLIENT_SECRET: secret, BOOKING_GOOGLE_REFRESH_TOKEN: refresh } = env;
  if (id && secret && refresh) {
    const main = google(id, secret, refresh);
    const others = (env.BOOKING_GOOGLE_BUSY_TOKENS ?? "").split(",").map((token) => token.trim()).filter(Boolean);
    const sources = [main.busy, ...others.map((token) => google(id, secret, token).busy)];
    if (env.BOOKING_ICLOUD_USER && env.BOOKING_ICLOUD_PASSWORD) sources.push(icloud(env.BOOKING_ICLOUD_USER, env.BOOKING_ICLOUD_PASSWORD));
    current = {
      busy: async (from, to) => (await Promise.all(sources.map((source) => source(from, to)))).flat(),
      book: main.book,
      cancel: main.cancel,
    };
  } else if (import.meta.env.DEV || env.BOOKING_DEMO === "1") current = standIn();
  else current = null;
  return current;
}
