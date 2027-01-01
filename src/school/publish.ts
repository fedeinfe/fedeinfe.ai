// Receives the lessons from the editing Mac. A snapshot is filled in pieces next to the one online and replaces it only when complete.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { createReadStream, existsSync, linkSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, truncateSync, writeFileSync } from "node:fs";
import { open } from "node:fs/promises";
import { join } from "node:path";
import lessons from "./program.json" with { type: "json" };

export const piece = 8 * 1024 * 1024;
const largest = 400 * 1024 * 1024;

/** The password of the upload. It comes from the Resend key, which the server and the editing Mac already share. */
export const uploadKey = (secret: string) => createHmac("sha256", "school-upload").update(secret).digest("base64url");

export function mayUpload(header: string | null, secret: string | undefined) {
  if (!secret) return false;
  const expected = Buffer.from("Bearer " + uploadKey(secret));
  const given = Buffer.from(header ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const build = /^build-[a-zA-Z0-9]{6,40}$/;
/** The names a file of a lesson can have. */
export const fileName = /^[\p{L}\p{N}_-][\p{L}\p{M}\p{N}_. ()-]*$/u;
/** Where a file of the snapshot goes. Null for anything that is not a known lesson's file. */
export function place(root: string, version: string, file: string) {
  if (!build.test(version)) return null;
  if (file === "index.json") return join(root, version, file);
  const [slug, name, ...rest] = file.split("/");
  if (rest.length || !lessons.some((l) => l.slug === slug) || !fileName.test(name ?? "") || name.endsWith(".part")) return null;
  return join(root, version, slug, name);
}

async function digest(path: string) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

/** The snapshot online now. */
export const current = (root: string) => (existsSync(join(root, "current")) ? readFileSync(join(root, "current"), "utf8").trim() : null);

/** Takes from the snapshot online a file that has not changed, so a corrected lesson does not send the others again. */
export async function reuse(root: string, file: string, path: string, sha256: string) {
  const online = place(root, current(root) ?? "", file);
  if (existsSync(path) || !online || !existsSync(online) || (await digest(online)) !== sha256) return;
  mkdirSync(join(path, ".."), { recursive: true });
  if (!existsSync(path)) linkSync(online, path);
}

/** What has already arrived: bytes of an unfinished file, or its full size when it is there. */
export function arrived(path: string) {
  if (existsSync(path)) return { done: true, size: statSync(path).size };
  return { done: false, size: existsSync(path + ".part") ? statSync(path + ".part").size : 0 };
}

/** Writes one piece. The last one checks the whole file and gives it its name. */
export async function receive(path: string, offset: number, bytes: Uint8Array, total: number, sha256: string) {
  if (!(total >= 0 && total <= largest) || !(offset >= 0) || bytes.length > piece || offset + bytes.length > total) return "invalid";
  if (existsSync(path)) return "done";
  const part = path + ".part";
  mkdirSync(join(path, ".."), { recursive: true });
  if ((existsSync(part) ? statSync(part).size : 0) !== offset) return "gap";
  const file = await open(part, "a");
  await file.write(bytes);
  await file.close();
  if (offset + bytes.length < total) return "more";
  if ((await digest(part)) !== sha256) {
    truncateSync(part);
    return "damaged";
  }
  renameSync(part, path);
  return "done";
}

/** Puts a snapshot online and keeps the one before, to go back. False when something it lists has not arrived. */
export function publish(root: string, version: string, files: string[]) {
  const paths = files.map((file) => place(root, version, file));
  if (!files.length || paths.some((path) => !path || !existsSync(path))) return false;
  const known = new Set(files);
  // Nothing unlisted goes online, such as a lesson left there by an earlier attempt.
  for (const entry of readdirSync(join(root, version), { recursive: true, withFileTypes: true })) {
    if (entry.isFile() && !known.has(join(entry.parentPath, entry.name).slice(join(root, version).length + 1))) return false;
  }
  const before = current(root);
  writeFileSync(join(root, "current.tmp"), version);
  renameSync(join(root, "current.tmp"), join(root, "current"));
  for (const old of readdirSync(root)) {
    if (build.test(old) && old !== version && old !== before) rmSync(join(root, old), { recursive: true });
  }
  return true;
}
