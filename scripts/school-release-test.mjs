// Exercise the real compiled handler on loopback. Resend is replaced in memory and Stripe events are test fixtures.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import Stripe from "stripe";

const directory = mkdtempSync(join(tmpdir(), "school-release-"));
Object.assign(process.env, {
  ASTRO_NODE_AUTOSTART: "disabled",
  SCHOOL_DB: join(directory, "school.sqlite"),
  SCHOOL_CONTENT: resolve(".school-local/content"),
  SCHOOL_SALES: "closed",
  RESEND_API_KEY: "local-only",
  STRIPE_SECRET_KEY: "sk_test_fixture",
  STRIPE_WEBHOOK_SECRET: "whsec_fixture",
});
const realFetch = globalThis.fetch;
let sent = "";
let mails = 0;
let inbox = true;
globalThis.fetch = async (url, options) => {
  if (String(url) === "https://api.resend.com/emails") {
    if (!inbox) return new Response(null, { status: 429 });
    mails++;
    sent = JSON.parse(options.body).text;
    return Response.json({ id: "local-only" });
  }
  if (String(url).startsWith("http://127.0.0.1:")) return realFetch(url, options);
  throw Error("No outbound network in the release test");
};
const { handler } = await import("../dist/server/entry.mjs");
const server = createServer(handler);
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;
const served = "https://fedeinfe.ai";
const proxy = { "x-forwarded-host": "fedeinfe.ai", "x-forwarded-proto": "https" };
let cookie = "";
const request = (path, init = {}) =>
  fetch(origin + path, { redirect: "manual", ...init, headers: { ...proxy, cookie, ...init.headers } });
const submit = (body) =>
  request("/api/school/action", { method: "POST", body: new URLSearchParams(body), headers: { origin: served } });
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
async function webhook(type, object, signature = true, status = signature ? 204 : 400) {
  const payload = JSON.stringify({ id: "evt_fixture", object: "event", livemode: false, type, data: { object } });
  const signed = stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET });
  const response = await request("/api/school/stripe", {
    method: "POST",
    body: payload,
    headers: { "content-type": "application/json", "stripe-signature": signature ? signed : "invalid" },
  });
  assert.equal(response.status, status);
}
try {
  for (const path of ["/school/", "/corsi/"]) {
    const page = await request(path);
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.doesNotMatch(html, /Prova l’acquisto|Guarda la prima lezione|Demo locale/);
    assert.deepEqual([...html.matchAll(/data-pick="(\w+)"/g)].map((match) => match[1]), ["base", "programmazione", "montaggio"]);
    assert.match(html, /<a class="button" href="#lista" data-buy[^>]*>\s*<span[^>]*>Blocca questo prezzo/);
    assert.doesNotMatch(html, /school\/acquista|Ne restano/);
    assert.match(html, /data-total[^>]*>245,25\s€/);
    assert.match(html, /Due corsi costano più di tre/);
  }
  assert.equal((await request("/school/studio")).status, 404);
  assert.equal((await request("/api/school/media/2/video.mp4", { method: "HEAD" })).status, 200);
  assert.equal((await request("/api/school/media/2/it.vtt")).status, 200);
  const video = "/api/school/media/1/video.mp4";
  assert.equal((await request(video)).status, 404);
  assert.equal((await request("/.school-local/content/current")).status, 404);
  const trial = await submit({ action: "demo" });
  assert.ok(!trial.headers.has("set-cookie"));
  const email = "example@example.test";
  const issue = await submit({ action: "request", email, privacy: "on" });
  assert.equal(issue.status, 303);
  assert.match(sent, /https:\/\/fedeinfe.ai\/school\/entra/);
  const token = sent.split("#")[1].split("\n")[0];
  const session = await submit({ action: "redeem", token });
  const value = session.headers.get("set-cookie");
  assert.match(value, /HttpOnly/i);
  assert.match(value, /Secure/i);
  cookie = value.split(";")[0];
  assert.ok(!(await submit({ action: "redeem", token })).headers.has("set-cookie"));
  assert.equal((await request(video)).status, 404);
  const db = new DatabaseSync(process.env.SCHOOL_DB, { readOnly: true });
  const { id } = db.prepare("SELECT id FROM students").get();
  db.close();
  const paid = {
    client_reference_id: id,
    metadata: { school: "claude-per-intero", consent: "2027-01-10T09:00:00.000Z" },
    amount_total: 7900,
    currency: "eur",
    mode: "payment",
    payment_status: "paid",
    payment_intent: "pi_fixture",
  };
  await webhook("checkout.session.completed", paid, false);
  assert.equal((await request(video)).status, 404);
  // The email that confirms the purchase fails once: the course opens anyway and Stripe is asked to come back.
  mails = 0;
  inbox = false;
  await webhook("checkout.session.completed", paid, true, 502);
  assert.equal((await request(video, { method: "HEAD" })).status, 200);
  inbox = true;
  await webhook("checkout.session.completed", paid);
  await webhook("checkout.session.completed", paid);
  assert.equal(mails, 1);
  assert.match(sent, /79\s€[^]*Il giorno 10 gennaio 2027[^]*perdere così il diritto di recesso[^]*garanzia legale di conformità/);
  const stream = await request(video, { headers: { range: "bytes=0-63" } });
  assert.equal(stream.status, 206);
  assert.equal((await stream.arrayBuffer()).byteLength, 64);
  assert.equal((await request("/school/area")).status, 200);
  await webhook("charge.refunded", { refunded: true, payment_intent: paid.payment_intent });
  assert.equal((await request(video)).status, 404);
  assert.match((await submit({ action: "buy", terms: "on" })).headers.get("location"), /acquista$/);
  assert.match((await submit({ action: "buy", terms: "on", waiver: "on" })).headers.get("location"), /#lista/);
  // The hundredth order moves the price, on the whole page. A checkout opened before it is still honoured.
  const more = new DatabaseSync(process.env.SCHOOL_DB);
  for (let i = 1; i < 100; i++) more.prepare("INSERT INTO orders(payment,student,paid) VALUES(?,?,1)").run("pi_" + i, null);
  more.close();
  const later = (await (await request("/school/")).text()).replaceAll("\u00a0", " ");
  for (const now of [/data-total[^>]*>275,25 €/, /data-bar-total[^>]*>275,25 €/, /data-price="119"/]) assert.ok(now.test(later), String(now));
  for (const old of [/245,25/, /Due corsi costano più di tre/, /79 €/]) assert.ok(!old.test(later), String(old));
  await webhook("checkout.session.completed", { ...paid, amount_total: 11900, payment_intent: "pi_later" });
  assert.equal((await request(video)).status, 200);
  console.log(
    "Built site: no demo, private content, passwordless email, session, Stripe signature, purchase, refund and launch price OK. No real transactions.",
  );
} finally {
  server.closeAllConnections();
  server.close();
}
