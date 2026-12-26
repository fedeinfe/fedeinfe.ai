// The waiting list: the form saves the person in Resend, the email's link moves them to the confirmed segment.
// The person is saved before the email leaves, so a spent email quota delays the confirmation and loses nobody.
import { isEmail, limit, line, Refusal } from "../consulting/booking";
import { limits, segments } from "./config";
import { confirmEmail } from "./mail";
import { issue, verify } from "./token";

const DAY = 86_400_000;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const secret = () => process.env.RESEND_API_KEY ?? "";

interface Contact {
  email: string;
  first_name: string | null;
  created_at: string;
  properties?: Record<string, { value: string } | undefined>;
}

async function resend(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  if (!secret()) throw new Refusal(503, "unavailable");
  return fetch("https://api.resend.com" + path, {
    method,
    headers: { authorization: "Bearer " + secret(), "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
}

/** A call that must succeed. */
async function call<T>(method: string, path: string, body?: unknown) {
  const response = await resend(method, path, body);
  if (!response.ok) throw new Error(`Resend ${method} ${path.split("/")[1]} ${response.status}: ${(await response.text()).slice(0, 200)}`);
  return (await response.json()) as T;
}

const at = (email: string) => "/contacts/" + encodeURIComponent(email);

async function isConfirmed(email: string) {
  const response = await resend("GET", at(email) + "/segments");
  if (response.status === 404) return false;
  if (!response.ok) throw new Error("Resend segments " + response.status);
  const { data } = (await response.json()) as { data: { id: string }[] };
  return data.some((segment) => segment.id === segments.confirmed);
}

// ---- Email

/** Emails sent today by the whole account, as Resend last reported it. */
let quota = { day: "", used: 0 };
const today = () => new Date().toISOString().slice(0, 10);

/** Sends the link. False when today's emails are finished: the sweep tries again later. */
async function sendLink(email: string, name: string) {
  if (quota.day === today() && quota.used >= limits.dailyEmails) return false;
  const message = confirmEmail(name, issue(email, Date.now() + limits.linkDays * DAY, secret()));
  const response = await resend("POST", "/emails", {
    from: process.env.BOOKING_MAIL_FROM || "Federico Infelici <noreply@fedeinfe.ai>",
    to: [email],
    reply_to: message.replyTo,
    subject: message.subject,
    html: message.html,
    text: message.text,
  });
  const used = Number(response.headers.get("x-resend-daily-quota"));
  if (used) quota = { day: today(), used };
  if (response.status === 429) return false;
  if (!response.ok) throw new Error("Resend emails " + response.status + ": " + (await response.text()).slice(0, 200));
  return true;
}

// ---- The two things a visitor does

export async function join(input: Record<string, unknown>, visitor: string) {
  const email = line(input.email, 120).toLowerCase();
  const name = line(input.name, 60);
  const wish = line(input.wish, 500);
  const source = line(input.source, 60).toLowerCase().replace(/[^a-z0-9-]/g, "");
  if (!isEmail(email)) throw new Refusal(422, "invalid", { email: "Controlla l’indirizzo email: manca qualcosa." });

  // The hidden field stays empty for people. A filled one gets the same answer as a real request.
  if (line(input.website, 200) !== "" || !(Number(input.elapsed) >= limits.minFillSeconds * 1000)) return { sent: true };
  limit("list:" + visitor, limits.perVisitorPerHour, 60);
  limit("list:" + email, limits.perVisitorPerHour, 60);

  // Whoever is already on the list just gets the link again: what they told us stays as it was.
  const known = await isConfirmed(email);
  if (!known) {
    await call("POST", "/contacts", {
      email,
      ...(name && { first_name: name }),
      properties: {
        ...(wish && { corsi_richiesta: wish }),
        corsi_provenienza: source || "diretto",
        corsi_iscrizione: new Date().toISOString(),
        corsi_email: "da mandare",
      },
      segments: [{ id: segments.pending }],
    });
  }
  const sent = await sendLink(email, name).catch((cause) => {
    console.error("[corsi] link non inviato", cause);
    return false;
  });
  if (!known) {
    if (sent) await call("PATCH", at(email), { properties: { corsi_email: "mandata" } });
    else waiting = true;
  }
  return { sent };
}

export async function confirm(input: Record<string, unknown>) {
  const email = verify(line(input.token, 600), secret());
  if (!email) throw new Refusal(410, "expired");
  // Opening the link also brings back someone who had unsubscribed. The contact may have been deleted meanwhile.
  // The date of the first confirmation stays: it decides who keeps the launch price.
  const known = await isConfirmed(email);
  await call("POST", "/contacts", {
    email,
    unsubscribed: false,
    ...(!known && { properties: { corsi_conferma: new Date().toISOString() } }),
    segments: [{ id: segments.confirmed }],
  });
  await call("PATCH", at(email), { unsubscribed: false });
  await resend("DELETE", `${at(email)}/segments/${segments.pending}`);
  return { ok: true };
}

/** Whether this person confirmed their place before sales opened: they keep the launch price. Throws when Resend does not answer. */
export async function early(email: string, opened = process.env.SCHOOL_OPENED) {
  const response = await resend("GET", at(email));
  if (response.status === 404) return false;
  if (!response.ok) throw new Error("Resend contact " + response.status);
  const confirmed = Date.parse(((await response.json()) as Contact).properties?.corsi_conferma?.value ?? "");
  return confirmed < (Date.parse(opened ?? "") || Infinity);
}

// ---- The sweep: late emails and old requests

/** True while someone may still be owed an email. Unknown after a restart, so the first sweep always looks. */
let waiting = true;
let cleaned = 0;

async function sweep() {
  if (!secret() || (!waiting && Date.now() - cleaned < DAY)) return;
  const people: (Contact & { id: string })[] = [];
  for (let after = ""; ; ) {
    const page = await call<{ data: (Contact & { id: string })[]; has_more: boolean }>("GET", `/contacts?segment_id=${segments.pending}&limit=100${after}`);
    people.push(...page.data);
    if (!page.has_more || !page.data.length) break;
    after = "&after=" + page.data.at(-1)!.id;
  }
  waiting = false;
  for (const person of people) {
    await pause(250);
    if (Date.now() - Date.parse(person.created_at.replace(" ", "T").replace(/\+00$/, "Z")) > limits.pendingDays * DAY) {
      await call("DELETE", at(person.email));
      continue;
    }
    const contact = await call<Contact>("GET", at(person.email));
    // A request that is still being handled is a few seconds old: leave it to its own visit.
    const asked = Date.parse(contact.properties?.corsi_iscrizione?.value ?? "");
    if (contact.properties?.corsi_email?.value !== "da mandare" || Date.now() - asked < 60_000) continue;
    if (!(await sendLink(contact.email, contact.first_name ?? ""))) {
      waiting = true;
      break;
    }
    await call("PATCH", at(contact.email), { properties: { corsi_email: "mandata" } });
  }
  cleaned = Date.now();
}

let started = false;

/** Starts the sweep, once. server.mjs asks for it as soon as it listens. */
export function start() {
  if (started) return;
  started = true;
  const run = () =>
    sweep().catch((cause) => {
      waiting = true;
      console.error("[corsi] giro delle conferme", cause);
    });
  setTimeout(run, 5_000).unref();
  setInterval(run, 30 * 60_000).unref();
}
