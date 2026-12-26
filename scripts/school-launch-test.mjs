// The rehearsal of the opening, on the built site: lessons sent to the server, sales open, a purchase from the page to the classroom.
// Lessons are tiny fakes, Resend and Stripe answer from here. Nothing leaves this computer.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import Stripe from "stripe";
import lessons from "../src/school/program.json" with { type: "json" };

const directory = mkdtempSync(join(tmpdir(), "school-launch-"));
const local = join(directory, "mac");
const remote = join(directory, "server");
const stage = join(local, "build-local1");
mkdirSync(remote);
for (const l of lessons) {
  mkdirSync(join(stage, l.slug), { recursive: true });
  const put = (name, text) => writeFileSync(join(stage, l.slug, name), text);
  put("lesson.json", JSON.stringify({ guide: "Guida " + l.id, exercise: "Esercizio", help: "Aiuto", downloads: l.id === 7 ? [{ name: "preventivo è.pdf", size: 4 }] : [] }));
  if (l.id === 7) put("preventivo è.pdf", "%PDF");
  // Lesson 1 needs more than one piece.
  put("video.mp4", l.id === 1 ? Buffer.alloc(9_000_000, 7) : "film " + l.id);
  put("it.vtt", "WEBVTT");
  put("poster.jpg", "foto");
}
writeFileSync(join(stage, "index.json"), JSON.stringify(lessons));
writeFileSync(join(local, "current"), "build-local1");

const secrets = { RESEND_API_KEY: "local-only", STRIPE_SECRET_KEY: "sk_test_fixture", STRIPE_WEBHOOK_SECRET: "whsec_fixture" };
Object.assign(process.env, secrets, {
  ASTRO_NODE_AUTOSTART: "disabled",
  SCHOOL_DB: join(directory, "school.sqlite"),
  SCHOOL_CONTENT: remote,
  SCHOOL_SALES: "open",
});
delete process.env.SCHOOL_SELLER;

const mails = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (String(url) === "https://api.resend.com/emails") return mails.push(JSON.parse(options.body)), Response.json({ id: "local-only" });
  if (String(url).startsWith("http://127.0.0.1:")) return realFetch(url, options);
  throw Error("No outbound network in the launch test");
};
const checkouts = [];
let stripeUp = true;
const till = http.createServer(async (request, response) => {
  let body = "";
  for await (const chunk of request) body += chunk;
  checkouts.push({ path: request.url, key: request.headers["idempotency-key"], ...Object.fromEntries(new URLSearchParams(body)) });
  response.writeHead(stripeUp ? 200 : 402, { "content-type": "application/json" });
  response.end(JSON.stringify(stripeUp ? { id: "cs_1", object: "checkout.session", url: "https://checkout.stripe.com/c/pay/cs_1" } : { error: { type: "card_error", message: "no" } }));
});
await new Promise((done) => till.listen(0, "127.0.0.1", done));
https.request = (options, ...rest) => {
  assert.equal(options.host, "api.stripe.com");
  return http.request({ ...options, agent: undefined, protocol: "http:", host: "127.0.0.1", port: till.address().port }, ...rest);
};
syncBuiltinESMExports();

const { handler } = await import("../dist/server/entry.mjs");
const server = http.createServer(handler);
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const origin = "http://127.0.0.1:" + server.address().port;
const site = "https://fedeinfe.ai";
let cookie = "";
const request = (path, init = {}) =>
  fetch(origin + path, { redirect: "manual", ...init, headers: { "x-forwarded-host": "fedeinfe.ai", "x-forwarded-proto": "https", cookie, ...init.headers } });
const submit = (body) => request("/api/school/action", { method: "POST", body: new URLSearchParams(body), headers: { origin: site } });
const home = async () => (await (await request("/school/")).text()).replaceAll("\u00a0", " ");
const send = (...what) =>
  promisify(execFile)(process.execPath, ["scripts/school-publish.mjs", ...what], { env: { ...process.env, ...secrets, SCHOOL_SITE: origin, SCHOOL_CONTENT: local } });

try {
  // Only the editing Mac can send lessons.
  assert.equal((await request("/api/school/upload")).status, 404);
  assert.equal((await request("/api/school/upload", { headers: { authorization: "Bearer local-only" } })).status, 404);
  assert.match((await send("stato")).stdout, /nessuna lezione/);
  assert.doesNotMatch(await home(), /<video/);

  // One approved lesson: the page starts to offer it, the rest stays closed.
  await send("2");
  const early = await home();
  assert.match(early, /Guarda una lezione gratis/);
  assert.match(early, /Guarda gratis la lezione 2/);
  assert.match(early, /href="#lista" data-buy/);
  assert.equal((await request("/school/lezioni/02-chiedere-bene")).status, 200);
  assert.equal(await (await request("/api/school/media/2/video.mp4")).text(), "film 2");
  assert.equal((await request("/api/school/media/7/video.mp4")).status, 404);

  // The whole course, in pieces. Sending it again sends nothing. A missing address still keeps sales closed.
  assert.match((await send("tutte")).stdout, /Online: lezioni 1, 2, .*Inviati 9 MB/);
  assert.match((await send("tutte")).stdout, /Già online/);
  const build = readFileSync(join(remote, "current"), "utf8");
  assert.deepEqual(readFileSync(join(remote, build, lessons[0].slug, "video.mp4")), readFileSync(join(stage, lessons[0].slug, "video.mp4")));
  assert.match(await home(), /href="#lista" data-buy/);
  process.env.SCHOOL_SELLER = "Via di Prova 1, 52100 Arezzo";

  // Open.
  const open = await home();
  assert.match(open, /href="\/school\/acquista" data-main[^>]*>\s*Compra il corso\s*· 79 €/);
  assert.match(open, /href="\/school\/acquista" data-buy/);
  assert.doesNotMatch(open, /Avvisami quando apre|Quando apre la School|Costerà|Demo locale|[Nn]e restano/);
  assert.equal((await request("/school/acquista")).headers.get("location"), "/school/accedi?next=checkout");

  // Email, link, checkout.
  const email = "marta@example.test";
  assert.match((await submit({ action: "request", email, privacy: "on", next: "checkout" })).headers.get("location"), /inviato/);
  const session = await submit({ action: "redeem", next: "checkout", token: mails.pop().text.split("#")[1].split("\n")[0] });
  assert.equal(session.headers.get("location"), "/school/acquista");
  cookie = session.headers.get("set-cookie").split(";")[0];
  const bill = await (await request("/school/acquista")).text();
  assert.match(bill, /Paga con Stripe/);
  assert.match(bill, /Via di Prova 1, 52100 Arezzo/);
  assert.match(bill, /Non sono previsti rimborsi/);
  assert.match((await submit({ action: "buy", terms: "on" })).headers.get("location"), /acquista$/);
  assert.equal(checkouts.length, 0);
  assert.equal((await submit({ action: "buy", terms: "on", waiver: "on" })).headers.get("location"), "https://checkout.stripe.com/c/pay/cs_1");
  const [order] = checkouts;
  assert.equal(order.path, "/v1/checkout/sessions");
  assert.equal(order["line_items[0][price_data][unit_amount]"], "7900");
  assert.equal(order["line_items[0][price_data][currency]"], "eur");
  assert.equal(order["metadata[school]"], "claude-per-intero");
  assert.equal(order.customer_email, email);
  assert.equal(order.success_url, site + "/school/area?pagamento=1");
  assert.ok(Math.abs(Date.parse(order["metadata[consent]"]) - Date.now()) < 60_000);
  assert.match(order.key, /^school-/);

  // The page after the payment waits for Stripe: only its signed message opens the course.
  assert.equal((await request("/api/school/media/1/video.mp4", { method: "HEAD" })).status, 404);
  const stripe = new Stripe(secrets.STRIPE_SECRET_KEY);
  const object = {
    mode: "payment",
    payment_status: "paid",
    payment_intent: "pi_launch",
    amount_total: 7900,
    currency: "eur",
    client_reference_id: order.client_reference_id,
    metadata: { school: order["metadata[school]"], consent: order["metadata[consent]"] },
  };
  const payload = JSON.stringify({ id: "evt_1", object: "event", livemode: false, type: "checkout.session.completed", data: { object } });
  const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: secrets.STRIPE_WEBHOOK_SECRET });
  assert.equal((await request("/api/school/stripe", { method: "POST", body: payload, headers: { "content-type": "application/json", "stripe-signature": signature } })).status, 204);
  assert.equal((await request("/api/school/media/1/video.mp4", { method: "HEAD" })).headers.get("content-length"), "9000000");
  assert.equal((await request("/api/school/media/7/" + encodeURIComponent("preventivo è.pdf"))).status, 200);
  assert.equal(mails.length, 1);
  assert.deepEqual(mails[0].to, [email]);
  assert.match(mails[0].text, /79\s€[^]*diritto di recesso[^]*Via di Prova 1/);
  assert.match(await home(), /Riprendi il corso/);
  cookie = "";
  assert.match(await home(), /Ne restano 99/);

  // Stripe down: nobody is charged and the page says so.
  await submit({ action: "request", email: "luca@example.test", privacy: "on", next: "checkout" });
  cookie = (await submit({ action: "redeem", token: mails.pop().text.split("#")[1].split("\n")[0] })).headers.get("set-cookie").split(";")[0];
  stripeUp = false;
  assert.equal((await submit({ action: "buy", terms: "on", waiver: "on" })).headers.get("location"), "/school/acquista?errore=1");

  // A corrected film replaces the old one, and pages follow without a restart.
  cpSync(stage, join(local, "build-local2"), { recursive: true });
  writeFileSync(join(local, "build-local2", lessons[1].slug, "video.mp4"), "nuovo film");
  writeFileSync(join(local, "current"), "build-local2");
  assert.match((await send("tutte")).stdout, /Inviati 0 MB/);
  assert.notEqual(readFileSync(join(remote, "current"), "utf8"), build);
  cookie = "";
  assert.equal(await (await request("/api/school/media/2/video.mp4")).text(), "nuovo film");
  console.log("Launch rehearsal: lessons sent, free lesson, sales open, checkout, payment, access and emails OK. No real transactions.");
} finally {
  for (const one of [server, till]) one.closeAllConnections(), one.close();
}
