// The School's own emails: the access link and the confirmation of a purchase.
import { euro } from "../courses/content.ts";

/** Sends through Resend. False when it did not leave. The same `key` never sends twice in a day. */
export async function mail(to: string, subject: string, text: string, key?: string) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: "Bearer " + process.env.RESEND_API_KEY,
      "content-type": "application/json",
      ...(key && { "idempotency-key": key }),
    },
    body: JSON.stringify({ from: process.env.BOOKING_MAIL_FROM || "Fede Infe School <noreply@fedeinfe.ai>", to: [to], subject, text }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  return !!response?.ok;
}

/**
 * The confirmation the law asks for after a sale at a distance (Codice del consumo, art. 51 c. 7).
 * The buyer loses the right of withdrawal only if this email repeats what they agreed to (art. 59 lett. o).
 */
export function receipt(paid: { payment: string; cents: number; consent: string }) {
  const day = new Date(paid.consent).toLocaleDateString("it-IT", { dateStyle: "long", timeZone: "Europe/Rome" });
  return [
    "Ciao,",
    "",
    "il pagamento è confermato e il corso è aperto: https://fedeinfe.ai/school/area",
    "",
    "Cosa hai comprato: Claude per intero, con accesso personale senza scadenza a lezioni, file e aggiornamenti.",
    `Quanto hai pagato: ${euro(paid.cents / 100)}, una volta sola.`,
    `Riferimento: ${paid.payment}`,
    "",
    `Il giorno ${day}, prima di pagare, hai chiesto di entrare subito nel corso e hai accettato di perdere così il diritto di recesso di 14 giorni (articolo 59, lettera o, del Codice del consumo). Per questo non sono previsti rimborsi se cambi idea.`,
    "Resta la garanzia legale di conformità: se il corso non funziona o non è come l’ho descritto, scrivi a info@fedeinfe.ai.",
    "",
    "Le condizioni complete: https://fedeinfe.ai/school/privacy#condizioni",
    "",
    "Buon lavoro,",
    `Federico Infelici · P. IVA 02427350513 · ${process.env.SCHOOL_SELLER ?? ""}`,
  ].join("\n");
}
