import assert from "node:assert/strict";
import { test } from "node:test";
import { confirmEmail } from "../src/courses/mail.ts";
import { issue, verify } from "../src/courses/token.ts";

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
