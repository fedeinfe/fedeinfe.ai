import assert from "node:assert/strict";
import { test } from "node:test";
import { openStore } from "../src/school/store.ts";
import { range } from "../src/school/media.ts";
import { receipt } from "../src/school/mail.ts";
import { record } from "../src/school/payments.ts";
import { renderMarkdown } from "../src/school/markdown.ts";
import { quizzes } from "../src/school/quiz.ts";
import program from "../src/school/program.json" with { type: "json" };
import { basePrice, bundle, bundleOf, courses, euro, faqs, launch, quote } from "../src/courses/content.ts";

test("the bundle costs 2.25 times the mean price of the three courses", () => {
  assert.deepEqual(
    courses.map((item) => item.price),
    [79, 129, 119],
  );
  assert.deepEqual(bundle, { total: 327, price: 245.25, discount: 25, saving: 81.75 });
  assert.equal(bundle.price, (bundle.total * 2.25) / courses.length);
  assert.equal(euro(bundle.price).replace(/\s+/g, " "), "245,25 €");
});

test("magic links are single use, progress is private and independent fields survive saves", () => {
  const db = openStore(":memory:");
  const token = db.issue("one@example.test");
  const a = db.redeem(token);
  assert.equal(db.redeem(token), null);
  const u = db.student(a);
  const b = db.redeem(db.issue("two@example.test"));
  const v = db.student(b);
  db.save(u.id, 1, { notes: "note", answer: "reply", exercise: 1 });
  db.save(u.id, 1, { seconds: 72, completed: 123 });
  assert.equal(db.progress(u.id)[0].notes, "note");
  assert.equal(db.progress(u.id)[0].exercise, 1);
  assert.equal(db.progress(u.id)[0].seconds, 72);
  assert.equal(db.progress(v.id).length, 0);
  db.logout(a);
  assert.equal(db.student(a), undefined);
  const fresh = db.redeem(db.issue("one@example.test"));
  assert.equal(db.progress(db.student(fresh).id)[0].answer, "reply");
  const pending = db.issue("one@example.test");
  db.erase(u.id);
  assert.equal(db.student(fresh), undefined);
  assert.equal(db.progress(u.id).length, 0);
  assert.equal(db.redeem(pending), null);
  db.close();
});

test("only the correct paid session grants access, replay and out of order refunds are safe", () => {
  const db = openStore(":memory:");
  const key = db.redeem(db.issue("one@example.test"));
  const id = db.student(key).id;
  function checkout(extra = {}) {
    return record(
      db,
      {
        type: "checkout.session.completed",
        data: {
          object: {
            mode: "payment",
            payment_status: "paid",
            metadata: { school: "claude-per-intero" },
            client_reference_id: id,
            amount_total: 7900,
            currency: "eur",
            payment_intent: "pi_1",
            created: 1_800_000_000,
            ...extra,
          },
        },
      },
      [launch.price, launch.then],
    );
  }
  const refund = (payment_intent) =>
    record(db, { type: "charge.refunded", data: { object: { refunded: true, payment_intent } } }, [launch.price, launch.then]);
  for (const wrong of [
    { payment_status: "unpaid" },
    { amount_total: 100 },
    { currency: "usd" },
    { metadata: {} },
    { metadata: { school: "bundle" }, amount_total: bundle.price * 100 },
    { payment_intent: null },
  ])
    assert.equal(checkout(wrong), undefined);
  assert.equal(db.student(key).enrolled, 0);
  const paid = checkout({ metadata: { school: "claude-per-intero", consent: "2027-01-10T09:00:00.000Z" } });
  assert.deepEqual(paid, { id, payment: "pi_1", cents: 7900, consent: "2027-01-10T09:00:00.000Z" });
  assert.equal(checkout().consent, "2027-01-15T08:00:00.000Z");
  assert.equal(db.student(key).enrolled, 1);
  assert.equal(db.email(id), "one@example.test");
  assert.equal(db.confirmed("pi_1"), false);
  db.confirm("pi_1");
  db.confirm("pi_1");
  assert.equal(db.confirmed("pi_1"), true);
  refund("pi_1");
  checkout();
  refund("pi_2");
  checkout({ payment_intent: "pi_2" });
  assert.equal(db.student(key).enrolled, 0);
  checkout({ payment_intent: "pi_3" });
  assert.equal(db.student(key).enrolled, 1);
  refund("pi_3");
  checkout({ payment_intent: "pi_4", amount_total: launch.then * 100 });
  assert.equal(db.student(key).enrolled, 1);
  db.close();
});

test("the receipt adds up and always says what all three would cost from here", () => {
  const sum = (...picked) => {
    const { list, total, saving, more, all } = quote(picked, courses);
    return { list, total, saving, more, all };
  };
  assert.deepEqual(sum(), { list: 0, total: 0, saving: 0, more: 245.25, all: false });
  assert.deepEqual(sum("base"), { list: 79, total: 79, saving: 0, more: 166.25, all: false });
  assert.deepEqual(sum("base", "programmazione"), { list: 208, total: 208, saving: 0, more: 37.25, all: false });
  assert.deepEqual(sum("programmazione", "montaggio"), { list: 248, total: 248, saving: 0, more: -2.75, all: false });
  assert.deepEqual(sum("base", "programmazione", "montaggio"), { list: 327, total: 245.25, saving: 81.75, more: -81.75, all: true });
  assert.deepEqual(
    quote(["base", "unknown"], courses).missing.map((item) => item.slug),
    ["programmazione", "montaggio"],
  );
});

test("the launch price ends after the first hundred orders and refunds do not bring it back", () => {
  assert.equal(basePrice(0), 79);
  assert.equal(basePrice(99), 79);
  assert.equal(basePrice(100), 119);
  assert.equal(bundleOf(courses.map((c) => (c.slug === "base" ? { ...c, price: basePrice(100) } : c))).price, 275.25);
  const db = openStore(":memory:");
  const id = db.student(db.redeem(db.issue("one@example.test"))).id;
  db.enroll(id, "demo-local");
  assert.equal(db.sold(), 0);
  db.enroll(id, "pi_1");
  db.enroll(id, "pi_1");
  db.enroll(id, "pi_2");
  assert.equal(db.sold(), 2);
  db.refund("pi_2");
  db.refund("pi_never_paid");
  assert.equal(db.sold(), 2);
  db.erase(id);
  assert.equal(db.sold(), 2);
  db.close();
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
test("23 lessons have checks, markdown escapes HTML and renders copyable examples", () => {
  assert.equal(quizzes.length, program.length);
  assert.equal(program.length, 23);
  assert.equal(new Set(program.map((l) => l.slug)).size, program.length);
  for (const [i, l] of program.entries()) {
    assert.equal(l.id, i + 1);
    assert.equal(new Set(quizzes[i].slice(1, 4)).size, 3);
  }
  const html = renderMarkdown("<script>alert(1)</script>\n\n~~~\n<svg>\n~~~");
  assert.ok(html.includes('class="copy"'));
  assert.ok(!html.includes("<script>") && !html.includes("<svg>"));
});
test("the purchase email repeats the consent that closes the right of withdrawal", () => {
  const text = receipt({ payment: "pi_1", cents: 11900, consent: "2027-01-10T23:30:00.000Z" }).replaceAll("\u00a0", " ");
  assert.match(text, /119 €, una volta sola/);
  assert.match(text, /Il giorno 11 gennaio 2027, prima di pagare/);
  assert.match(text, /articolo 59, lettera o/);
  assert.match(text, /garanzia legale di conformità/);
});
test("the questions follow the price and the free lesson", () => {
  const say = (...now) => faqs(...now).map((item) => item.answer.replaceAll("\u00a0", " ")).join("\n");
  assert.match(say(79, true), /79 € per i primi 100/);
  assert.doesNotMatch(say(119, true), /79 €/);
  assert.match(say(79, true), /La lezione 2 è gratis: provala/);
  assert.doesNotMatch(say(79, false), /La lezione 2 è gratis|Intanto puoi/);
  for (const trial of [true, false]) assert.match(say(79, trial), /non sono previsti rimborsi/);
});
