// Everything about the consulting call that changes without touching code: hours, answers and limits.
import { italianHoliday, type Rules } from "./slots.ts";

export const rules: Rules = {
  timeZone: "Europe/Rome",
  durationMinutes: 30,
  stepMinutes: 30,
  bufferMinutes: 0,
  minNoticeHours: 18,
  daysAhead: 56,
  closed: italianHoliday,
  // Monday to Friday from 9:30, with 13:00–15:00 kept free for lunch.
  week: {
    1: [["09:30", "13:00"], ["15:00", "18:00"]],
    2: [["09:30", "13:00"], ["15:00", "18:00"]],
    3: [["09:30", "13:00"], ["15:00", "18:00"]],
    4: [["09:30", "13:00"], ["15:00", "18:00"]],
    5: [["09:30", "13:00"], ["15:00", "18:00"]],
  },
};

/** What the visitor can pick in the first step. The id is what the server accepts, the label is what both sides read. */
export const topics = [
  { id: "preventivi", label: "Preventivi e offerte" },
  { id: "richieste", label: "Email e richieste dei clienti" },
  { id: "documenti", label: "Documenti, fatture e dati da ricopiare" },
  { id: "report", label: "Report e numeri" },
  { id: "assistente", label: "Un assistente sui nostri documenti" },
  { id: "strumento", label: "Un’app o uno strumento su misura" },
  { id: "capire", label: "Non lo so ancora, aiutami a capirlo" },
] as const;

export const teams = [
  { id: "1", label: "Solo io" },
  { id: "2-10", label: "2–10" },
  { id: "11-50", label: "11–50" },
  { id: "50+", label: "Oltre 50" },
] as const;

export const channels = [
  { id: "phone", label: "Telefono", detail: "Ti chiamo io" },
  { id: "video", label: "Videochiamata", detail: "Google Meet" },
] as const;

export type Channel = (typeof channels)[number]["id"];

export const limits = {
  /** Bookings one address can make in an hour. */
  perVisitorPerHour: 5,
  /** Bookings accepted in a day from everyone: a ceiling against someone flooding the calendar. */
  perDay: 12,
  /** A form sent faster than this was not filled by a person. */
  minFillSeconds: 4,
};

export const contactEmail = "info@fedeinfe.ai";

/** The number phone calls come from, so the visitor recognises it when it rings. */
export const callerPhone = "+39 392 591 0822";
