// Everything about the consulting call that changes without touching code: hours, answers and limits.
import type { Rules } from "./slots";

export const rules: Rules = {
  timeZone: "Europe/Rome",
  durationMinutes: 30,
  stepMinutes: 30,
  bufferMinutes: 0,
  minNoticeHours: 18,
  daysAhead: 28,
  week: {
    1: [["18:00", "20:00"]],
    2: [["18:00", "20:00"]],
    3: [["18:00", "20:00"]],
    4: [["18:00", "20:00"]],
    5: [["18:00", "20:00"]],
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
