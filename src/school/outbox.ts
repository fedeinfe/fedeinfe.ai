// Every letter of the School passes from here: it is written down first, then sent, and tried again until Resend takes it.
import { contactEmail } from "../consulting/config";
import { access, door, dress, type Words } from "./mail";
import { demo, site, store } from "./server";
import { day, type Letter } from "./store";
import { derive } from "./vault";

const minute = 60_000;
const pause = (ms: number) => new Promise((go) => setTimeout(go, ms));
/** Letters to many people leave a few at a time: Resend's free plan allows 100 a day, and the sign-in links need room. */
export const dailyLimit = () => Number(store().setting("mail.daily")) || 60;
/** Until when Resend asked to wait. */
let closed = 0;

async function send(to: string, words: Words, key?: string) {
  const { html, text } = dress(words);
  if (demo) return console.log(`[email di prova] a ${to}: ${words.subject}`), { ok: true, error: "", final: true, wait: false };
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: "Bearer " + process.env.RESEND_API_KEY,
      "content-type": "application/json",
      // The same letter never leaves twice, even if the answer got lost.
      ...(key && { "idempotency-key": key }),
    },
    body: JSON.stringify({
      from: process.env.BOOKING_MAIL_FROM || "Federico di Fede Infe School <noreply@fedeinfe.ai>",
      to: [to],
      reply_to: words.replyTo ?? contactEmail,
      subject: words.subject,
      html,
      text,
    }),
    signal: AbortSignal.timeout(10_000),
  }).catch((cause) => cause as Error);
  if (response instanceof Error) return { ok: false, error: response.message, final: false, wait: false };
  if (response.ok) return { ok: true, error: "", final: true, wait: false };
  const error = response.status + " " + (await response.text()).slice(0, 200);
  // Too many for today: nobody's fault, so it does not count as a try.
  const wait = response.status === 429;
  if (wait) closed = Date.now() + (error.includes("quota") ? 10 * minute : 3_000);
  return { ok: false, error, wait, final: response.status === 422 || response.status === 403 };
}

/** Sends one letter. Whoever arrives first takes it: for two minutes the others, in this server or in the next one, leave it alone. */
async function deliver(id: number) {
  const letter = store().one<Letter>("UPDATE mails SET sent=? WHERE id=? AND state='attesa' AND sent<=? RETURNING *", Date.now() + 2 * minute, id, Date.now());
  if (!letter) return false;
  const words: Words = JSON.parse(letter.body);
  const key = `school-${letter.id}-${letter.created}`;
  // The same link at every try: Resend refuses a letter that changes under the same key.
  if (words.button?.href === door) words.button.href = `${site}/school/entra?next=area#${store().issue(letter.email, 7 * 24 * 60, derive(key))}`;
  const { ok, error, final, wait } = await send(letter.email, words, key);
  const tries = letter.tries + (wait ? 0 : 1);
  // With an hour between the last ones it goes on for more than two days.
  const state = ok ? "partita" : final || tries >= 60 ? "errore" : "attesa";
  // While it waits, `sent` says when to try again.
  store().run("UPDATE mails SET state=?,tries=?,sent=?,error=? WHERE id=?", state, tries, ok ? Date.now() : Date.now() + Math.min(tries * tries, 60) * minute, error, letter.id);
  return ok;
}

/** Writes a letter down. Inside the transaction of an order, the two stay together. */
export function draft(email: string, kind: string, words: Words, student?: string) {
  if (!email) return 0;
  const { lastInsertRowid } = store().run(
    "INSERT INTO mails(email,student,kind,subject,body,created) VALUES(?,?,?,?,?,?)",
    email, student ?? null, kind, words.subject, JSON.stringify(words), Date.now(),
  );
  return Number(lastInsertRowid);
}
/** Sends at once what has just been written. What does not leave stays in the queue. */
export async function dispatch(...ids: number[]) {
  for (const id of ids) if (id && closed <= Date.now()) await deliver(id);
}
/** Writes and sends. */
export const post = (email: string, kind: string, words: Words, student?: string) => dispatch(draft(email, kind, words, student));

/** The sign-in link. It leaves now or never, and its words are not kept: whoever reads the database must not get in. */
export async function postAccess(email: string, link: string) {
  const words = access(link);
  const { ok, error } = await send(email, words);
  store().run("INSERT INTO mails(email,kind,subject,state,tries,created,sent,error) VALUES(?,'accesso',?,?,1,?,?,?)", email, words.subject, ok ? "partita" : "errore", Date.now(), ok ? Date.now() : 0, error);
  return ok;
}

let working = false;
/** Sends what is waiting: first what one person expects, then the letters to many. */
export async function flush() {
  if (working || closed > Date.now()) return;
  working = true;
  try {
    const due = (many: boolean, limit: number) =>
      store().all<Letter>(`SELECT * FROM mails WHERE state='attesa' AND kind${many ? "" : "!"}='avviso' AND sent<=? ORDER BY created LIMIT ?`, Date.now(), limit);
    const today = Date.parse(day() + "T00:00:00+01:00");
    const gone = store().one<{ n: number }>("SELECT count(*) n FROM mails WHERE kind='avviso' AND state='partita' AND sent>=?", today)!.n;
    for (const letter of [...due(false, 50), ...due(true, Math.max(0, dailyLimit() - gone))]) {
      if (closed > Date.now()) break;
      await deliver(letter.id);
      if (!demo) await pause(600);
    }
  } finally {
    working = false;
  }
}
