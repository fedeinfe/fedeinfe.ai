// The signed link in the confirmation email. It carries the address, so nothing is stored to check it.
import { createHmac, timingSafeEqual } from "node:crypto";

const sign = (body: string, secret: string) => createHmac("sha256", "corsi:" + secret).update(body).digest("base64url");

export function issue(email: string, expires: number, secret: string) {
  const body = Buffer.from(JSON.stringify([email, expires])).toString("base64url");
  return body + "." + sign(body, secret);
}

/** The address in a link that is genuine and not expired, or null. */
export function verify(token: string, secret: string, now = Date.now()) {
  const [body = "", signature = ""] = token.split(".");
  const expected = Buffer.from(sign(body, secret));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const [email, expires] = JSON.parse(Buffer.from(body, "base64url").toString()) as [string, number];
  return expires > now ? email : null;
}
