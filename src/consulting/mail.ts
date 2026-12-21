// The two emails a booking sends, in the site's look: the confirmation to the visitor and the notice to Federico.
// They leave through Resend from a fedeinfe.ai address; without RESEND_API_KEY Google's own invitation goes out instead.
import { Buffer } from "node:buffer";
import type { Booking } from "./calendar.ts";
import { callerPhone, contactEmail, rules } from "./config.ts";

/** A booking once it is in the calendar. */
export interface Booked extends Booking {
  /** The event's iCalendar UID, so the attached file and the calendar event are one and the same. */
  uid: string;
  videoUrl?: string;
  /** The event in Federico's Google Calendar. */
  link?: string;
}

export interface Message {
  to: string;
  replyTo: string;
  subject: string;
  html: string;
  text: string;
  attachments?: { filename: string; content: string; contentType: string }[];
}

export const SITE = "https://fedeinfe.ai";
const zone = rules.timeZone;

export const color = {
  page: "#14110f",
  card: "#221d19",
  rim: "#3a322b",
  ink: "#f5f5f7",
  soft: "#b3aca5",
  faint: "#857d75",
  saffron: "#ffc53d",
  onSaffron: "#1e1302",
  glow: "#3a2c10",
};
// Single quotes only: the stack goes inside style="…" attributes.
const font = "-apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

// ---- Words

const upper = (text: string) => text.replace(/^./, (letter) => letter.toUpperCase());
const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("it-IT", { timeZone: zone, ...options });
const longDay = format({ weekday: "long", day: "numeric", month: "long" });
const fullDay = format({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
const shortDay = format({ weekday: "short", day: "numeric", month: "short" });
const hour = format({ hour: "numeric", minute: "2-digit" });

/** "lunedì 7 dicembre alle 9:00" */
export function when(booked: Booked) {
  return `${longDay.format(booked.start)} alle ${hour.format(booked.start)}`;
}

const span = (booked: Booked) => `${upper(fullDay.format(booked.start))}, ${hour.format(booked.start)}–${hour.format(booked.end)}`;
export const firstName = (name: string) => name.split(/\s+/)[0] ?? name;

export function escape(text: string) {
  return text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}

/** Text the visitor wrote, safe for HTML, with its line breaks kept. */
const written = (text: string) => escape(text).replace(/\r?\n/g, "<br>");

// ---- Calendar file and link

const stamp = (time: number) => new Date(time).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

function icsText(text: string) {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Lines longer than 75 bytes continue on the next line after a space, as the format requires. */
function fold(line: string) {
  const parts: string[] = [];
  let current = "";
  for (const character of line) {
    if (Buffer.byteLength(current + character) > (parts.length ? 74 : 75)) {
      parts.push(current);
      current = "";
    }
    current += character;
  }
  return [...parts, current].join("\r\n ");
}

function where(booked: Booked) {
  return booked.channel === "video" ? (booked.videoUrl ?? "Google Meet") : `Telefonata: ti chiamo al ${booked.phone} dal ${callerPhone}`;
}

function eventDetails(booked: Booked) {
  return [
    `Call conoscitiva di ${rules.durationMinutes} minuti sull’automazione dei processi di ${booked.company}.`,
    booked.channel === "video" ? `Google Meet: ${booked.videoUrl ?? "il link arriva nell’invito"}` : `Ti chiamo io al ${booked.phone} dal ${callerPhone}.`,
    `Per spostarla scrivi a ${contactEmail}.`,
  ].join("\n");
}

/** The call as a calendar file, for Apple Calendar, Outlook and the rest. */
export function invitation(booked: Booked) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//fedeinfe.ai//Prenotazioni//IT",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${booked.uid}`,
    `DTSTAMP:${stamp(Date.now())}`,
    `DTSTART:${stamp(booked.start)}`,
    `DTEND:${stamp(booked.end)}`,
    `SUMMARY:${icsText("Call con Federico Infelici")}`,
    `DESCRIPTION:${icsText(eventDetails(booked))}`,
    `LOCATION:${icsText(where(booked))}`,
    ...(booked.videoUrl ? [`URL:${booked.videoUrl}`] : []),
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:Call con Federico Infelici",
    "TRIGGER:-PT15M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** A link that opens Google Calendar with the call already filled in. */
export function googleLink(booked: Booked) {
  const query = new URLSearchParams({
    action: "TEMPLATE",
    text: "Call con Federico Infelici",
    dates: `${stamp(booked.start)}/${stamp(booked.end)}`,
    details: eventDetails(booked),
    location: where(booked),
    ctz: zone,
  });
  return "https://calendar.google.com/calendar/render?" + query.toString();
}

// ---- Layout

export function button(href: string, label: string, primary = true) {
  const look = primary
    ? `background:${color.saffron};color:${color.onSaffron};border:1px solid ${color.saffron};`
    : `background:${color.card};color:${color.ink};border:1px solid ${color.rim};`;
  return `<a href="${escape(href)}" style="${look}display:inline-block;margin:0 8px 8px 0;padding:13px 22px;border-radius:999px;font-family:${font};font-size:15px;font-weight:700;line-height:20px;text-decoration:none;mso-padding-alt:0;">${label}</a>`;
}

function rows(entries: [string, string | undefined][]) {
  return entries
    .filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(
      ([label, value], index) => `<tr>
  <td style="padding:${index ? "14px" : "0"} 0 0;font-family:${font};">
    <div style="font-size:12px;line-height:16px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:${color.faint};">${label}</div>
    <div style="padding-top:4px;font-size:16px;line-height:23px;color:${color.ink};">${value}</div>
  </td>
</tr>`,
    )
    .join("\n");
}

function card(title: string, body: string) {
  return `<tr><td style="padding:12px 0 0;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${color.card};border:1px solid ${color.rim};border-radius:20px;">
    <tr><td style="padding:22px 24px 24px;">
      <div style="font-family:${font};font-size:17px;line-height:22px;font-weight:700;color:${color.ink};padding-bottom:14px;">${title}</div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${body}</table>
    </td></tr>
  </table>
</td></tr>`;
}

function topicsList(topics: string[]) {
  return topics
    .map(
      (topic) =>
        `<span style="display:inline-block;margin:0 6px 6px 0;padding:5px 11px;border-radius:999px;background:${color.glow};color:${color.saffron};font-size:14px;line-height:19px;font-weight:600;">${escape(topic)}</span>`,
    )
    .join("");
}

export function page(options: { title: string; preheader: string; badge: string; heading: string; intro: string; actions: string; cards: string; closing: string; footer: string }) {
  return `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>${escape(options.title)}</title>
</head>
<body style="margin:0;padding:0;background:${color.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${color.page};">${escape(options.preheader)}&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${color.page};">
<tr><td align="center" style="padding:28px 16px 40px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">

<tr><td style="padding:0 4px 20px;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
    <td style="padding-right:12px;"><img src="${SITE}/email/avatar.jpg" width="44" height="44" alt="" style="display:block;width:44px;height:44px;border-radius:22px;border:2px solid ${color.saffron};"></td>
    <td style="font-family:${font};">
      <div style="font-size:16px;line-height:20px;font-weight:700;color:${color.ink};">Federico Infelici</div>
      <div style="font-size:13px;line-height:18px;color:${color.soft};"><a href="${SITE}" style="color:${color.soft};text-decoration:none;">fedeinfe.ai</a></div>
    </td>
  </tr></table>
</td></tr>

<tr><td>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${color.card};background-image:linear-gradient(160deg,${color.glow} 0%,${color.card} 60%);border:1px solid ${color.rim};border-radius:24px;">
    <tr><td style="padding:28px 24px 28px;font-family:${font};">
      <span style="display:inline-block;padding:5px 12px;border-radius:999px;background:${color.glow};color:${color.saffron};font-size:13px;line-height:18px;font-weight:700;">&#9679;&nbsp; ${options.badge}</span>
      <h1 style="margin:16px 0 0;font-size:28px;line-height:34px;font-weight:800;letter-spacing:-.02em;color:${color.ink};">${options.heading}</h1>
      <p style="margin:12px 0 0;font-size:16px;line-height:24px;color:${color.soft};">${options.intro}</p>
      ${options.actions ? `<div style="padding-top:22px;margin-bottom:-8px;">${options.actions}</div>` : ""}
    </td></tr>
  </table>
</td></tr>

${options.cards}

<tr><td style="padding:24px 4px 0;font-family:${font};font-size:16px;line-height:24px;color:${color.soft};">${options.closing}</td></tr>

<tr><td style="padding:28px 4px 0;font-family:${font};font-size:12px;line-height:18px;color:${color.faint};">${options.footer}</td></tr>

</table>
</td></tr>
</table>
</body>
</html>`;
}

// ---- The two emails

/** To the person who booked: the call, how it happens and what they told me. */
export function confirmation(booked: Booked): Message {
  const video = booked.channel === "video";
  const how = video
    ? `Videochiamata su Google Meet<br><a href="${escape(booked.videoUrl ?? "")}" style="color:${color.saffron};text-decoration:underline;">${escape((booked.videoUrl ?? "").replace(/^https:\/\//, ""))}</a>`
    : `Ti chiamo io al ${escape(booked.phone)}<br><span style="color:${color.soft};">dal ${escape(callerPhone)}</span>`;
  const actions = [
    video && booked.videoUrl ? button(booked.videoUrl, "Entra nella call") : "",
    button(googleLink(booked), "Aggiungi a Google Calendar", !(video && booked.videoUrl)),
  ]
    .filter(Boolean)
    .join("");

  const html = page({
    title: "Call confermata",
    preheader: `${span(booked)} · ${video ? "Google Meet" : "ti chiamo io"}`,
    badge: "Call confermata",
    heading: `Ci sentiamo <span style="color:${color.saffron};">${escape(when(booked))}</span>`,
    intro: `Ciao ${escape(firstName(booked.name))}, grazie per aver prenotato. In ${rules.durationMinutes} minuti mi racconti come lavorate e ti dico cosa si può automatizzare e da dove conviene partire.`,
    actions:
      actions +
      `<div style="padding-top:6px;font-size:13px;line-height:19px;color:${color.faint};">Usi Apple Calendar o Outlook? Apri l’allegato <b style="color:${color.soft};">invito.ics</b>.</div>`,
    cards:
      card(
        "La call",
        rows([
          ["Quando", `${escape(span(booked))} <span style="color:${color.soft};">(ora italiana)</span>`],
          ["Come", how],
        ]),
      ) +
      card(
        "Cosa mi hai raccontato",
        rows([
          ["Azienda", escape(booked.company)],
          ["Quante persone siete", escape(booked.team)],
          ["Cosa vorresti automatizzare", topicsList(booked.topics)],
          ["Il compito che vi porta via più tempo", booked.note ? written(booked.note) : undefined],
          ["I tuoi contatti", [booked.name, booked.email, booked.phone].filter(Boolean).map(escape).join("<br>")],
        ]),
      ),
    closing: `Prima della call leggo le tue risposte, così partiamo subito dal concreto. Se devi spostarla o vuoi aggiungere qualcosa, rispondi a questa email.<br><br>A presto,<br><b style="color:${color.ink};">Federico</b>`,
    footer: `Federico Infelici · Software e automazione con l’AI · <a href="${SITE}" style="color:${color.faint};">fedeinfe.ai</a><br>Ricevi questa email perché hai prenotato una call su fedeinfe.ai. <a href="${SITE}/consulenza/#privacy" style="color:${color.faint};">Come tratto i tuoi dati</a>.`,
  });

  const text = [
    `Ciao ${firstName(booked.name)},`,
    "",
    `la call è confermata: ci sentiamo ${when(booked)}.`,
    "",
    `Quando: ${span(booked)} (ora italiana)`,
    video ? `Come: videochiamata su Google Meet, ${booked.videoUrl ?? ""}` : `Come: ti chiamo io al ${booked.phone} dal ${callerPhone}`,
    `Aggiungi a Google Calendar: ${googleLink(booked)}`,
    "Usi Apple Calendar o Outlook? Apri l’allegato invito.ics.",
    "",
    "Cosa mi hai raccontato",
    `Azienda: ${booked.company}`,
    `Quante persone siete: ${booked.team}`,
    `Cosa vorresti automatizzare: ${booked.topics.join(", ")}`,
    ...(booked.note ? [`Il compito che vi porta via più tempo: ${booked.note}`] : []),
    `I tuoi contatti: ${[booked.name, booked.email, booked.phone].filter(Boolean).join(", ")}`,
    "",
    "Prima della call leggo le tue risposte, così partiamo subito dal concreto. Se devi spostarla o vuoi aggiungere qualcosa, rispondi a questa email.",
    "",
    "A presto,",
    "Federico",
    "",
    "Federico Infelici · fedeinfe.ai",
  ].join("\n");

  return {
    to: booked.email,
    replyTo: contactEmail,
    subject: `Call confermata: ${when(booked)}`,
    html,
    text,
    attachments: [{ filename: "invito.ics", content: Buffer.from(invitation(booked)).toString("base64"), contentType: "text/calendar" }],
  };
}

/** To Federico: who booked, when, and everything they wrote. Replying writes to them. */
export function notice(booked: Booked, to: string): Message {
  const video = booked.channel === "video";
  const telephone = booked.phone ? `<a href="tel:${escape(booked.phone.replace(/[^\d+]/g, ""))}" style="color:${color.saffron};text-decoration:underline;">${escape(booked.phone)}</a>` : "";
  const how = video
    ? `Google Meet<br><a href="${escape(booked.videoUrl ?? "")}" style="color:${color.saffron};text-decoration:underline;">${escape((booked.videoUrl ?? "").replace(/^https:\/\//, ""))}</a>`
    : `Lo chiami tu al ${telephone}`;
  const actions = [
    booked.link ? button(booked.link, "Apri nel calendario") : "",
    button(`mailto:${booked.email}`, `Scrivi a ${escape(firstName(booked.name))}`, !booked.link),
  ]
    .filter(Boolean)
    .join("");

  const html = page({
    title: "Nuova call prenotata",
    preheader: `${booked.name} · ${booked.company} · ${span(booked)}`,
    badge: "Nuova call prenotata",
    heading: `${escape(booked.name)} <span style="color:${color.soft};font-weight:700;">·</span> <span style="color:${color.saffron};">${escape(booked.company)}</span>`,
    intro: `${escape(upper(when(booked)))}, ${rules.durationMinutes} minuti, ${video ? "in videochiamata" : "al telefono"}. È già nel calendario.`,
    actions,
    cards:
      card(
        "La call",
        rows([
          ["Quando", escape(span(booked))],
          ["Come", how],
        ]),
      ) +
      card(
        "Cosa ha raccontato",
        rows([
          ["Azienda", escape(booked.company)],
          ["Quante persone sono", escape(booked.team)],
          ["Cosa vorrebbe automatizzare", topicsList(booked.topics)],
          ["Il compito che porta via più tempo", booked.note ? written(booked.note) : undefined],
        ]),
      ) +
      card(
        "Contatti",
        rows([
          ["Nome", escape(booked.name)],
          ["Email", `<a href="mailto:${escape(booked.email)}" style="color:${color.saffron};text-decoration:underline;">${escape(booked.email)}</a>`],
          ["Telefono", telephone || undefined],
        ]),
      ),
    closing: `Rispondendo a questa email scrivi direttamente a ${escape(firstName(booked.name))}. La conferma con il riepilogo è già partita.`,
    footer: `Prenotazione arrivata da <a href="${SITE}/consulenza/" style="color:${color.faint};">fedeinfe.ai/consulenza</a>.`,
  });

  const text = [
    `Nuova call prenotata: ${booked.name}, ${booked.company}`,
    "",
    `Quando: ${span(booked)}`,
    video ? `Come: Google Meet, ${booked.videoUrl ?? ""}` : `Come: lo chiami tu al ${booked.phone}`,
    ...(booked.link ? [`Nel calendario: ${booked.link}`] : []),
    "",
    `Quante persone sono: ${booked.team}`,
    `Cosa vorrebbe automatizzare: ${booked.topics.join(", ")}`,
    ...(booked.note ? [`Il compito che porta via più tempo: ${booked.note}`] : []),
    "",
    `Email: ${booked.email}`,
    ...(booked.phone ? [`Telefono: ${booked.phone}`] : []),
  ].join("\n");

  return {
    to,
    replyTo: booked.email,
    subject: `Nuova call: ${booked.company} · ${shortDay.format(booked.start)}, ${hour.format(booked.start)}`,
    html,
    text,
  };
}

// ---- Sending

export interface Mailer {
  send(message: Message, key: string): Promise<void>;
  /** Where the notice of a new booking goes. Without it only the visitor gets an email. */
  notifyTo?: string;
}

/** Resend, when a key is set. Null otherwise, and the calendar sends its own invitation. */
export function mailer(): Mailer | null {
  const env = process.env;
  if (!env.RESEND_API_KEY) return null;
  const from = env.BOOKING_MAIL_FROM || "Federico Infelici <noreply@fedeinfe.ai>";
  return {
    notifyTo: env.BOOKING_NOTIFY_TO || undefined,
    async send(message, key) {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: "Bearer " + env.RESEND_API_KEY,
          "content-type": "application/json",
          // A retried request with the same key sends nothing twice.
          "idempotency-key": key,
        },
        body: JSON.stringify({
          from,
          to: [message.to],
          reply_to: message.replyTo,
          subject: message.subject,
          html: message.html,
          text: message.text,
          attachments: message.attachments?.map((file) => ({ filename: file.filename, content: file.content, content_type: file.contentType })),
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error("Resend " + response.status + ": " + (await response.text()).slice(0, 200));
    },
  };
}
