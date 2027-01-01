import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { arrived, current, mayUpload, place, publish, receive, reuse, uploadKey } from "../src/school/publish.ts";

const root = mkdtempSync(join(tmpdir(), "school-publish-"));
const sum = (text) => createHash("sha256").update(text).digest("hex");

test("the upload needs its own password, never the key it comes from", () => {
  assert.ok(mayUpload("Bearer " + uploadKey("key"), "key"));
  for (const wrong of [null, "", "Bearer key", "Bearer " + uploadKey("other"), uploadKey("key")]) assert.equal(mayUpload(wrong, "key"), false);
  assert.equal(mayUpload("Bearer " + uploadKey(""), ""), false);
  assert.equal(mayUpload("Bearer " + uploadKey(""), undefined), false);
});

test("only files of known lessons have a place, always inside the snapshot", () => {
  assert.equal(place(root, "build-abcdef", "02-primo-lavoro-sui-file/video.mp4"), join(root, "build-abcdef/02-primo-lavoro-sui-file/video.mp4"));
  assert.ok(place(root, "build-abcdef", "14-markdown-e-second-brain/budget (1).xlsx"));
  assert.ok(place(root, "build-abcdef", "07-memoria-e-claude-md/preventivo è.pdf"));
  for (const file of ["../school.sqlite", "02-primo-lavoro-sui-file/../../x", "02-primo-lavoro-sui-file/..", "02-primo-lavoro-sui-file/.env", "02-primo-lavoro-sui-file/a/b", "02-primo-lavoro-sui-file/", "99-altro/video.mp4", "current", "02-primo-lavoro-sui-file/a.part"])
    assert.equal(place(root, "build-abcdef", file), null, file);
  for (const version of ["", "..", "build-", "build-../../x", "altro"]) assert.equal(place(root, version, "index.json"), null, version);
});

test("pieces resume, a damaged file starts again and an incomplete snapshot stays offline", async () => {
  const path = place(root, "build-abcdef", "02-primo-lavoro-sui-file/video.mp4");
  const text = "prima seconda";
  const put = (offset, body, total = text.length, hash = sum(text)) => receive(path, offset, Buffer.from(body), total, hash);
  assert.deepEqual(arrived(path), { done: false, size: 0 });
  assert.equal(await put(0, "prima "), "more");
  assert.equal(await put(0, "prima "), "gap");
  assert.deepEqual(arrived(path), { done: false, size: 6 });
  assert.equal(publish(root, "build-abcdef", ["02-primo-lavoro-sui-file/video.mp4"]), false);
  assert.equal(await put(6, "guasta!"), "damaged");
  assert.deepEqual(arrived(path), { done: false, size: 0 });
  assert.equal(await put(0, text), "done");
  assert.deepEqual(arrived(path), { done: true, size: text.length });
  assert.equal(await put(0, "altro film...", 13, sum("altro film...")), "done");
  assert.equal(readFileSync(path, "utf8"), text);
  for (const wrong of [[-1, "x"], [NaN, "x"], [0, "x".repeat(20)], [0, "x", 1e12]]) assert.equal(await put(...wrong), "invalid");
  assert.equal(existsSync(join(root, "current")), false);
  assert.equal(publish(root, "build-abcdef", []), false);
  assert.equal(publish(root, "build-abcdef", ["../x"]), false);
  assert.equal(publish(root, "build-abcdef", ["02-primo-lavoro-sui-file/video.mp4"]), true);
  assert.equal(readFileSync(join(root, "current"), "utf8"), "build-abcdef");
  mkdirSync(join(root, "build-abcdef/03-documenti-veri"));
  writeFileSync(join(root, "build-abcdef/03-documenti-veri/video.mp4"), "non approvato");
  assert.equal(publish(root, "build-abcdef", ["02-primo-lavoro-sui-file/video.mp4"]), false);
});

test("unchanged files are taken from the lessons online, and only the previous snapshot is kept", async () => {
  const film = "02-primo-lavoro-sui-file/video.mp4";
  const text = readFileSync(place(root, "build-abcdef", film), "utf8");
  for (const version of ["build-second", "build-third0"]) {
    const path = place(root, version, film);
    await reuse(root, film, path, sum("un altro film"));
    assert.equal(existsSync(path), false);
    await reuse(root, film, path, sum(text));
    assert.equal(readFileSync(path, "utf8"), text);
    assert.equal(publish(root, version, [film]), true);
  }
  assert.equal(current(root), "build-third0");
  assert.deepEqual(readdirSync(root).sort(), ["build-second", "build-third0", "current"]);
  assert.equal(readFileSync(place(root, "build-second", film), "utf8"), text);
});
