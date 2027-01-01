// Run against the loopback dev server and imported course content only.
// Parts that share nothing run at the same time: the sales page, a guest's lessons, a student's account and the dashboard.
// It wants the invented people of scripts/school-demo.mjs.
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
  await page.goto(base, { waitUntil: "load" });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);

  // The first price on the page is the one of the course, and the main buttons lead to the checkout.
  const amounts = (await page.locator("main").innerText()).match(/[\d.,]+\s€/g).map((amount) => amount.replace(/\s/g, " "));
  assert.equal(amounts[0], "79 €");
  assert.equal(await text(page.locator("[data-main]")), "Compra il corso · 79 €");
  for (const button of ["[data-main]", "[data-buy]", "[data-bar] a", ".finale > div > .button"])
    assert.equal(await page.locator(button).getAttribute("href"), "/school/acquista", button);

  // Three courses: one to buy, two to wait for, and the discount for all of them.
  const courses = page.locator("#prezzi");
  assert.deepEqual(await courses.locator("h3").allTextContents(), ["Claude per intero", "Programmare con Claude", "Montaggio video con l’AI"]);
  assert.deepEqual(await Promise.all((await courses.locator(".price strong").all()).map(text)), ["79 €", "129 €", "119 €"]);
  assert.match(await text(courses), /primi 100 iscritti, poi 119 €/);
  assert.match(await text(courses), /[Nn]on (faccio|sono previsti) rimborsi/);
  assert.match(await text(courses.locator(".all")), /245,25 € invece di 327 €.*166,25 €/);
  assert.equal(await courses.locator('[href="#lista"]').count(), 2);
  const tops = await courses.locator(".card").evaluateAll((cards) => cards.map((card) => Math.round(card.getBoundingClientRect().left)));
  assert.equal(new Set(tops).size, width > 1000 ? 3 : 1, "cards side by side on a computer, one below the other on a phone");

  // The computer: every job can be chosen and shows its own result.
  const jobs = page.locator("#lavori");
  for (const job of await jobs.locator("[data-job]").all()) {
    await job.click();
    assert.equal(await job.getAttribute("aria-pressed"), "true");
    assert.deepEqual(
      await jobs.locator("[data-panel]:visible").evaluateAll((panels) => panels.map((panel) => panel.dataset.panel)),
      [await job.getAttribute("data-job")],
    );
    assert.ok(await jobs.locator(".screen").evaluate((screen) => screen.scrollHeight <= screen.clientHeight), "the result fits the screen");
  }

  // Before and after: only the chosen answer can be read and reached.
  assert.ok(await page.locator('[data-card="after"]').evaluate((card) => card.inert));
  await page.locator('[data-side="after"]').click();
  assert.deepEqual(await page.locator("[data-card]").evaluateAll((cards) => cards.map((card) => card.inert)), [true, false]);

  // The signature on the certificate: a tap is not one, a drawn one is approved and survives a reload.
  const sheet = page.locator("[data-sign]");
  const mine = () => sheet.locator("[data-ink]").getAttribute("d");
  await sheet.locator(".pad").scrollIntoViewIfNeeded();
  const box = await sheet.locator(".pad").boundingBox();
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
  await sheet.locator("[data-auto]").click();
  assert.equal(await mine(), "");
  assert.ok(await sheet.locator("[data-stamp]").isHidden());

  // The hours: five a week are 230 a year, 29 working days.
  assert.equal(await text(page.locator("[data-days]")), "29");
  await page.locator("#ore-settimana").fill("10");
  assert.equal(await text(page.locator("[data-days]")), "58");
  assert.equal(await page.locator(".cells .lit").count(), 58);

  // The bar leaves where the price or the form is already on screen.
  const bar = page.locator("[data-bar]");
  assert.equal(await text(bar.locator("[data-bar-total]")), "79 €");
  for (const [place, away] of Object.entries({ ".hero": true, "#prova": false, "#prezzi": true, "#programma": false, "#lista": true })) {
    await page.locator(place).evaluate((el) => el.scrollIntoView({ block: "start" }));
    await page.waitForFunction((gone) => document.querySelector("[data-bar]").inert === gone, away);
  }

  // The list: a wrong address is refused, nothing leaves this computer.
  await page.fill("textarea", "Vorrei fare i turni.");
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
  await page.locator(".hero [data-free]").click();
  await page.waitForURL(base + "lezioni/02-primo-lavoro-sui-file");
  await page.goto(base);
  await page.locator("[data-main]").click();
  await page.waitForURL(base + "acquista");
  console.log(`Sales page at ${width} px: courses, jobs, signature, hours, bar and local signup OK`);
}

async function guest() {
  const page = await tab(390);
  await page.goto(base + "lezioni/02-primo-lavoro-sui-file");
  await page.waitForFunction(() => document.querySelector("video")?.readyState >= 1);
  await page.locator("video").evaluate((v) => {
    v.currentTime = 47;
  });
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("school:base:2") || "{}").seconds === 47);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("video")?.currentTime === 47);
  console.log("Public video and local resume OK");
  await page.locator(".tabs [href='#file']").click();
  const zip = await page.request.get(host + (await page.locator(".download").first().getAttribute("href")));
  assert.equal((await zip.body()).subarray(0, 2).toString(), "PK");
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
  console.log("Free lesson files, quiz, guest saves and access gates OK");
}

async function account() {
  const email = "test+" + Date.now() + "@example.test";
  async function login(page) {
    await page.goto(base + "accedi");
    await page.fill("input[name=email]", email);
    await page.check("[name=privacy]");
    await page.locator("form.fields .button").click();
    await page.locator("#open").click();
    await page.waitForURL(base + "area");
  }
  const saved = (page) => page.waitForFunction(() => document.querySelector("[data-state]").textContent === "Salvato nell’aula");
  const [a, b] = await Promise.all([tab(1400), tab(390)]);
  // No account first: email, two consents and payment on one page, then straight into the classroom.
  await a.goto(base + "acquista?codice=amici20");
  assert.match(await text(a.locator(".seller")), /Vende Federico Infelici, .+P\. IVA/);
  assert.match(await text(a.locator(".order")), /63,20 €.*79 €.*AMICI20.*non sono previsti rimborsi/);
  await a.goto(base + "acquista");
  assert.match(await text(a.locator(".order")), /79 €.*primi 100 iscritti.*119 €/);
  await a.fill("#ordine [name=email]", email);
  await a.check("[name=terms]");
  // Without the consent that closes the right of withdrawal the purchase does not start.
  await a.locator("button[value=buy]").click();
  assert.equal(await a.locator("[name=waiver]").evaluate((box) => box.validity.valueMissing), true);
  // An open invoice asks for its details, a closed one does not.
  await a.check("[name=waiver]");
  await a.locator(".bill summary").click();
  await a.locator("button[value=buy]").click();
  assert.equal(await a.locator("[name=invoice-name]").evaluate((box) => box.validity.valueMissing), true);
  await a.locator(".bill summary").click();
  await a.locator("button[value=buy]").click();
  await a.waitForURL(base + "grazie?demo=1");
  assert.match(await text(a.locator("h1")), /Il corso è tuo/);
  const frag = await a.request.get(movie, { headers: { Range: "bytes=0-127" } });
  assert.equal(frag.status(), 206);
  assert.equal((await frag.body()).length, 128);
  assert.equal((await a.request.get(movie.replace("video.mp4", "lesson.json"))).status(), 404);
  await a.locator("main .button.dark").first().click();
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
  // The page goes dark while the film plays and lights up again when it stops.
  assert.ok(await a.locator("body.dim").count());
  await a.evaluate(() => document.querySelector("video").pause());
  await a.waitForFunction(() => !document.body.classList.contains("dim"));
  assert.equal(await a.locator("video").evaluate((v) => v.playbackRate), 1.5);
  await a.locator(".tabs [href='#note']").click();
  await a.fill("#notes", "Promemoria privato");
  await a.locator(".tabs [href='#esercizio']").click();
  await a.fill("#answer", "Primo lavoro");
  await a.check("#exercise");
  await saved(a);
  await a.goto(base);
  assert.match(await text(a.locator("[data-main]")), /Riprendi il corso/);
  assert.equal(await a.locator('[href="/school/acquista"]').count(), 0);
  console.log("Checkout, authenticated playback, seeking, speed and subtitles OK");
  await login(b);
  assert.match(await b.locator(".panel .button").innerText(), /Riprendi da 1:/);
  await b.locator(".panel .button").click();
  await b.waitForFunction(() => document.querySelector("video")?.currentTime >= 83);
  assert.equal(await b.inputValue("#notes"), "Promemoria privato");
  assert.equal(await b.inputValue("#answer"), "Primo lavoro");
  assert.ok(await b.isChecked("#exercise"));
  assert.equal(await text(b.locator("[data-finish]")), "Lezione finita?");
  await b.locator("#mark").click();
  assert.equal(await text(b.locator("[data-finish]")), "Fatta! Ne mancano 23.");
  await saved(b);
  await b.goto(base + "area");
  assert.deepEqual([await b.locator(".path a").count(), await b.locator(".path .done").count()], [25, 1]);
  assert.match(await text(b.locator(".resume h3")), /^2 Il primo lavoro sui file/);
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
  console.log("25 lessons and all attachments, signed certificate, account erasure and session revocation OK");
}

async function dashboard() {
  const email = "nota+" + Date.now() + "@example.test";
  const page = await tab(1400);
  const said = (words) => page.locator("[data-flash]", { hasText: words }).waitFor();
  const room = (path = "") => page.goto(base + "admin" + path);
  await page.goto(base + "accedi?next=admin");
  await page.click("button[value=admin]");
  await page.waitForURL(base + "admin");
  // Every room, on a computer and on a phone, without a sideways scroll.
  const person = await page.evaluate(() => fetch("/school/admin/studenti?cerca=fabio").then((r) => r.text()).then((t) => t.match(/studenti\/([0-9a-f-]{36})/)[1]));
  for (const width of [1400, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["", "/studenti", "/studenti/" + person, "/vendite", "/corso", "/corso/8", "/statistiche", "/domande", "/email", "/impostazioni"]) {
      await room(path);
      assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= width, path + " " + width);
      assert.ok(await page.locator("nav [aria-current]").evaluate((tab) => tab.getBoundingClientRect().right <= innerWidth), path);
    }
  }
  await page.setViewportSize({ width: 1400, height: 900 });
  // The bars say their day and their money.
  await room();
  await page.locator("[data-tip]").nth(3).hover();
  assert.match(await text(page.locator("#tip")), /\d/);

  // A gift, its note, then the course taken back after the question.
  await room("/studenti");
  await page.click("[data-open=give]");
  await page.fill("#give [name=emails]", email);
  await page.click("#give button[value=give]");
  await said(/Corso aperto/);
  await page.fill("[name=memo]", "Mi ha aiutato");
  await page.locator("button[value=memo]").click();
  await said(/Appunto salvato/);
  await page.locator("button[value=take]").click();
  await page.locator("#sure button[value=no]").click();
  assert.equal(await page.locator("button[value=take]").count(), 1);
  await page.locator("button[value=take]").click();
  await page.locator("#sure button[value=yes]").click();
  await said(/Corso tolto/);

  // A lesson changed, seen by a student, and put back.
  await room("/corso/3");
  const title = await page.inputValue("[name=title]");
  await page.fill("[name=title]", "Titolo di prova");
  await page.fill("[name=alert]", "Oggi il menu è cambiato");
  await page.click("button[value=lesson]");
  await said(/Lezione salvata/);
  await page.goto(base + "lezioni/" + units[2].slug);
  assert.match(await text(page.locator("main")), /Titolo di prova.*Oggi il menu è cambiato/);
  await room("/corso/3");
  await page.locator("button[value=lessonRestore]").click();
  await page.locator("#sure button[value=yes]").click();
  await said(/tornata com/);
  assert.equal(await page.inputValue("[name=title]"), title);

  // An answer leaves the open questions.
  await room("/domande");
  const open = await page.locator("button[value=reply]").count();
  await page.locator("[name=reply]").last().fill("Ciao, guarda in Download.");
  await page.locator("button[value=reply]").last().click();
  await said(/Risposta mandata/);
  assert.equal(await page.locator("button[value=reply]").count(), open - 1);

  // The site as somebody else, and back.
  await page.click("aside button[value=visitatore]");
  await page.waitForURL(base);
  assert.equal(await text(page.locator("[data-main]")), "Compra il corso · 79 €");
  await page.locator(".lens button").click();
  await page.waitForURL(base + "admin");
  await page.goto(base);
  assert.match(await text(page.locator("[data-main]")), /Riprendi il corso/);
  console.log("Dashboard: ten rooms on two screens, gift, course taken back, lesson edited, answer and disguises OK");
}

try {
  const parts = await Promise.allSettled([sales(1400), sales(390), guest(), account(), dashboard()]);
  const failed = parts.filter((part) => part.status === "rejected").map((part) => part.reason);
  if (failed.length) throw failed.length > 1 ? new AggregateError(failed) : failed[0];
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
