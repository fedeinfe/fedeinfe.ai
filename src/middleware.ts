// Guards the dashboard in one place and counts the visits to the School, without cookies and without keeping who it was.
import { createHash, randomBytes } from "node:crypto";
import { defineMiddleware } from "astro:middleware";
import { accounts, admin, empty, store } from "./school/server";
import { day } from "./school/store";

const robots = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|curl|wget|python|node|headless|monitor|lighthouse/i;
/** The people seen today, as a hash with a salt that lives in memory and changes every day. */
let seen = { day: "", salt: "", people: new Set<string>() };
function first(what: string, address: string, agent: string) {
  if (seen.day !== day()) seen = { day: day(), salt: randomBytes(16).toString("hex"), people: new Set() };
  const person = createHash("sha256").update([seen.salt, what, address, agent].join("|")).digest("base64url").slice(0, 16);
  if (seen.people.has(person)) return false;
  if (seen.people.size < 200_000) seen.people.add(person);
  return true;
}

const steps: [RegExp, string][] = [
  [/^\/(school|corsi)\/?$/, "visita"],
  [/^\/school\/lezioni\/[^/]+\/?$/, "prova"],
  [/^\/school\/acquista\/?$/, "cassa"],
];

export const onRequest = defineMiddleware(async (ctx, next) => {
  if (ctx.isPrerendered) return next();
  let path: string;
  try {
    path = decodeURI(ctx.url.pathname).replace(/\/{2,}/g, "/");
  } catch {
    return empty(400);
  }
  if (/^\/(school|api\/school)\/admin(\/|$)/i.test(path)) {
    const who = admin(ctx);
    if (!who) return path.startsWith("/api/") ? empty(404) : ctx.redirect("/school/accedi?next=admin", 302);
    ctx.locals.admin = who;
    const response = await next();
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Referrer-Policy", "same-origin");
    return response;
  }
  const response = await next();
  const step = ctx.request.method === "GET" && response.status === 200 && accounts && steps.find(([shape]) => shape.test(path))?.[1];
  const agent = ctx.request.headers.get("user-agent") ?? "";
  if (step && agent && !robots.test(agent) && !admin(ctx)) {
    // Only people from outside count as tries of the free lesson: students study.
    if (first(step, ctx.clientAddress, agent)) store().count(step, source(ctx.url, ctx.request.headers.get("referer")));
  }
  return response;
});

/** Where a visit comes from: the name in the link, or the site that had it. */
function source(url: URL, referrer: string | null) {
  const given = (url.searchParams.get("da") ?? "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40);
  if (given) return given;
  try {
    const host = new URL(referrer ?? "").hostname.replace(/^(www|m|l|lm|out)\./, "");
    return host.endsWith("fedeinfe.ai") ? "dal sito" : host;
  } catch {
    return "diretto";
  }
}
