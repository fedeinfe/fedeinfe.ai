// Run against the loopback dev server and imported course content only.
import { chromium } from "playwright";
import { strict as assert } from "node:assert";
import units from "../src/school/program.json" with { type: "json" };
const host = "http://127.0.0.1:4386";
const base = host + "/school/";
const first = base + "lezioni/" + units[0].slug;
const browser = await chromium.launch();
const errors = [];
async function tab(width) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(6000);
  page.on("pageerror", (err) => errors.push(err.message));
  return page;
}
const post = (page, path, data) => page.request.post(host + "/api/school/" + path, { data, headers: { Origin: host } });
const email = "test+" + Date.now() + "@example.test";
async function login(page, checkout = false) {
  await page.goto(base + "accedi" + (checkout ? "?next=checkout" : ""));
  await page.fill("input[name=email]", email);
  await page.check("[name=privacy]");
  await page.locator("form.fields .button").click();
  await page.locator("#open").click();
  await page.waitForURL(base + (checkout ? "acquista" : "area"));
}
try {
  const a = await tab(1400);
  const b = await tab(390);
  await a.goto(base, { waitUntil: "networkidle" });
  const titles = ["Claude per intero", "Programmare con Claude", "Montaggio video con l’AI"];
  assert.deepEqual(await a.locator(".cover h3").allTextContents(), titles);
  for (const [i, name] of ["programmazione", "montaggio"].entries()) {
    await a.locator('[data-course="' + name + '"]').click();
    await a.locator("dialog[open] [data-interest]").click();
    assert.equal(await a.locator("textarea").inputValue(), "Mi interessa il corso «" + titles[i + 1] + "».");
  }
  assert.equal((await a.locator("#bundle .bundle-price strong").innerText()).replace(/\s+/g, " "), "245,25 €");
  await a.locator("#bundle [data-interest]").click();
  assert.equal(await a.locator("textarea").inputValue(), "Mi interessa il pacchetto con tutti e tre i corsi.");
  await a.fill("[name=email]", email);
  await a.click("[data-list-form] button");
  await a.waitForSelector("[data-list-done]:visible");
  await a.locator("#people").fill("47");
  assert.match(await a.locator("#left").innerText(), /Mancano 31/);
  console.log("Three courses, bundle, calculator and local signup OK");
  await b.goto(base, { waitUntil: "networkidle" });
  assert.deepEqual(await b.locator(".cover h3").allTextContents(), titles);
  await b.fill("textarea", "Mi interessa il montaggio.");
  await b.locator("#bundle [data-interest]").click();
  assert.equal(await b.locator("textarea").inputValue(), "Mi interessa il montaggio.");
  await b.locator(".hero .button").click();
  await b.waitForURL(base + "lezioni/02-chiedere-bene");
  await b.waitForFunction(() => document.querySelector("video")?.readyState >= 1);
  await b.locator("video").evaluate((v) => {
    v.currentTime = 47;
  });
  await b.waitForFunction(() => JSON.parse(localStorage.getItem("school:base:2") || "{}").seconds === 47);
  await b.reload();
  await b.waitForFunction(() => document.querySelector("video")?.currentTime === 47);
  console.log("Public video and local resume OK");
  await b.goto(base + "lezioni/07-documenti-e-foto");
  await b.locator(".tabs [href='#file']").click();
  const pdf = await b.request.get(host + (await b.locator(".download").first().getAttribute("href")));
  assert.equal((await pdf.body()).subarray(0, 4).toString(), "%PDF");
  await b.locator(".tabs [href='#esercizio']").click();
  await b.locator("[data-choice=no]").first().click();
  assert.match(await b.locator("#feedback").innerText(), /Riprova/);
  await b.locator("[data-choice=yes]").click();
  assert.match(await b.locator("#feedback").innerText(), /Esatto/);
  await b.fill("#answer", "Sola prova sul telefono");
  await b.check("#exercise");
  await b.reload();
  await b.waitForFunction(() => document.querySelector("#exercise").checked);
  assert.equal(await b.inputValue("#answer"), "Sola prova sul telefono");
  const movie = host + "/api/school/media/1/video.mp4";
  assert.equal((await b.request.head(movie)).status(), 404);
  assert.equal((await post(b, "progress", { lesson: 1, seconds: 100 })).status(), 401);
  console.log("Free PDF, quiz, guest saves and access gates OK");
  await login(a, true);
  assert.equal((await a.request.head(movie)).status(), 404);
  await a.check("[name=terms]");
  await a.locator("button[value=buy]").click();
  await a.waitForURL(base + "area");
  const frag = await a.request.get(movie, { headers: { Range: "bytes=0-127" } });
  assert.equal(frag.status(), 206);
  assert.equal((await frag.body()).length, 128);
  assert.equal((await a.request.get(movie.replace("video.mp4", "lesson.json"))).status(), 404);
  await a.locator(".panel .button").click();
  await a.waitForURL(first);
  await a.waitForFunction(() => document.querySelector("video")?.readyState >= 1);
  await a.locator("#speed").selectOption("1.5");
  await a.evaluate(async () => {
    const v = document.querySelector("video");
    v.textTracks[0].mode = "showing";
    v.muted = true;
    await v.play();
    v.currentTime = 83;
  });
  await a.waitForFunction(() => {
    const v = document.querySelector("video");
    return v.currentTime > 83.2 && v.textTracks[0].cues?.length > 5;
  });
  await a.evaluate(() => document.querySelector("video").pause());
  assert.equal(await a.locator("video").evaluate((v) => v.playbackRate), 1.5);
  await a.locator(".tabs [href='#appunti']").click();
  await a.fill("#notes", "Promemoria privato");
  await a.locator(".tabs [href='#esercizio']").click();
  await a.fill("#answer", "Primo lavoro");
  await a.check("#exercise");
  await a.waitForFunction(() => document.querySelector("[data-state]").textContent === "Salvato nell’aula");
  await a.goto(base + "area");
  console.log("Authenticated playback, seeking, speed and subtitles OK");
  await login(b);
  assert.match(await b.locator(".panel .button").innerText(), /Riprendi da 1:/);
  await b.locator(".panel .button").click();
  await b.waitForFunction(() => document.querySelector("video")?.currentTime >= 83);
  assert.equal(await b.inputValue("#notes"), "Promemoria privato");
  assert.equal(await b.inputValue("#answer"), "Primo lavoro");
  assert.ok(await b.isChecked("#exercise"));
  await b.locator("#mark").click();
  await b.waitForFunction(() => document.querySelector("[data-state]").textContent === "Salvato nell’aula");
  await b.goto(base + "area");
  assert.match(await b.locator(".panel h3").last().innerText(), /^02/);
  console.log("Cross-device resume, exercise, notes and completion OK");
  for (const l of units) {
    await b.goto(base + "lezioni/" + l.slug);
    await b.waitForSelector(".tabs");
    assert.equal(await b.evaluate(() => document.body.scrollWidth), 390, l.slug);
    assert.equal(await b.locator(".quiz").count(), 1, l.slug);
    for (const href of await b.locator(".download").evaluateAll((links) => links.map((a) => a.href))) {
      const response = await b.request.head(href);
      assert.equal(response.status(), 200, href);
      assert.ok(Number(response.headers()["content-length"]) > 0, href);
    }
    assert.equal((await post(b, "progress", { lesson: l.id, completed: true })).status(), 204);
  }
  await b.goto(base + "attestato");
  await b.waitForSelector(".certificate");
  await b.goto(base + "area");
  await b.locator("#account summary").click();
  await b.fill("[name=confirm]", email);
  await b.locator("[value=erase]").click();
  await b.waitForURL(base);
  assert.equal((await a.request.head(movie)).status(), 404);
  assert.deepEqual(errors, []);
  console.log("23 lessons and all attachments, certificate, account erasure and session revocation OK");
} finally {
  await browser.close();
}
