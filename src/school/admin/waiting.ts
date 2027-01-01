// The waiting list lives in Resend. Here the dashboard reads it, and writes to it with a broadcast that carries its own unsubscribe link.
import { contactEmail } from "../../consulting/config";
import { limits, segments } from "../../courses/config";
import { dress, type Words } from "../mail";
import { demo } from "../server";

export type Waiting = { email: string; name: string; created: string; confirmed: boolean; gone: boolean; source: string; wish: string };
type Contact = { id: string; email: string; first_name: string | null; created_at: string; unsubscribed: boolean; properties?: Record<string, { value: string } | undefined> };

async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch("https://api.resend.com" + path, {
      method,
      headers: { authorization: "Bearer " + process.env.RESEND_API_KEY, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) return (await response.json()) as T;
    if (response.status !== 429 || attempt > 3) throw Error(`Resend ${response.status}`);
    await new Promise((go) => setTimeout(go, 1000));
  }
}

const sample: Waiting[] = [
  { email: "nora@example.test", name: "Nora", created: "2026-12-29", confirmed: true, gone: false, source: "agent-desktop", wish: "Le mail ai fornitori" },
  { email: "ivo@example.test", name: "Ivo", created: "2026-12-27", confirmed: true, gone: false, source: "diretto", wish: "" },
  { email: "pia@example.test", name: "", created: "2026-12-26", confirmed: false, gone: false, source: "diretto", wish: "I conti di casa" },
];
let copy: { at: number; list: Waiting[] } | undefined;
/** Everybody on the list, newest first. Read again at most every five minutes. */
export async function waiting(): Promise<Waiting[]> {
  if (demo) return sample;
  if (copy && copy.at > Date.now() - 300_000) return copy.list;
  const found: { contact: Contact; confirmed: boolean }[] = [];
  for (const confirmed of [true, false])
    for (let after = ""; ; ) {
      const page = await api<{ data: Contact[]; has_more: boolean }>("GET", `/contacts?segment_id=${confirmed ? segments.confirmed : segments.pending}&limit=100${after}`);
      found.push(...page.data.map((contact) => ({ contact, confirmed })));
      if (!page.has_more || !page.data.length) break;
      after = "&after=" + page.data.at(-1)!.id;
    }
  // What they wrote takes one more request each: only for the latest ones.
  found.sort((a, b) => b.contact.created_at.localeCompare(a.contact.created_at));
  const list: Waiting[] = [];
  for (const [i, { contact, confirmed }] of found.entries()) {
    const full = i < 60 ? await api<Contact>("GET", "/contacts/" + contact.id).catch(() => contact) : contact;
    list.push({
      email: contact.email,
      name: contact.first_name ?? "",
      created: contact.created_at.slice(0, 10),
      confirmed,
      gone: contact.unsubscribed,
      source: full.properties?.corsi_provenienza?.value ?? "",
      wish: full.properties?.corsi_richiesta?.value ?? "",
    });
  }
  copy = { at: Date.now(), list };
  return list;
}

/** One letter to everybody who confirmed and has not left. */
export async function broadcast(words: Words) {
  if (demo) return;
  const leave = "Non vuoi più queste email? ";
  const { html, text } = dress({ ...words, foot: "Ricevi questa email perché hai chiesto di sapere quando apre il corso." });
  const { id } = await api<{ id: string }>("POST", "/broadcasts", {
    segment_id: segments.confirmed,
    name: words.subject,
    from: process.env.BOOKING_MAIL_FROM || "Federico di Fede Infe School <noreply@fedeinfe.ai>",
    reply_to: contactEmail,
    subject: words.subject,
    html: html.replace("</body>", `<p style="text-align:center;font:12px Arial;color:#aaa195;padding:0 16px 30px;">${leave}<a href="{{{RESEND_UNSUBSCRIBE_URL}}}" style="color:#aaa195;">Cancellati</a></p></body>`),
    text: text + "\n\n" + leave + "{{{RESEND_UNSUBSCRIBE_URL}}}",
  });
  await api("POST", `/broadcasts/${id}/send`, {});
}
export { limits };
