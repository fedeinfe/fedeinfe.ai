// The rehearsal of the opening, on the built site: lessons sent to the server, Stripe connected from the dashboard, sales open,
// purchases from the page to the classroom, questions, edits, refunds. Lessons are tiny fakes, Resend and Stripe answer from here.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";
import lessons from "../src/school/program.json" with { type: "json" };
import { boss, partner, site, stage } from "./school-stage.mjs";

const folder = mkdtempSync(join(tmpdir(), "school-launch-"));
const local = join(folder, "mac");
const remote = join(folder, "server");
const build1 = join(local, "build-local1");
mkdirSync(remote);
for (const l of lessons) {
  mkdirSync(join(build1, l.slug), { recursive: true });
  const put = (name, text) => writeFileSync(join(build1, l.slug, name), text);
  const quiz = { question: "Domanda?", choices: [{ text: "sì", right: true }, { text: "no", right: false }], why: "perché sì" };
  put("lesson.json", JSON.stringify({ guide: "Guida " + l.id, exercise: "Esercizio", help: "Aiuto", quiz, downloads: l.id === 7 ? [{ name: "preventivo è.pdf", size: 4 }] : [] }));
  if (l.id === 7) put("preventivo è.pdf", "%PDF");
  // Lesson 1 needs more than one piece.
  put("video.mp4", l.id === 1 ? Buffer.alloc(9_000_000, 7) : "film " + l.id);
  put("it.vtt", "WEBVTT");
  put("poster.jpg", "foto");
}
writeFileSync(join(build1, "index.json"), JSON.stringify(lessons));
writeFileSync(join(local, "current"), "build-local1");

const { browser, close, mails, origin, pay, post, tell, ticket, till } = await stage({ SCHOOL_CONTENT: remote });
const db = new DatabaseSync(process.env.SCHOOL_DB);
const one = (sql, ...values) => db.prepare(sql).get(...values);
const send = (...what) => promisify(execFile)(process.execPath, ["scripts/school-publish.mjs", ...what], { env: { ...process.env, SCHOOL_SITE: origin, SCHOOL_CONTENT: local } });
const live = { livemode: true };
const film = "/api/school/media/1/video.mp4";
const yes = { terms: "on", waiver: "on" };
/** A letter sent to this address since the last time somebody looked. */
function letter(to, subject) {
  const at = mails.findIndex((m) => m.to[0] === to && subject.test(m.subject));
  assert.ok(at >= 0, `no letter ${subject} for ${to}: ${mails.map((m) => m.to + " " + m.subject).join(" | ")}`);
  return mails.splice(at, 1)[0];
}
const settled = async (what) => {
  for (let i = 0; i < 100; i++) {
    if (what()) return;
    await new Promise((go) => setTimeout(go, 20));
  }
  assert.fail("waited too long: " + what);
};
/** Fills the checkout and gives back Stripe's page. */
async function checkout(who, body) {
  const to = (await who.submit({ action: "buy", ...yes, ...body })).headers.get("location");
  assert.match(to, /^https:\/\/checkout\.stripe\.com/);
  return to.split("/").at(-1);
}

try {
  const guest = browser();
  const home = () => guest.page("/school/");
  const admin = browser();
  await admin.enter(boss, "admin");

  // ---- Lessons. Only the editing Mac can send them; an approved one is enough to offer the free lesson.
  assert.equal(await guest.status("/api/school/upload"), 404);
  assert.equal(await guest.status("/api/school/upload", { headers: { authorization: "Bearer local-only" } }), 404);
  assert.match((await send("stato")).stdout, /nessuna lezione/);
  assert.doesNotMatch(await home(), /<video/);
  await send("2");
  assert.match(await home(), /Guarda gratis la lezione 2/);
  assert.equal(await (await guest.request("/api/school/media/2/video.mp4")).text(), "film 2");
  assert.match((await admin.press("sales", { open: "1" })).no, /Manca ancora/);
  assert.match((await send("tutte")).stdout, /Online: lezioni 1, 2, .*Inviati 9 MB/);
  assert.match((await send("tutte")).stdout, /Già online/);
  const online = readFileSync(join(remote, "current"), "utf8");
  assert.equal(readFileSync(join(remote, online, lessons[0].slug, "video.mp4")).length, 9_000_000);

  // ---- Stripe, from the dashboard: one webhook of ours, the others untouched, the key nowhere to be read.
  const key = "rk_live_" + "a1B2".repeat(8);
  assert.match((await admin.press("stripe", { key: "ciao" })).no, /non sembra una chiave/);
  till.up = false;
  assert.match((await admin.press("stripe", { key })).no, /Stripe ha risposto/);
  till.up = true;
  assert.match((await admin.press("stripe", { key })).ok, /collegato/);
  assert.deepEqual([...till.hooks.keys()], ["we_other", "we_new"]);
  assert.equal(till.calls.at(-1).data["enabled_events[0]"], "checkout.session.completed");
  assert.ok(!readFileSync(process.env.SCHOOL_DB).includes(key) && !readFileSync(process.env.SCHOOL_DB + "-wal").includes(key));
  assert.ok(!(await admin.page("/school/admin/impostazioni")).includes(key));
  assert.match((await admin.press("sales", { open: "1" })).no, /Manca ancora/);
  await admin.press("seller", { seller: "Via di Prova 1, 52100 Arezzo" });
  assert.doesNotMatch(await guest.page("/school/privacy"), /Via di Prova/);

  // ---- The trial: one real euro before the opening, which is not a sale.
  assert.match(await admin.page("/school/acquista?prova=1"), /Acquisto di prova/);
  assert.match((await guest.submit({ action: "buy", ...yes, email: "x@example.test", trial: "1" })).headers.get("location"), /#lista/);
  const trial = await checkout(admin, { trial: "1" });
  assert.equal(till.sessions.get(trial).amount_total, 100);
  assert.equal(await tell("checkout.session.completed", pay(trial, "pi_trial"), live), 204);
  assert.deepEqual({ ...one("SELECT kind,cents FROM orders WHERE payment='pi_trial'") }, { kind: "prova", cents: 100 });
  assert.match((await admin.press("refund", { payment: "pi_trial" })).ok, /Rimborsati 1/);
  assert.deepEqual([till.calls.at(-1).path, till.calls.at(-1).data.payment_intent, till.calls.at(-1).data.amount], ["refunds", "pi_trial", "100"]);
  assert.match(await home(), /href="#lista" data-buy/);

  // ---- Open.
  mails.length = 0;
  assert.match((await admin.press("sales", { open: "1" })).ok, /aperte/);
  const open = await home();
  assert.match(open, /href="\/school\/acquista" data-main[^>]*>\s*Compra il corso\s*· 79 €/);
  assert.match(open, /href="\/school\/acquista" data-buy/);
  assert.doesNotMatch(open, /Avvisami quando apre|Quando apre la School|Costerà|Demo locale|[Nn]e restano/);
  assert.match(await guest.page("/school/privacy"), /Via di Prova 1/);

  // ---- Marta buys without an account, with a code, and wants an invoice.
  assert.match((await admin.press("code", { code: "amici20", type: "sconto", value: "20", places: "1" })).ok, /AMICI20/);
  const marta = browser();
  const bill = await marta.page("/school/acquista?codice=amici20&da=lista");
  for (const there of [/63,20 €/, /invece di/, /Via di Prova 1, 52100 Arezzo/, /non sono previsti rimborsi/, /P\. IVA 02427350513/]) assert.match(bill, there);
  const order = { email: "Marta@example.test", code: "AMICI20", source: "lista", invoice: "on", "invoice-name": "Marta Rossi", "invoice-tax": "rssmrt80a01a390x", "invoice-address": "Via Uno 1, Arezzo" };
  for (const [wrong, error] of [[{ email: "marta@" }, "email"], [{ waiver: null }, "consensi"], [{ code: "NIENTE" }, "codice"], [{ "invoice-tax": "" }, "fattura"]]) {
    const body = Object.fromEntries(Object.entries({ action: "buy", ...yes, ...order, ...wrong }).filter(([, v]) => v !== null));
    assert.match((await marta.submit(body)).headers.get("location"), new RegExp("errore=" + error));
  }
  const first = await checkout(marta, order);
  const asked = till.calls.at(-1);
  assert.equal(asked.data["line_items[0][price_data][unit_amount]"], "6320");
  assert.equal(asked.data.customer_email, "marta@example.test");
  assert.equal(asked.data.success_url, site + "/school/grazie?ordine={CHECKOUT_SESSION_ID}");
  // A second click opens another page and closes the first: nobody can pay twice from there.
  const again = await checkout(marta, order);
  assert.deepEqual([till.sessions.get(first).status, till.sessions.get(again).status], ["expired", "open"]);
  // The last place of the code is hers while she pays.
  assert.match((await browser().submit({ action: "buy", ...yes, email: "altra@example.test", code: "AMICI20" })).headers.get("location"), /errore=codice/);
  assert.equal(asked.key, key);
  // Nobody is in before the money. Messages with a wrong signature, test messages and other products do not count.
  assert.match(await marta.page("/school/grazie?ordine=" + again), /Aspetto Stripe/);
  pay(again, "pi_marta");
  assert.equal(await tell("checkout.session.completed", till.sessions.get(again), { ...live, secret: "whsec_wrong" }), 400);
  assert.equal(await tell("checkout.session.completed", till.sessions.get(again)), 400);
  assert.equal(await tell("checkout.session.completed", { ...till.sessions.get(again), metadata: {} }, live), 204);
  assert.equal(one("SELECT count(*) n FROM orders WHERE payment='pi_marta'").n, 0);
  for (let twice = 0; twice < 2; twice++) assert.equal(await tell("checkout.session.completed", till.sessions.get(again), live), 204);
  await settled(() => mails.length >= 2);
  const receipt = letter("marta@example.test", /Il corso è tuo/);
  assert.match(receipt.text, /63,20\s€[^]*fattura[^]*diritto di recesso[^]*Via di Prova 1/);
  assert.match(letter(boss, /Nuova vendita/).text, /marta@example\.test.*AMICI20/);
  assert.equal(mails.length, 0);
  // Somebody else with the same address of the page does not get in; the browser that paid does.
  assert.match(await guest.page("/school/grazie?ordine=" + again), /Controlla la posta/);
  assert.equal(await guest.status(film, { method: "HEAD" }), 404);
  assert.match(await marta.page("/school/grazie?ordine=" + again), /Il corso è tuo/);
  assert.equal((await marta.request(film, { method: "HEAD" })).headers.get("content-length"), "9000000");
  assert.equal(await marta.status("/api/school/media/7/" + encodeURIComponent("preventivo è.pdf")), 200);
  assert.match(await marta.page("/school/"), /Riprendi il corso/);
  assert.equal(await marta.status("/school/acquista"), 302);
  assert.match(await home(), /Ne restano 99/);
  // The link in the letter works too, and the code is over.
  assert.match((await guest.submit({ action: "redeem", token: ticket(receipt) })).headers.get("location"), /area/);
  await guest.submit({ action: "logout" });
  assert.match(await guest.page("/school/acquista?codice=AMICI20"), /codice è finito/);
  assert.match((await guest.submit({ action: "buy", ...yes, email: "marta@example.test" })).headers.get("location"), /errore=gia/);

  // ---- Luca pays and Stripe's message never comes: the page asks by itself. His account is older, so he enters by email.
  const luca = browser();
  await luca.enter("luca@example.test");
  await luca.submit({ action: "logout" });
  const second = await checkout(luca, { email: "luca@example.test" });
  pay(second, "pi_luca");
  assert.match(await luca.page("/school/grazie?ordine=" + second), /Controlla la posta/);
  assert.equal(await luca.status(film, { method: "HEAD" }), 404);
  await tell("checkout.session.completed", till.sessions.get(second), live);
  assert.equal(one("SELECT count(*) n FROM orders WHERE payment='pi_luca'").n, 1);
  await luca.enter("luca@example.test");
  assert.equal(await luca.status(film, { method: "HEAD" }), 200);

  // ---- Writing the address of an admin at the checkout opens the course for that address, not the dashboard.
  const liar = browser();
  const fourth = await checkout(liar, { email: partner });
  await tell("checkout.session.completed", pay(fourth, "pi_liar"), live);
  assert.match(await liar.page("/school/grazie?ordine=" + fourth), /Controlla la posta/);
  assert.equal(await liar.status("/school/admin"), 302);
  assert.equal(await liar.status(film, { method: "HEAD" }), 404);

  // ---- Going back after paying and pressing again leads to the classroom, not to a second payment.
  const ugo = browser();
  const fifth = await checkout(ugo, { email: "ugo@example.test" });
  pay(fifth, "pi_ugo");
  assert.equal((await ugo.submit({ action: "buy", ...yes, email: "ugo@example.test" })).headers.get("location"), site + "/school/grazie?ordine=" + fifth);
  // Two browsers with the same address can still pay twice: Federico is told.
  const [one1, two2] = [browser(), browser()];
  const pair = [await checkout(one1, { email: "eva@example.test" }), await checkout(two2, { email: "eva@example.test" })];
  mails.length = 0;
  for (const [i, id] of pair.entries()) await tell("checkout.session.completed", pay(id, "pi_eva" + i), live);
  await settled(() => mails.length === 4);
  assert.match(letter(boss, /pagato due volte/).text, /eva@example\.test/);

  // ---- Stripe down: nobody is charged and the page says so. Resend down: the receipt waits and leaves later.
  till.up = false;
  const nina = browser();
  assert.match((await nina.submit({ action: "buy", ...yes, email: "nina@example.test" })).headers.get("location"), /acquista\?errore=1/);
  till.up = true;
  post.up = false;
  // The key of the request changes every half minute and with the address: here another one is asked.
  const third = await checkout(nina, { email: "nina2@example.test" });
  await tell("checkout.session.completed", pay(third, "pi_nina"), live);
  await settled(() => one("SELECT count(*) n FROM mails WHERE email='nina2@example.test' AND tries=1").n === 1);
  assert.match(await nina.page("/school/grazie?ordine=" + third), /Il corso è tuo/);
  post.up = true;
  mails.length = 0;
  await admin.press("retry", { letter: String(one("SELECT id FROM mails WHERE email='nina2@example.test'").id) });
  letter("nina2@example.test", /Il corso è tuo/);

  // ---- A code that makes it free does not need Stripe.
  await admin.press("code", { code: "STAMPA", type: "sconto", value: "100" });
  const before = till.calls.length;
  assert.match((await browser().submit({ action: "buy", ...yes, email: "penna@example.test", code: "STAMPA" })).headers.get("location"), /grazie\?posta=1/);
  assert.equal(till.calls.length, before);
  await settled(() => mails.some((m) => m.to[0] === "penna@example.test"));
  assert.match((await browser().enter("penna@example.test")).headers.get("location"), /area/);

  // ---- Studying: a note with the tag reaches Federico, his answer comes back in the lesson and by email.
  mails.length = 0;
  assert.equal((await marta.json("/api/school/progress", { lesson: 2, notes: "@fedeinfe non trovo la cartella <b>", played: 20, at: 30 })).status, 204);
  assert.equal((await nina.json("/api/school/progress", { lesson: 2, notes: "solo per me" })).status, 204);
  const questions = await admin.page("/school/admin/domande");
  assert.match(questions, /non trovo la cartella &lt;b&gt;/);
  assert.doesNotMatch(questions, /solo per me/);
  const q = String(one("SELECT id FROM questions").id);
  assert.match((await admin.press("reply", { question: q, reply: "È in Download." })).ok, /mandata/);
  assert.match(letter("marta@example.test", /Ti ho risposto/).text, /È in Download/);
  assert.match(await marta.page("/school/area"), /risposto|risposta/i);
  assert.match(await marta.page("/school/lezioni/" + lessons[1].slug), /È in Download/);
  // All the lessons asked for the certificate, then the words that go on the sales page.
  for (const l of lessons) if (!l.optional) assert.equal((await marta.json("/api/school/progress", { lesson: l.id, completed: true })).status, 204);
  await marta.submit({ action: "rename", name: "Marta Rossi" });
  await marta.submit({ action: "review", stars: "5", text: "Adesso la settimana <i>si scrive da sola", public: "on" });
  assert.doesNotMatch(await home(), /si scrive da sola/);
  await admin.press("review", { student: one("SELECT id FROM students WHERE email='marta@example.test'").id });
  assert.match(await home(), /settimana &lt;i&gt;si scrive da sola[^]*Marta R\./);
  assert.doesNotMatch(await home(), /Marta Rossi/);

  // ---- The course changes from the dashboard, and the students see it at once.
  const fields = { lesson: "3", title: "Titolo nuovo", module: lessons[2].module, gain: lessons[2].gain, alert: "Il menu si chiama Impostazioni", live: "on", guide: "Guida 3", exercise: "Esercizio", help: "Aiuto", question: "Domanda?", choice0: "sì", choice1: "no", right: "0", why: "perché sì" };
  assert.match((await admin.press("lesson", { ...fields, choice1: "" })).no, /due risposte/);
  assert.match((await admin.press("lesson", fields)).ok, /salvata/);
  // Only what changed is kept.
  assert.deepEqual(Object.keys(JSON.parse(one("SELECT data FROM edits WHERE lesson=3").data)).sort(), ["alert", "title"]);
  const edited = await marta.page("/school/lezioni/" + lessons[2].slug);
  assert.match(edited, /Titolo nuovo/);
  assert.match(edited, /Il menu si chiama Impostazioni/);
  assert.match(await home(), /Titolo nuovo/);
  const fresh = (await admin.press("lessonNew", { title: "Novità di primavera" })).to.pathname.split("/").at(-1);
  assert.equal(fresh, "26");
  assert.equal(await marta.status("/school/lezioni/26-novita-di-primavera"), 302);
  assert.match((await admin.press("lesson", { ...fields, lesson: fresh, title: "Novità di primavera" })).no, /manca: il video/);
  const upload = async (name, body, seconds = "") => {
    const sha256 = createHash("sha256").update(body).digest("hex");
    const half = Math.ceil(body.length / 2);
    for (const [offset, part, status] of [[0, body.slice(0, half), 202], [half, body.slice(half), 201]])
      assert.equal(await admin.status("/api/school/admin/file?" + new URLSearchParams({ lesson: fresh, name, offset, total: body.length, sha256, seconds }), { method: "PUT", body: part, headers: { origin: site } }), status);
  };
  await upload("video.mp4", "film nuovo", "200");
  await upload("modello.txt", "testo");
  assert.match((await admin.press("lesson", { ...fields, lesson: fresh, title: "Novità di primavera" })).ok, /salvata/);
  assert.match(await marta.page("/school/lezioni/26-novita-di-primavera"), /modello\.txt/);
  assert.equal(await (await marta.request("/api/school/media/26/video.mp4")).text(), "film nuovo");
  // A lesson added later does not take the certificate back.
  assert.match(await marta.page("/school/attestato"), /class="certificate|certificate/);
  await admin.press("fileRemove", { lesson: fresh, name: "modello.txt" });
  assert.equal(await marta.status("/api/school/media/26/modello.txt"), 404);
  await admin.press("lessonRestore", { lesson: "3" });
  assert.doesNotMatch(await marta.page("/school/lezioni/" + lessons[2].slug), /Titolo nuovo/);

  // ---- A corrected film replaces the old one, and pages follow without a restart.
  cpSync(build1, join(local, "build-local2"), { recursive: true });
  writeFileSync(join(local, "build-local2", lessons[1].slug, "video.mp4"), "nuovo film");
  writeFileSync(join(local, "current"), "build-local2");
  assert.match((await send("tutte")).stdout, /Inviati 0 MB/);
  assert.equal(await (await guest.request("/api/school/media/2/video.mp4")).text(), "nuovo film");

  // ---- Gifts and letters to a group.
  mails.length = 0;
  assert.match((await admin.press("give", { emails: "uno@example.test, due@example.test\ndue@example.test", kind: "regalo", tell: "on" })).ok, /a 2 persone/);
  await settled(() => mails.length === 2);
  const uno = browser();
  await uno.submit({ action: "redeem", token: ticket(letter("uno@example.test", /Hai il corso/)) });
  assert.equal(await uno.status(film, { method: "HEAD" }), 200);
  await admin.press("take", { payment: one("SELECT payment FROM orders o JOIN students s ON s.id=o.student WHERE s.email='uno@example.test'").payment });
  assert.equal(await uno.status(film, { method: "HEAD" }), 404);
  assert.match((await admin.press("take", { payment: "pi_marta" })).no, /rimborso/);
  mails.length = 0;
  assert.match((await admin.press("letter", { group: "finito", subject: "Ciao", text: "Brava.\n\nA presto," })).ok, /una persona/);
  await settled(() => mails.length === 1);
  assert.deepEqual(mails.pop().to, ["marta@example.test"]);

  assert.match(await marta.page("/school/area"), /Non mandarmeli più/);
  await marta.submit({ action: "letters" });
  assert.match((await admin.press("letter", { group: "finito", subject: "Ciao", text: "Ancora io." })).no, /non c’è nessuno/);

  // ---- Refunds: from the dashboard, and from Stripe's own site.
  assert.match((await admin.press("refund", { payment: "pi_marta", euro: "20" })).ok, /resta aperto/);
  assert.equal(await marta.status(film, { method: "HEAD" }), 200);
  assert.match((await admin.press("refund", { payment: "pi_marta", euro: "50" })).no, /al massimo 43,20/);
  assert.match((await admin.press("refund", { payment: "pi_marta" })).ok, /chiuso/);
  assert.equal(await marta.status(film, { method: "HEAD" }), 404);
  await tell("charge.refunded", { id: "ch_1", refunded: true, amount_refunded: 7900, payment_intent: "pi_luca", metadata: {} }, live);
  assert.equal(await luca.status(film, { method: "HEAD" }), 404);
  await tell("charge.refunded", { id: "ch_2", refunded: true, amount_refunded: 500, payment_intent: "pi_of_something_else", metadata: {} }, live);
  assert.equal(one("SELECT count(*) n FROM orders WHERE payment='pi_of_something_else'").n, 0);
  mails.length = 0;
  await tell("charge.dispute.created", { id: "dp_1", payment_intent: "pi_nina", status: "needs_response", amount: 7900 }, live);
  await settled(() => mails.length === 1);
  letter(boss, /contestato/);

  // ---- The hundredth sale moves the price, on the whole page.
  for (let i = one("SELECT count(*) n FROM orders WHERE kind='stripe' AND paid>0").n; i < 100; i++) db.prepare("INSERT INTO orders(payment,paid,cents) VALUES(?,1,7900)").run("pi_" + i);
  const later = await home();
  for (const now of [/data-total[^>]*>119 €/, /data-bar-total[^>]*>119 €/, /275,25 € invece di 367 €/]) assert.match(later, now);
  for (const old of [/245,25/, /79 €/, /primi 100/]) assert.doesNotMatch(later, old);
  await admin.press("launch", { price: "99", seats: "500", then: "149" });
  assert.match(await home(), /data-total[^>]*>99 €/);

  // ---- What Stripe said while the server was restarting: the round finds the payment, the refund, and makes the copy of the day.
  const late = await checkout(browser(), { email: "tardi@example.test" });
  pay(late, "pi_late");
  const gone = await checkout(browser(), { email: "mai@example.test" });
  till.sessions.get(gone).status = "expired";
  db.prepare("UPDATE checkouts SET created=created-600000 WHERE session IN (?,?)").run(late, gone);
  till.refunds.push({ id: "re_9", object: "refund", status: "succeeded", payment_intent: "pi_ugo", amount: 7900 });
  await guest.request("/api/corsi/conferma");
  for (let i = 0; i < 100 && !one("SELECT 1 FROM orders WHERE payment='pi_late'"); i++) await new Promise((go) => setTimeout(go, 100));
  await settled(() => readdirSync(join(process.env.SCHOOL_DB, "../backups")).some((name) => /^school-\d{4}-\d\d-\d\d\.sqlite$/.test(name)));
  assert.ok(one("SELECT refunded FROM orders WHERE payment='pi_ugo'").refunded > 0);
  assert.equal(one("SELECT count(*) n FROM checkouts WHERE session=?", gone).n, 0);
  assert.equal(readdirSync(join(process.env.SCHOOL_DB, "../backups")).length, 1);

  // ---- Closing keeps whoever is in.
  await admin.press("stripeOff");
  assert.match(await home(), /href="#lista" data-buy/);
  assert.equal(await nina.status(film, { method: "HEAD" }), 200);
  const accounts = await (await admin.request("/api/school/admin/esporta?cosa=vendite")).text();
  assert.match(accounts, /marta@example\.test;Marta Rossi;Stripe;63,2;63,2;0;AMICI20;lista;pi_marta;Marta Rossi;RSSMRT80A01A390X/);
  console.log("Launch rehearsal: lessons, Stripe from the dashboard, trial, purchases, codes, questions, edits, gifts, refunds and prices OK. No real transactions.");
} finally {
  db.close();
  close();
}
