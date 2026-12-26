// The built site as it runs before the opening: no database, no lessons, no Stripe. Every page must hold up and promise nothing that is missing.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

for (const name of ["SCHOOL_DB", "SCHOOL_SALES", "SCHOOL_SELLER", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"]) delete process.env[name];
Object.assign(process.env, {
  ASTRO_NODE_AUTOSTART: "disabled",
  SCHOOL_CONTENT: mkdtempSync(join(tmpdir(), "school-closed-")),
  RESEND_API_KEY: "local-only",
});
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (String(url).startsWith("http://127.0.0.1:")) return realFetch(url, options);
  throw Error("No outbound network in the closed test");
};
const { handler } = await import("../dist/server/entry.mjs");
const server = createServer(handler);
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;
const get = (path) => fetch(origin + path, { redirect: "manual", headers: { "x-forwarded-host": "fedeinfe.ai", "x-forwarded-proto": "https" } });
try {
  for (const path of ["/school/", "/corsi/?da=prova"]) {
    const page = await get(path);
    assert.equal(page.status, 200, path);
    const html = (await page.text()).replaceAll("\u00a0", " ");
    for (const there of [/data-total[^>]*>79 €/, /Costerà 79 €/, /Non faccio rimborsi/, /Quando apre il corso, qui guardi la lezione 2/, /Avvisami quando apre/, /data-list-form/])
      assert.ok(there.test(html), path + " " + there);
    for (const missing of [/<video/, /lezioni\/0/, /school\/accedi/, /school\/acquista/, /Guarda gratis la lezione 2/, /lezione gratis<\/a>/, /30 giorni/, /ne restano/i, /Demo locale/, /Blocca/, /Compra il corso/])
      assert.ok(!missing.test(html), path + " " + missing);
  }
  assert.equal((await get("/school/privacy")).status, 200);
  assert.equal((await get("/school/accedi")).status, 200);
  for (const path of ["/school/lezioni/02-chiedere-bene", "/school/acquista"]) {
    const answer = await get(path);
    assert.equal(answer.status, 302, path);
    assert.match(answer.headers.get("location"), /#lista$/, path);
  }
  for (const path of ["/school/area", "/school/attestato", "/school/lezioni/01-giro-completo"]) assert.equal((await get(path)).status, 302, path);
  for (const path of ["/school/studio", "/api/school/media/2/video.mp4"]) assert.equal((await get(path)).status, 404, path);
  console.log("Built site before the opening: list open, no lessons, accounts or sales, no broken pages OK.");
} finally {
  server.closeAllConnections();
  server.close();
}
