// Run against the loopback dev server and imported course content only.
// Three parts that share nothing run at the same time: the sales page, a guest's lessons and a student's account.
import { chromium } from "playwright";
import { strict as assert } from "node:assert";
import units from "../src/school/program.json" with { type: "json" };
const host = "http://127.0.0.1:4386";
const base = host + "/school/";
const first = base + "lezioni/" + units[0].slug;
const movie = host + "/api/school/media/1/video.mp4";
const browser = await chromium.launch();
const errors = [];
async function tab(width, context) {
  context ??= await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (err) => errors.push(err.message));
  return page;
}
const post = (page, path, data) => page.request.post(host + "/api/school/" + path, { data, headers: { Origin: host } });
const text = async (locator) => (await locator.innerText()).replace(/\s+/g, " ").trim();

async function sales(width) {
  const page = await tab(width);
  const total = page.locator("[data-total]");
  const nudge = page.locator("[data-nudge]");
  const pick = (slug) => page.locator(`[data-pick="${slug}"]`).click();
  await page.goto(base, { waitUntil: "load" });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);

  // The signature: a tap is not one, a drawn one is approved and reaches the certificate.
  const sheet = page.locator("[data-sign]");
  const mine = () => page.locator("[data-mine]").getAttribute("d");
  await sheet.locator("svg").scrollIntoViewIfNeeded();
  const box = await sheet.locator("svg").boundingBox();
  await page.mouse.click(box.x + 40, box.y + 30);
  await page.waitForTimeout(1100);
  assert.ok(await sheet.locator("[data-stamp]").isHidden());
  await page.mouse.move(box.x + 40, box.y + 40);
  await page.mouse.down();
  for (let i = 1; i < 30; i++) await page.mouse.move(box.x + 40 + i * 5, box.y + 40 + Math.sin(i / 2) * 15);
  await page.mouse.up();
  await sheet.locator("[data-stamp]").waitFor();
  const drawn = await mine();
  assert.ok(drawn.length > 50);
  await page.reload();
  assert.equal(await mine(), drawn);
  assert.ok(await sheet.locator("[data-stamp]").isVisible());
  assert.match(await text(page.locator("[data-ask]")), /La firma c’è già/);
  await sheet.locator("[data-auto]").click();
  assert.equal(await mine(), "");
  assert.ok(await sheet.locator("[data-stamp]").isHidden());
  await sheet.locator("[data-auto]").click();
  await sheet.locator("[data-stamp]").waitFor();

  // The plan fills with the lessons of the chosen sentences and prepares the receipt.
  const plan = page.locator("#piano");
  const note = (words) => plan.locator(".note", { hasText: words }).click();
  await note("Riscrivo la stessa mail");
  await note("Non mi fido dei numeri");
  assert.deepEqual(await plan.locator("[data-lines] b").allTextContents(), ["2", "8", "11", "16"]);
  assert.match(await text(plan.locator("[data-count]")), /^4 lezioni, \d+ minuti in tutto$/);
  assert.match(await plan.locator("[data-free]").getAttribute("href"), /02-chiedere-bene$/);
  await note("Vorrei un’app");
  assert.equal(await text(total), "245,25 €");
  await plan.locator("[data-price]").click();
  assert.equal(await text(total), "208 €");
  assert.match(await text(nudge), /^Con altri 37,25 € prendi anche Montaggio video con l’AI, invece di 119 €/);

  // Before and after: only the chosen answer can be read and reached.
  assert.ok(await page.locator('[data-card="after"]').evaluate((card) => card.inert));
  await page.locator('[data-side="after"]').click();
  assert.deepEqual(await page.locator("[data-card]").evaluateAll((cards) => cards.map((card) => card.inert)), [true, false]);

  // The receipt, for every kind of choice. The form writes down the same courses and price.
  const lock = async () => (await page.locator("[data-lock]").inputValue()).replace(/\s+/g, " ");
  assert.deepEqual(await page.locator(".pick .what > strong").allTextContents(), ["Claude per intero", "Programmare con Claude", "Montaggio video con l’AI"]);
  await pick("base");
  await pick("montaggio");
  assert.equal(await text(total), "248 €");
  assert.match(await text(nudge), /^Aggiungi Claude per intero e spendi 2,75 € in meno/);
  assert.equal(await lock(), "Prezzo bloccato: Programmare con Claude e Montaggio video con l’AI, 248 €");
  assert.equal(await page.locator("[data-buy]").getAttribute("href"), "#lista");
  await pick("programmazione");
  await pick("montaggio");
  assert.ok(await page.locator("[data-buy]").isHidden());
  assert.equal(await lock(), "");
  await pick("base");
  assert.equal(await text(total), "79 €");
  assert.match(await text(page.locator("[data-once]")), /Prezzo dei primi 100 iscritti, poi 119 €/i);
  assert.equal(await page.locator("[data-buy]").getAttribute("href"), "/school/acquista");
  await nudge.click();
  assert.equal(await text(total), "245,25 €");
  assert.match(await text(page.locator("[data-off]")), /327 €.*−81,75 €/);
  assert.ok(await nudge.isHidden());
  assert.equal(await text(page.locator("[data-lock-total]")), "245,25 €");
  assert.equal(await lock(), "Prezzo bloccato: Tutti e tre i corsi, 245,25 €");

  // The hours: five a week at 20 € are 230 a year, 29 working days.
  assert.equal(await text(page.locator("[data-days]")), "29 giornate");
  await page.locator("#ore").fill("10");
  assert.equal(await text(page.locator("[data-days]")), "58 giornate");
  assert.equal(await page.locator(".cells .lit").count(), 58);
  assert.match(await text(page.locator("[data-back]")), /Con 79 € .* ne toglie 4, su 460/);
  await page.locator("#tariffa").fill("80");
  assert.match(await text(page.locator("[data-back]")), /alla prima ora/);

  // The bar follows the choice and leaves where the price or the form is already on screen.
  const bar = page.locator("[data-bar]");
  assert.equal(await text(bar.locator("[data-bar-total]")), "245,25 €");
  for (const [place, away] of Object.entries({ ".hero": true, "#prova": false, "[data-receipt]": true, "#decidi": false, "#lista": true })) {
    await page.locator(place).evaluate((el) => el.scrollIntoView({ block: "start" }));
    await page.waitForFunction((gone) => document.querySelector("[data-bar]").inert === gone, away);
  }

  // The list: an answer survives a change of courses, a wrong address is refused, nothing leaves this computer.
  await page.fill("textarea", "Vorrei fare i turni.");
  await pick("montaggio");
  assert.equal(await page.inputValue("textarea"), "Vorrei fare i turni.");
  await page.fill("[data-list-form] [name=name]", "Marta Bianchi");
  assert.equal(await text(page.locator("[data-who]")), "Marta Bianchi");
  await page.fill("[data-list-form] [name=email]", "marta@");
  await page.click("[data-list-form] button");
  assert.match(await text(page.locator("#lista-errore")), /manca qualcosa/);
  await page.fill("[data-list-form] [name=email]", "marta@example.test");
  await page.click("[data-list-form] button");
  await page.waitForSelector("[data-list-done]:visible");

  // Nobody meets a cut word or a sideways scroll, whatever the screen.
  if (width === 1400)
    for (const wide of [320, 360, 414, 560, 700, 820, 1030, 1280, 1920]) {
      await page.setViewportSize({ width: wide, height: 850 });
      assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= wide, wide + " px");
    }
  await page.setViewportSize({ width, height: 900 });
  await page.locator(".hero .button").click();
  await page.waitForURL(base + "lezioni/02-chiedere-bene");
  console.log(`Sales page at ${width} px: signature, plan, receipt, hours, bar and local signup OK`);
}

async function guest() {
  const page = await tab(390);
  await page.goto(base + "lezioni/02-chiedere-bene");
  await page.waitForFunction(() => document.querySelector("video")?.readyState >= 1);
  await page.locator("video").evaluate((v) => {
    v.currentTime = 47;
  });
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("school:base:2") || "{}").seconds === 47);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("video")?.currentTime === 47);
  console.log("Public video and local resume OK");
  await page.goto(base + "lezioni/07-documenti-e-foto");
  await page.locator(".tabs [href='#file']").click();
  const pdf = await page.request.get(host + (await page.locator(".download").first().getAttribute("href")));
  assert.equal((await pdf.body()).subarray(0, 4).toString(), "%PDF");
  await page.locator(".tabs [href='#esercizio']").click();
  await page.locator("[data-choice=no]").first().click();
  assert.match(await page.locator("#feedback").innerText(), /Riprova/);
  await page.locator("[data-choice=yes]").click();
  assert.match(await page.locator("#feedback").innerText(), /Esatto/);
  await page.fill("#answer", "Sola prova sul telefono");
  await page.check("#exercise");
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#exercise").checked);
  assert.equal(await page.inputValue("#answer"), "Sola prova sul telefono");
  assert.equal((await page.request.head(movie)).status(), 404);
  assert.equal((await post(page, "progress", { lesson: 1, seconds: 100 })).status(), 401);
  console.log("Free PDF, quiz, guest saves and access gates OK");
}

async function account() {
  const email = "test+" + Date.now() + "@example.test";
  async function login(page, checkout = false) {
    await page.goto(base + "accedi" + (checkout ? "?next=checkout" : ""));
    await page.fill("input[name=email]", email);
    await page.check("[name=privacy]");
    await page.locator("form.fields .button").click();
    await page.locator("#open").click();
    await page.waitForURL(base + (checkout ? "acquista" : "area"));
  }
  const saved = (page) => page.waitForFunction(() => document.querySelector("[data-state]").textContent === "Salvato nell’aula");
  const [a, b] = await Promise.all([tab(1400), tab(390)]);
  await login(a, true);
  assert.equal((await a.request.head(movie)).status(), 404);
  assert.match(await text(a.locator(".order")), /79 €.*primi 100 iscritti.*119 €.*Non sono previsti rimborsi/);
  await a.check("[name=terms]");
  // Without the consent that closes the right of withdrawal the purchase does not start.
  await a.locator("button[value=buy]").click();
  assert.equal(await a.locator("[name=waiver]").evaluate((box) => box.validity.valueMissing), true);
  const half = await a.request.post(host + "/api/school/action", { form: { action: "buy", terms: "on" }, headers: { Origin: host }, maxRedirects: 0 });
  assert.match(half.headers().location, /acquista$/);
  await a.check("[name=waiver]");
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
  await saved(a);
  await a.goto(base);
  assert.match(await text(a.locator(".hero .button")), /Riprendi il corso/);
  assert.equal(await a.locator('[href="/school/acquista"]').count(), 0);
  console.log("Checkout, authenticated playback, seeking, speed and subtitles OK");
  await login(b);
  assert.match(await b.locator(".panel .button").innerText(), /Riprendi da 1:/);
  await b.locator(".panel .button").click();
  await b.waitForFunction(() => document.querySelector("video")?.currentTime >= 83);
  assert.equal(await b.inputValue("#notes"), "Promemoria privato");
  assert.equal(await b.inputValue("#answer"), "Primo lavoro");
  assert.ok(await b.isChecked("#exercise"));
  await b.locator("#mark").click();
  await saved(b);
  await b.goto(base + "area");
  assert.match(await b.locator(".panel h3").last().innerText(), /^02/);
  console.log("Cross-device resume, exercise, notes and completion OK");
  const lanes = 4;
  await Promise.all(
    Array.from({ length: lanes }, async (_, lane) => {
      const page = await tab(390, b.context());
      for (const l of units.filter((_, i) => i % lanes === lane)) {
        await page.goto(base + "lezioni/" + l.slug);
        await page.waitForSelector(".tabs");
        assert.equal(await page.evaluate(() => document.body.scrollWidth), 390, l.slug);
        assert.equal(await page.locator(".quiz").count(), 1, l.slug);
        for (const href of await page.locator(".download").evaluateAll((links) => links.map((a) => a.href))) {
          const response = await page.request.head(href);
          assert.equal(response.status(), 200, href);
          assert.ok(Number(response.headers()["content-length"]) > 0, href);
        }
        assert.equal((await post(page, "progress", { lesson: l.id, completed: true })).status(), 204);
      }
      await page.close();
    }),
  );
  await b.goto(base);
  await b.locator("[data-auto]").click();
  await b.locator("[data-stamp]").waitFor();
  await b.goto(base + "attestato");
  await b.waitForSelector(".certificate");
  assert.ok(await b.locator(".certificate svg path").last().getAttribute("d"));
  await b.goto(base + "area");
  await b.locator("#account summary").click();
  await b.fill("[name=confirm]", email);
  await b.locator("[value=erase]").click();
  await b.waitForURL(base);
  assert.equal((await a.request.head(movie)).status(), 404);
  console.log("23 lessons and all attachments, signed certificate, account erasure and session revocation OK");
}

try {
  const parts = await Promise.allSettled([sales(1400), sales(390), guest(), account()]);
  const failed = parts.filter((part) => part.status === "rejected").map((part) => part.reason);
  if (failed.length) throw failed.length > 1 ? new AggregateError(failed) : failed[0];
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
