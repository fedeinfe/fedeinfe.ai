// Keys written from the dashboard are kept encrypted: a copy of the database alone does not give them away.
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";
import { existsSync, linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

/** Where the database lives, with the secret and the copies next to it. */
export const home = () => dirname(resolve(process.env.SCHOOL_DB ?? ".school-local/dev.sqlite"));
let known = "";
/** Born once, in a file next to the database and never inside it: a copy of the database does not carry it. */
export function secret() {
  if (known) return known;
  const path = join(home(), "school.key");
  if (!existsSync(path)) {
    mkdirSync(home(), { recursive: true });
    const mine = `${path}.${randomBytes(6).toString("hex")}`;
    writeFileSync(mine, randomBytes(32).toString("hex"), { mode: 0o600 });
    // Two servers may start together: the first file wins, whole.
    try {
      linkSync(mine, path);
    } catch {
      // The other one was faster.
    }
    rmSync(mine);
  }
  return (known = readFileSync(path, "utf8").trim());
}
/** The same words for the same thing, which nobody can guess: a letter sent again carries the same link. */
export const derive = (what: string) => createHmac("sha256", secret()).update(what).digest("base64url");

const key = (secret: string) => Buffer.from(hkdfSync("sha256", secret, "", "school-vault", 32));

export function seal(text: string, secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(secret), iv);
  const body = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

/** The text, or an empty one when it was sealed with another secret. */
export function unseal(sealed: string, secret: string) {
  try {
    const data = Buffer.from(sealed, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key(secret), data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}
