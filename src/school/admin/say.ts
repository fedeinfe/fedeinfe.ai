// How the dashboard writes numbers, days and names.
const zone = "Europe/Rome";
const made = new Map<string, Intl.DateTimeFormat>();
const format = (options: Intl.DateTimeFormatOptions) => {
  const key = JSON.stringify(options);
  return made.get(key) ?? made.set(key, new Intl.DateTimeFormat("it-IT", { timeZone: zone, ...options })).get(key)!;
};
export const euros = (cents: number) =>
  (cents / 100).toLocaleString("it-IT", { style: "currency", currency: "EUR", minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2, useGrouping: "always" } as Intl.NumberFormatOptions);
export const number = (n: number) => n.toLocaleString("it-IT", { useGrouping: "always", maximumFractionDigits: 1 } as Intl.NumberFormatOptions);
export const percent = (share: number) => Math.round(share * 100) + "%";
/** "3 gen" or, for another year, "3 gen 2026" */
export const date = (time: number) =>
  format(new Date(time).getFullYear() === new Date().getFullYear() ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" }).format(time);
export const moment = (time: number) => format({ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(time);
/** From "2027-01-31" to "31 gen" */
export const short = (day: string) => format({ day: "numeric", month: "short" }).format(Date.parse(day + "T12:00:00Z"));
export const long = (day: string) => format({ weekday: "long", day: "numeric", month: "long" }).format(Date.parse(day + "T12:00:00Z"));
const ago_ = new Intl.RelativeTimeFormat("it-IT", { numeric: "auto" });
export function ago(time: number) {
  if (!time) return "mai";
  const minutes = Math.round((time - Date.now()) / 60_000);
  if (minutes > -2) return "adesso";
  if (minutes > -60) return ago_.format(minutes, "minute");
  if (minutes > -60 * 24) return ago_.format(Math.round(minutes / 60), "hour");
  const days = Math.round(minutes / 1440);
  return days > -31 ? ago_.format(days, "day") : date(time);
}
/** "1 h 20 min", "12 min" */
export function time(seconds: number) {
  const minutes = Math.round(seconds / 60);
  return minutes >= 60 ? `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}` : `${minutes} min`;
}
export const initials = (name: string, email: string) => {
  const parts = (name || email.split("@")[0].replace(/[._-]+/g, " ")).trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts.at(-1)![0] : "")).toUpperCase();
};
export const kinds = { stripe: "Stripe", bonifico: "Bonifico", regalo: "Regalo", prova: "Prova" } as const;
export const states = { attivo: "Sta studiando", fermo: "Fermo", mai: "Mai entrato", finito: "Ha finito", senza: "Senza corso" } as const;
