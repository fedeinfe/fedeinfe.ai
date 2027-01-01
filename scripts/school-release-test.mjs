// The built site with the real lessons, before the opening: what is open, what is closed and who may look at the dashboard.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright";
import lessons from "../src/school/program.json" with { type: "json" };
import { boss, stage } from "./school-stage.mjs";

const { browser, close, mails, origin } = await stage({ SCHOOL_CONTENT: resolve(".school-local/content") });
const db = new DatabaseSync(process.env.SCHOOL_DB);
const movie = (id) => `/api/school/media/${id}/video.mp4`;
const head = { method: "HEAD" };
try {
  const guest = browser();
  for (const path of ["/school/", "/corsi/"]) {
    const html = await guest.page(path);
    assert.match(html, /data-total[^>]*>79 €/);
    assert.match(html, /href="#lista" data-buy[^>]*>\s*Avvisami quando apre/);
    assert.match(html, /245,25 € invece di 327 €/);
    assert.match(html, /25 lezioni, 2 ore e 23 minuti/);
    assert.doesNotMatch(html, /Demo locale|school\/acquista|[Nn]e restano|Blocca|id="parole"/);
  }
  // The free lesson is whole, the others are closed.
  for (const file of ["video.mp4", "it.vtt", "poster.jpg"]) assert.equal(await guest.status(`/api/school/media/2/${file}`, head), 200, file);
  assert.equal(await guest.status("/school/lezioni/" + lessons[1].slug), 200);
  for (const path of [movie(1), "/api/school/media/2/lesson.json", "/api/school/media/2/..%2Findex.json", "/.school-local/content/current"]) assert.equal(await guest.status(path, head), 404, path);

  // The build orders the style sheets its own way, so the look is measured here too: the title stays above the screen.
  const chrome = await chromium.launch();
  try {
    for (const width of [1816, 1100, 390]) {
      const page = await chrome.newPage({ viewport: { width, height: 900 } });
      await page.goto(origin + "/school/lezioni/" + lessons[1].slug, { waitUntil: "load" });
      const space = await page.evaluate(() => document.querySelector(".monitor").getBoundingClientRect().top - document.querySelector(".facts").getBoundingClientRect().bottom);
      assert.ok(space > 20 && space < 60, `the title and the screen are ${space}px apart at ${width}`);
    }
  } finally {
    await chrome.close();
  }

  // Sign-in by email: the link works once, the cookie is not readable by the page.
  assert.ok(!(await guest.submit({ action: "demo" })).headers.has("set-cookie"));
  assert.equal((await guest.submit({ action: "request", email: "a@example.test", privacy: "on" }, "https://example.test")).status, 403);
  const student = browser();
  const inside = await student.enter("anna@example.test");
  assert.match(inside.headers.get("set-cookie"), /^__Host-school=.*HttpOnly.*Secure/i);
  assert.match(mails.at(-1).text, /https:\/\/fedeinfe.ai\/school\/entra/);
  const used = mails.at(-1).text.match(/#([\w-]+)/)[1];
  assert.match((await guest.submit({ action: "redeem", token: used })).headers.get("location"), /errore=link/);
  assert.equal(await student.status(movie(1), head), 404);
  assert.match((await student.submit({ action: "buy", terms: "on", waiver: "on" })).headers.get("location"), /#lista/);
  assert.match((await student.submit({ action: "buy", terms: "on" })).headers.get("location"), /errore=consensi/);

  // The dashboard is for one person, whatever way the address is written.
  const rooms = ["", "/studenti", "/vendite", "/corso", "/corso/1", "/statistiche", "/domande", "/email", "/impostazioni"].map((x) => "/school/admin" + x);
  for (const who of [guest, student]) {
    for (const path of [...rooms, "/school/Admin", "//school//admin", "/school/%61dmin", "/school/admin/"]) {
      const answer = await who.request(path);
      const body = await answer.text();
      assert.ok([301, 302, 308, 404].includes(answer.status), path + " " + answer.status);
      assert.doesNotMatch(body, /example\.test|Panoramica/, path);
    }
    for (const path of ["/api/school/admin/esporta?cosa=studenti", "/api/school/admin/esporta?cosa=copia", "/api//school/admin/esporta?cosa=copia"]) assert.equal(await who.status(path), 404, path);
    for (const path of ["/api/school/admin", "/api/school/admin/"])
      assert.ok([301, 308, 404].includes((await who.request(path, { method: "POST", body: new URLSearchParams({ action: "sales", open: "1" }), headers: { origin: "https://fedeinfe.ai" } })).status));
    assert.ok([403, 404].includes((await who.request("/api/school/admin/file?lesson=1&name=video.mp4", { method: "PUT", body: "x", headers: { origin: "https://fedeinfe.ai" } })).status));
  }

  for (const path of ["/school/%E0%A4%A", "/%"]) assert.ok((await guest.status(path)) < 500, path);

  // Federico enters with his address and has the whole course without paying.
  const admin = browser();
  assert.match((await admin.enter(boss, "admin")).headers.get("location"), /\/school\/admin$/);
  for (const path of rooms) {
    const answer = await admin.request(path);
    assert.equal(answer.status, 200, path);
    assert.equal(answer.headers.get("cache-control"), "private, no-store");
  }
  assert.match(await admin.page("/school/admin/studenti?stato=senza"), /anna@example\.test/);
  for (const l of lessons) {
    assert.equal(await admin.status(movie(l.id), head), 200, l.slug);
    assert.equal(await admin.status("/school/lezioni/" + l.slug), 200, l.slug);
  }
  const stream = await admin.request(movie(1), { headers: { range: "bytes=0-63" } });
  assert.deepEqual([stream.status, (await stream.arrayBuffer()).byteLength], [206, 64]);
  // He can look at the site as somebody else and come back.
  for (const [as, home] of [["visitatore", 302], ["iscritto", 200]]) {
    await admin.submit({ action: "look", as });
    assert.equal(await admin.status("/school/area"), home, as);
    assert.equal(await admin.status("/school/lezioni/" + lessons[0].slug), 302, as);
    assert.match(await admin.page("/school/"), /Torna admin|torna admin/i);
  }
  await admin.submit({ action: "look", as: "" });
  assert.equal(await admin.status(movie(1), head), 200);
  const list = await (await admin.request("/api/school/admin/esporta?cosa=studenti")).text();
  assert.match(list, /anna@example\.test;;Senza corso/);
  const copy = await admin.request("/api/school/admin/esporta?cosa=copia");
  assert.equal(Buffer.from(await copy.arrayBuffer()).subarray(0, 15).toString(), "SQLite format 3");
  // A button pressed from another site does nothing.
  assert.equal((await admin.request("/api/school/admin", { method: "POST", body: new URLSearchParams({ action: "seller", seller: "x" }), headers: { origin: "https://example.test" } })).status, 403);
  // After two weeks the dashboard asks again who he is, the lessons stay open.
  db.exec("UPDATE sessions SET expires=expires-15*86400000 WHERE student=(SELECT id FROM students WHERE email='" + boss + "')");
  assert.equal(await admin.status("/school/admin"), 302);
  assert.equal(await admin.status(movie(1), head), 200);

  // Visits: one person a day, no robots, no admin.
  const visits = () => db.prepare("SELECT coalesce(sum(n),0) n FROM counters WHERE name='visita'").get().n;
  const before = visits();
  const curious = browser("Mozilla/5.0 (iPhone) Curioso");
  await curious.page("/school/?da=bot");
  await curious.page("/school/?da=bot");
  await browser("Googlebot/2.1").page("/school/");
  await admin.page("/school/");
  assert.equal(visits(), before + 1);
  assert.equal(db.prepare("SELECT n FROM counters WHERE name='visita' AND key='bot'").get().n, 1);
  console.log("Built site before the opening: free lesson, private content, sign-in, dashboard only for the admin, visits OK.");
} finally {
  db.close();
  close();
}
