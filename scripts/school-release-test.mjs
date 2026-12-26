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
globalThis.fetch = async (url, options) => {
  if (String(url) === "https://api.resend.com/emails") {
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
async function webhook(type, object, signature = true) {
  const payload = JSON.stringify({ id: "evt_fixture", object: "event", livemode: false, type, data: { object } });
  const signed = stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET });
  const response = await request("/api/school/stripe", {
    method: "POST",
    body: payload,
    headers: { "content-type": "application/json", "stripe-signature": signature ? signed : "invalid" },
  });
  assert.equal(response.status, signature ? 204 : 400);
}
try {
  for (const path of ["/school/", "/corsi/"]) {
    const page = await request(path);
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.doesNotMatch(html, /Prova l’acquisto|Guarda la prima lezione|Demo locale/);
    assert.equal(html.match(/data-course="/g)?.length, 3);
    assert.match(html, /href="#lista" data-interest="Mi interessa il pacchetto con tutti e tre i corsi\."/);
    assert.match(html, /href="#lista" data-interest="Mi interessa il corso «Claude per intero»\."/);
    assert.match(html, /245,25\s€/);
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
    metadata: { school: "claude-per-intero" },
    amount_total: 7900,
    currency: "eur",
    mode: "payment",
    payment_status: "paid",
    payment_intent: "pi_fixture",
  };
  await webhook("checkout.session.completed", paid, false);
  assert.equal((await request(video)).status, 404);
  await webhook("checkout.session.completed", paid);
  await webhook("checkout.session.completed", paid);
  const stream = await request(video, { headers: { range: "bytes=0-63" } });
  assert.equal(stream.status, 206);
  assert.equal((await stream.arrayBuffer()).byteLength, 64);
  assert.equal((await request("/school/area")).status, 200);
  await webhook("charge.refunded", { refunded: true, payment_intent: paid.payment_intent });
  assert.equal((await request(video)).status, 404);
  assert.match((await submit({ action: "buy", terms: "on" })).headers.get("location"), /#lista/);
  console.log(
    "Built site: no demo, private content, passwordless email, session, Stripe signature, purchase and refund OK. No real transactions.",
  );
} finally {
  server.closeAllConnections();
  server.close();
}
