import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { openStore } from "../src/school/store.ts";
import { range } from "../src/school/media.ts";
import { dress, receipt } from "../src/school/mail.ts";
import { renderMarkdown } from "../src/school/markdown.ts";
import { seal, unseal } from "../src/school/vault.ts";
import program from "../src/school/program.json" with { type: "json" };
import { basePrice, bundle, bundleOf, courses, euro, faqs } from "../src/courses/content.ts";

test("the bundle costs 2.25 times the mean price of the three courses", () => {
  assert.deepEqual(
    courses.map((item) => item.price),
    [79, 129, 119],
  );
  assert.deepEqual(bundle, { total: 327, price: 245.25, discount: 25, saving: 81.75 });
  assert.equal(bundle.price, (bundle.total * 2.25) / courses.length);
  assert.equal(euro(bundle.price).replace(/\s+/g, " "), "245,25 €");
});

const person = (db, email) => db.student(db.redeem(db.issue(email)));
const sale = { cents: 7900, kind: "stripe" };

test("magic links are single use, progress is private and independent fields survive saves", () => {
  const db = openStore(":memory:");
  const token = db.issue("one@example.test");
  const a = db.redeem(token);
  assert.equal(db.redeem(token), null);
  const u = db.student(a);
  const v = person(db, "two@example.test");
  db.save(u.id, 1, { notes: "note", answer: "reply", exercise: 1 });
  db.save(u.id, 1, { seconds: 72, completed: 123 });
  const [row] = db.progress(u.id);
  assert.deepEqual([row.notes, row.exercise, row.seconds], ["note", 1, 72]);
  assert.equal(db.progress(v.id).length, 0);
  db.logout(a);
  assert.equal(db.student(a), undefined);
  // The same address in capitals is the same person.
  const fresh = db.redeem(db.issue("One@Example.test"));
  assert.equal(db.progress(db.student(fresh).id)[0].answer, "reply");
  const pending = db.issue("one@example.test");
  db.erase(u.id);
  assert.equal(db.student(fresh), undefined);
  assert.equal(db.progress(u.id).length, 0);
  assert.equal(db.redeem(pending), null);
  db.close();
});

test("an order opens the course once, and no replay or early refund can revive it", () => {
  const db = openStore(":memory:");
  const key = db.redeem(db.issue("one@example.test"));
  const { id, enrolled } = db.student(key);
  const has = () => db.student(key).enrolled;
  assert.equal(enrolled, 0);
  assert.equal(db.enroll(id, "pi_1", sale), true);
  assert.equal(db.enroll(id, "pi_1", { ...sale, cents: 1 }), false);
  assert.equal(db.order("pi_1").cents, 7900);
  assert.equal(has(), 1);
  // Part of the money back leaves the course open, all of it closes it.
  db.refund("pi_1", 2000, false);
  assert.deepEqual([has(), db.order("pi_1").returned], [1, 2000]);
  db.refund("pi_1", 7900);
  db.refund("pi_1", 2000, false);
  assert.deepEqual([has(), db.order("pi_1").returned], [0, 7900]);
  db.enroll(id, "pi_1", sale);
  assert.equal(has(), 0);
  // The refund arrives before the payment: a whole one keeps the course closed, a part of it does not.
  db.refund("pi_2", 7900);
  db.enroll(id, "pi_2", sale);
  assert.deepEqual([has(), db.order("pi_2").student, db.order("pi_2").returned], [0, id, 7900]);
  db.refund("pi_4", 1000, false);
  assert.equal(db.enroll(id, "pi_4", sale), true);
  assert.deepEqual([has(), db.order("pi_4").returned], [1, 1000]);
  db.refund("pi_4", 7900);
  db.enroll(id, "pi_3", sale);
  assert.equal(has(), 1);
  db.close();
});

test("the launch price ends after the first hundred orders and refunds do not bring it back", () => {
  assert.equal(basePrice(0), 79);
  assert.equal(basePrice(99), 79);
  assert.equal(basePrice(100), 119);
  assert.equal(bundleOf(courses.map((c) => (c.slug === "base" ? { ...c, price: basePrice(100) } : c))).price, 275.25);
  const db = openStore(":memory:");
  const { id } = person(db, "one@example.test");
  for (const [payment, kind] of Object.entries({ "demo-local": "stripe", "regalo-1": "regalo", pi_trial: "prova" })) db.enroll(id, payment, { kind });
  assert.equal(db.sold(), 0);
  db.enroll(id, "pi_1", sale);
  db.enroll(id, "pi_1", sale);
  db.enroll(id, "bonifico-1", { ...sale, kind: "bonifico" });
  assert.equal(db.sold(), 2);
  db.refund("bonifico-1");
  db.refund("pi_never_paid");
  assert.equal(db.sold(), 2);
  db.erase(id);
  assert.equal(db.sold(), 2);
  db.close();
});

test("the database of the waiting list months becomes the new one without losing anybody", () => {
  const path = join(mkdtempSync(join(tmpdir(), "school-old-")), "school.sqlite");
  const old = new DatabaseSync(path);
  old.exec(`CREATE TABLE students (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT DEFAULT '');
    CREATE TABLE orders (payment TEXT PRIMARY KEY,student TEXT REFERENCES students ON DELETE SET NULL,paid INTEGER, refunded INTEGER DEFAULT 0);
    CREATE TABLE confirmations (payment TEXT PRIMARY KEY);
    INSERT INTO students VALUES('a','one@example.test','Ada'); INSERT INTO orders VALUES('pi_1','a',5,0);`);
  old.close();
  const both = [openStore(path), openStore(path)];
  for (const db of both) {
    assert.equal(db.person("one@example.test"), "a");
    assert.equal(db.order("pi_1").kind, "stripe");
    assert.equal(db.sold(), 1);
  }
  both.forEach((db) => db.close());
});

test("a note with the tag is one question until the answer, then a new one", () => {
  const db = openStore(":memory:");
  const { id } = person(db, "one@example.test");
  db.ask(id, 2, "@fedeinfe non");
  db.ask(id, 2, "@fedeinfe non trovo il file");
  assert.deepEqual(db.questions(id, 2).map((q) => q.text), ["@fedeinfe non trovo il file"]);
  db.run("UPDATE questions SET reply='Guarda in Download',replied=9");
  db.withdraw(id, 2);
  db.ask(id, 2, "@fedeinfe non trovo il file");
  assert.equal(db.questions(id).length, 1);
  db.ask(id, 2, "@fedeinfe trovato! E adesso?");
  assert.equal(db.questions(id).length, 2);
  db.withdraw(id, 2);
  assert.deepEqual(db.questions(id).map((q) => q.reply), ["Guarda in Download"]);
  db.close();
});

test("the minutes really watched mark their stretch of the video, the first answer stays", () => {
  const db = openStore(":memory:");
  const { id } = person(db, "one@example.test");
  db.watch(id, 1, 15, 15);
  db.watch(id, 1, 65, 15);
  db.watch(id, 1, 65, 15);
  db.save(id, 1, { quiz: -1 });
  db.save(id, 1, { quiz: 1 });
  const [row] = db.progress(id);
  assert.deepEqual([row.marks, row.watched, row.quiz], ["1100011", 45, -1]);
  assert.equal(db.one("SELECT seconds FROM activity").seconds, 45);
  db.close();
});

test("whoever deletes the account leaves the sale and nothing of themselves", () => {
  const db = openStore(":memory:");
  const { id } = person(db, "one@example.test");
  db.enroll(id, "pi_1", sale);
  db.ask(id, 1, "@fedeinfe ciao");
  db.review(id, 5, "Bello", 1);
  db.run("INSERT INTO mails(email,student,kind,subject,body,created) VALUES('one@example.test',?,'risposta','Lezione 1','parole',1)", id);
  db.erase(id);
  for (const table of ["questions", "reviews", "sessions", "students"]) assert.equal(db.one(`SELECT count(*) n FROM ${table}`).n, 0, table);
  assert.equal(db.order("pi_1").student, null);
  assert.deepEqual({ ...db.one("SELECT email,body,subject,state FROM mails") }, { email: "", body: "", subject: "Risposta", state: "errore" });
  db.close();
});

test("a key kept by the dashboard opens only with its secret", () => {
  const sealed = seal("rk_live_something", "one");
  assert.doesNotMatch(sealed, /rk_live/);
  assert.notEqual(sealed, seal("rk_live_something", "one"));
  assert.equal(unseal(sealed, "one"), "rk_live_something");
  for (const [text, secret] of [[sealed, "two"], [sealed.slice(0, -4) + "AAAA", "one"], ["", "one"], ["x", "one"]]) assert.equal(unseal(text, secret), "");
});
test("video byte ranges cover scrubbing, tail and invalid requests", () => {
  for (const [value, start, end] of [
    [null, 0, 99],
    ["bytes=12-", 12, 99],
    ["bytes=-8", 92, 99],
    ["bytes=0-1", 0, 1],
    ["bytes=0-500", 0, 99],
  ])
    assert.deepEqual(range(value, 100), { start, end });
  for (const bad of ["bytes=-0", "bytes=-", "bytes=100-", "bytes=10-4", "bytes=1-2,4-5", "1-2"])
    assert.equal(range(bad, 100), null);
});
test("the 25 lessons are in order, one is free and markdown escapes HTML", () => {
  assert.equal(program.length, 25);
  assert.equal(new Set(program.map((l) => l.slug)).size, program.length);
  for (const [i, l] of program.entries()) {
    assert.equal(l.id, i + 1);
    assert.ok(l.slug.startsWith(String(l.id).padStart(2, "0") + "-"), l.slug);
    assert.ok(l.seconds > 120 && l.gain && l.module, l.slug);
  }
  assert.deepEqual(program.filter((l) => l.free).map((l) => l.id), [2]);
  assert.deepEqual(program.filter((l) => l.optional).map((l) => l.id), [17]);
  const html = renderMarkdown("<script>alert(1)</script>\n\n~~~\n<svg>\n~~~");
  assert.ok(html.includes('class="copy"'));
  assert.ok(!html.includes("<script>") && !html.includes("<svg>"));
});
test("the purchase email repeats the consent that closes the right of withdrawal", () => {
  const words = receipt({ payment: "pi_1", cents: 11900, consent: Date.parse("2027-01-10T23:30:00.000Z"), invoice: "" }, "Via di Prova 1");
  const { text, html } = dress(words);
  for (const there of [/119 €, una volta sola/, /Il giorno 11 gennaio 2027, prima di pagare/, /articolo 59, lettera o/, /garanzia legale di conformità/, /Via di Prova 1/]) assert.match(text.replaceAll("\u00a0", " "), there);
  assert.doesNotMatch(text, /fattura/);
  assert.match(receipt({ payment: "pi_1", cents: 1, consent: 1, invoice: "{}" }, "").text, /Hai chiesto la fattura/);
  assert.match(html, /Entra nel corso/);
  // What a student wrote comes back in a letter as text, never as page.
  assert.doesNotMatch(dress({ subject: "a", badge: "b", heading: "<b>c", text: "<img src=x>" }).html, /<img src=x>|<b>c/);
});
test("the questions follow the price, the free lesson and the opening", () => {
  const say = (now) => faqs({ price: 79, trial: true, open: true, ...now }).map((item) => item.question + " " + item.answer.replaceAll("\u00a0", " ")).join("\n");
  assert.match(say(), /79 € per i primi 100 iscritti, poi passa a 119 €/);
  assert.doesNotMatch(say({ price: 119 }), /79 €/);
  assert.match(say(), /La lezione 2 è gratis: provala/);
  assert.doesNotMatch(say({ trial: false }), /La lezione 2 è gratis/);
  assert.doesNotMatch(say(), /Quando apre la School/);
  assert.match(say({ open: false }), /Quando apre la School.*Intanto puoi seguire la lezione 2/);
  assert.doesNotMatch(say({ open: false, trial: false }), /Intanto puoi/);
  for (const trial of [true, false]) assert.match(say({ trial }), /non sono previsti rimborsi/);
});
