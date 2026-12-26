import assert from "node:assert/strict";
import { test } from "node:test";
import { openStore } from "../src/school/store.ts";
import { range } from "../src/school/media.ts";
import { record } from "../src/school/payments.ts";
import { renderMarkdown } from "../src/school/markdown.ts";
import { quizzes } from "../src/school/quiz.ts";
import program from "../src/school/program.json" with { type: "json" };
import { bundle, courses, euro } from "../src/courses/content.ts";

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
    record(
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
            ...extra,
          },
        },
      },
      79,
    );
  }
  const refund = (payment_intent) =>
    record(db, { type: "charge.refunded", data: { object: { refunded: true, payment_intent } } }, 79);
  for (const wrong of [
    { payment_status: "unpaid" },
    { amount_total: 100 },
    { currency: "usd" },
    { metadata: {} },
    { metadata: { school: "bundle" }, amount_total: bundle.price * 100 },
    { payment_intent: null },
  ])
    checkout(wrong);
  assert.equal(db.student(key).enrolled, 0);
  checkout();
  checkout();
  assert.equal(db.student(key).enrolled, 1);
  refund("pi_1");
  checkout();
  refund("pi_2");
  checkout({ payment_intent: "pi_2" });
  assert.equal(db.student(key).enrolled, 0);
  checkout({ payment_intent: "pi_3" });
  assert.equal(db.student(key).enrolled, 1);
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
