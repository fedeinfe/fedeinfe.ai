// The School's letters: what each one says. They leave through the outbox, which keeps them until Resend has taken them.
import { euro } from "../courses/content.ts";
import { button, color, escape, firstName, page, SITE } from "../consulting/mail.ts";
import type { Order } from "./store";

/** In the words of a letter it becomes a sign-in link, made when the letter leaves. The database never holds it. */
export const door = "{{entra}}";
export type Words = {
  subject: string;
  badge: string;
  heading: string;
  /** Plain text: an empty line starts a new paragraph. */
  text: string;
  button?: { label: string; href: string };
  /** After the signature, small. */
  foot?: string;
  /** Who writes back reaches this address. */
  replyTo?: string;
};

const links = (html: string) => html.replace(/https:\/\/[^\s<]+[^\s<.,;:!?)]/g, (link) => `<a href="${link}" style="color:${color.saffron};text-decoration:underline;">${link.replace(/^https:\/\//, "")}</a>`);
const paragraphs = (text: string) =>
  text
    .trim()
    .split(/\n{2,}/)
    .map((part) => links(escape(part)).replace(/\n/g, "<br>"));

export function dress(words: Words) {
  const [first, ...rest] = paragraphs(words.text);
  const sign = `Federico`;
  const html = page({
    title: words.subject,
    preheader: words.text.trim().split("\n")[0].slice(0, 140),
    badge: escape(words.badge),
    heading: escape(words.heading),
    // The first paragraph is on the saffron card: a link there has to be dark.
    intro: first.replaceAll(color.saffron, color.onSaffron),
    actions: words.button ? button(words.button.href, escape(words.button.label)) : "",
    cards: "",
    closing: [...rest, `<b style="color:${color.ink};">${sign}</b>`].join("<br><br>"),
    footer: [words.foot && links(escape(words.foot)).replace(/\n/g, "<br>"), `Federico Infelici · P. IVA 02427350513 · <a href="${SITE}/school/" style="color:${color.faint};">Fede Infe School</a>`].filter(Boolean).join("<br><br>"),
  });
  const text = [words.text.trim(), words.button && `${words.button.label}: ${words.button.href}`, sign, words.foot, "Federico Infelici · P. IVA 02427350513 · fedeinfe.ai/school"].filter(Boolean).join("\n\n");
  return { html, text };
}

const hello = (name: string) => (name ? `Ciao ${firstName(name)},` : "Ciao,");

export const access = (link: string): Words => ({
  subject: "Il tuo accesso a Fede Infe School",
  badge: "Il tuo link",
  heading: "Entra in aula",
  text: "Tocca il bottone entro 15 minuti. Il link vale una volta sola.",
  button: { label: "Entra", href: link },
  foot: "Non hai chiesto tu il link? Ignora questa email: senza il link non entra nessuno.",
});

/**
 * The confirmation the law asks for after a sale at a distance (Codice del consumo, art. 51 c. 7).
 * The buyer loses the right of withdrawal only if this letter repeats what they agreed to (art. 59 lett. o).
 */
export function receipt(order: Pick<Order, "payment" | "cents" | "consent" | "invoice">, seller: string): Words {
  const when = new Date(order.consent).toLocaleDateString("it-IT", { dateStyle: "long", timeZone: "Europe/Rome" });
  return {
    subject: "Il corso è tuo: Claude per intero",
    badge: "Pagamento confermato",
    heading: "Il corso è tuo",
    text: [
      "Ciao, il pagamento è confermato e il corso è già aperto. Il bottone qui sotto ti fa entrare senza password e vale sette giorni. Dopo, entri dal sito con questa email.",
      `Cosa hai comprato: Claude per intero, con accesso personale senza scadenza a lezioni, file e aggiornamenti.\nQuanto hai pagato: ${euro(order.cents / 100)}, una volta sola.\nRiferimento: ${order.payment}`,
      order.invoice && "Hai chiesto la fattura: la emetto coi dati che mi hai lasciato e te la mando.",
      `Il giorno ${when}, prima di pagare, hai chiesto di entrare subito nel corso e hai accettato di perdere così il diritto di recesso di 14 giorni (articolo 59, lettera o, del Codice del consumo). Per questo non sono previsti rimborsi se cambi idea.`,
      "Resta la garanzia legale di conformità: se il corso non funziona o non è come l’ho descritto, scrivi a info@fedeinfe.ai.",
      "Le condizioni complete: https://fedeinfe.ai/school/privacy#condizioni",
      "Buon lavoro,",
    ]
      .filter(Boolean)
      .join("\n\n"),
    button: { label: "Entra nel corso", href: door },
    foot: `Venditore: Federico Infelici, ${seller}`,
  };
}

export const gift = (name: string, note: string): Words => ({
  subject: "Hai il corso «Claude per intero»",
  badge: "Un regalo per te",
  heading: "Il corso è aperto",
  text: [
    `${hello(name)} ti ho aperto il corso «Claude per intero». Tocca il bottone ed entri senza password: il link vale sette giorni.`,
    note,
    "Dopo, per rientrare usa questa stessa email su https://fedeinfe.ai/school/accedi",
    "Buon lavoro,",
  ]
    .filter(Boolean)
    .join("\n\n"),
  button: { label: "Entra nel corso", href: door },
});

export const answered = (name: string, lesson: string, link: string, question: string, reply: string): Words => ({
  subject: `Ti ho risposto: ${lesson}`,
  badge: "Una risposta per te",
  heading: lesson,
  text: `${hello(name)} ho letto la tua nota.\n\n${reply}\n\nLa tua nota diceva:\n«${question}»\n\nA presto,`,
  button: { label: "Apri la lezione", href: link },
});

// ---- For Federico

export const sold = (email: string, cents: number, code: string, count: number, link: string): Words => ({
  subject: `Nuova vendita: ${euro(cents / 100)}`,
  badge: "Nuova vendita",
  heading: euro(cents / 100),
  text: `${email} ha comprato Claude per intero${code ? ` col codice ${code}` : ""}.\n\nVendite fino a oggi: ${count}.`,
  button: { label: "Apri la scheda", href: link },
  replyTo: email,
});
export const asked = (items: { who: string; lesson: string; text: string }[], link: string): Words => ({
  subject: items.length > 1 ? `${items.length} domande nuove dal corso` : `Domanda da ${items[0].who}`,
  badge: items.length > 1 ? "Domande nuove" : "Una domanda",
  heading: items.length > 1 ? `${items.length} persone ti hanno scritto` : items[0].lesson,
  text: items.map((q) => `${q.who} · ${q.lesson}\n«${q.text.length > 600 ? q.text.slice(0, 600) + "…" : q.text}»`).join("\n\n"),
  button: { label: "Rispondi", href: link },
});
export const trouble = (subject: string, text: string, link: string): Words => ({
  subject,
  badge: "Da guardare",
  heading: subject,
  text,
  button: { label: "Apri la dashboard", href: link },
});
