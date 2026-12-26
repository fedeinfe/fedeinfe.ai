import assert from "node:assert/strict";
import { test } from "node:test";
import { confirmEmail } from "../src/courses/mail.ts";
import { registerHooks } from "node:module";
import { issue, verify } from "../src/courses/token.ts";
import { segments } from "../src/courses/config.ts";

// The site is bundled, so some of its imports have no extension.
registerHooks({
  resolve: (name, context, next) => next(/^\..*\/[^./]+$/.test(name) ? name + ".ts" : name, context),
});
const { confirm, early } = await import("../src/courses/list.ts");

test("a link gives back its address until it expires", () => {
  const token = issue("anna@example.com", 2_000, "key");
  assert.equal(verify(token, "key", 1_000), "anna@example.com");
  assert.equal(verify(token, "key", 3_000), null);
});

test("a link that was changed or signed with another key is refused", () => {
  const token = issue("anna@example.com", 2_000, "key");
  const other = issue("bruno@example.com", 2_000, "key");
  assert.equal(verify(token, "another", 1_000), null);
  assert.equal(verify(other.split(".")[0] + "." + token.split(".")[1], "key", 1_000), null);
  for (const broken of ["", ".", "a.b", token.slice(0, -1)]) assert.equal(verify(broken, "key", 1_000), null);
});

test("the email greets with a first name and nothing else", () => {
  assert.match(confirmEmail("Anna Maria", "t").text, /^Ciao Anna,/);
  assert.match(confirmEmail("", "t").text, /^Ciao,/);
  assert.match(confirmEmail("www.spam.example", "t").text, /^Ciao,/);
  assert.match(confirmEmail("<b>x</b>", "t").text, /^Ciao,/);
});

test("who confirms before the opening keeps the launch price, even after opening the link again", async (t) => {
  // Resend, in memory.
  const people = new Map();
  let down = false;
  t.mock.method(globalThis, "fetch", async (url, { method, body }) => {
    if (down) return new Response(null, { status: 500 });
    const { pathname } = new URL(url);
    const input = body ? JSON.parse(body) : {};
    const email = input.email ?? decodeURIComponent(pathname.split("/")[2]);
    const known = people.get(email);
    if (method === "POST") {
      const values = Object.entries(input.properties ?? {}).map(([key, value]) => [key, { value }]);
      people.set(email, {
        properties: { ...known?.properties, ...Object.fromEntries(values) },
        segments: [...(known?.segments ?? []), ...input.segments],
      });
    } else if (!known) return new Response(null, { status: 404 });
    return Response.json(pathname.endsWith("/segments") ? { data: known.segments } : (people.get(email) ?? {}));
  });
  process.env.RESEND_API_KEY = "key";
  t.after(() => delete process.env.RESEND_API_KEY);
  const click = (email) => confirm({ token: issue(email, Date.now() + 60_000, "key") });

  assert.equal(await early("nobody@example.com"), false);
  await click("anna@example.com");
  assert.deepEqual(people.get("anna@example.com").segments, [{ id: segments.confirmed }]);
  assert.equal(await early("anna@example.com", undefined), true);
  const opened = new Date(Date.now() + 5).toISOString();
  assert.equal(await early("anna@example.com", opened), true);
  await new Promise((resolve) => setTimeout(resolve, 20));
  await click("anna@example.com");
  assert.equal(await early("anna@example.com", opened), true);
  await click("bruno@example.com");
  assert.equal(await early("bruno@example.com", opened), false);
  people.set("pending@example.com", { properties: {}, segments: [] });
  assert.equal(await early("pending@example.com", opened), false);
  down = true;
  await assert.rejects(early("anna@example.com", opened));
});
