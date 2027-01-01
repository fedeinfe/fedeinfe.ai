// What people do from the School's forms: sign in, buy, change their account.
import type { APIRoute } from "astro";
import { randomUUID } from "node:crypto";
import { accounts, admin, demo, empty, identify, look, quote, sales, sameOrigin, session, site, store, student } from "../../../school/server";
import { begin, give, type Invoice } from "../../../school/checkout";
import { postAccess } from "../../../school/outbox";
import { keys } from "../../../school/till";
import { isEmail, limit, line } from "../../../consulting/booking";

export const prerender = false;
const places: Record<string, string> = { area: "area", checkout: "acquista", admin: "admin" };
export const POST: APIRoute = async (ctx) => {
  if (!sameOrigin(ctx)) return empty(403);
  if (Number(ctx.request.headers.get("content-length")) > 12_000) return empty(413);
  const form = await ctx.request.formData().catch(() => null);
  if (!form) return empty(400);
  const action = form.get("action");
  const text = (name: string, max: number) => line(form.get(name), max);
  const go = (path: string) => ctx.redirect("/school/" + path, 303);
  if (!accounts) return go("accedi?errore=servizio");
  const db = store();
  const next = text("next", 20) in places ? text("next", 20) : "area";

  if (demo && (action === "demo" || action === "admin")) {
    const email = action === "admin" ? "admin@school.example" : randomUUID().slice(0, 8) + "@school.example";
    const value = db.redeem(db.issue(email))!;
    if (action === "demo") db.enroll(db.student(value)!.id, "demo-" + randomUUID(), { cents: 7900 });
    identify(ctx, value);
    return go(action === "admin" ? "admin" : "area");
  }

  if (action === "request") {
    const email = text("email", 120).toLowerCase();
    const again = next === "area" ? "" : "&next=" + next;
    if (!isEmail(email) || !form.has("privacy")) return go("accedi?errore=dati" + again);
    try {
      limit("school:" + ctx.clientAddress, 15, 30);
      limit("school:" + email, 5, 30);
    } catch {
      return go("accedi?errore=limite" + again);
    }
    const link = `/school/entra?next=${next}#${db.issue(email)}`;
    if (demo) return ctx.redirect(link, 303);
    return go((await postAccess(email, site + link)) ? "accedi?inviato=1" : "accedi?errore=servizio" + again);
  }
  if (action === "redeem") {
    const token = db.redeem(text("token", 100));
    if (!token) return go("accedi?errore=link");
    identify(ctx, token);
    return go(places[next]);
  }

  const user = student(ctx);
  const boss = admin(ctx);
  if (action === "buy") {
    const trial = !!boss && form.has("trial");
    if (user?.enrolled && !trial) return go("area");
    const email = user?.email ?? text("email", 120).toLowerCase();
    const wanted = text("code", 40).toUpperCase();
    const back = (error: string) => go(`acquista?errore=${error}${wanted ? "&codice=" + encodeURIComponent(wanted) : ""}`);
    if (!isEmail(email)) return back("email");
    // Without both, the buyer keeps the right of withdrawal.
    if (!form.has("terms") || !form.has("waiver")) return back("consensi");
    if (!sales() && !(trial && keys(db))) return go("#lista");
    const price = trial ? { full: 100, cents: 100 } : quote(wanted, email);
    if (price.problem) return back("codice");
    const known = db.one<{ id: string }>("SELECT s.id FROM students s JOIN orders o ON o.student=s.id WHERE s.email=? AND o.paid>0 AND o.refunded=0", email);
    if (known && !trial) return go("accedi?errore=gia");
    try {
      limit("checkout:" + ctx.clientAddress, 15, 15);
      limit("checkout:" + email, 8, 15);
    } catch {
      return back("limite");
    }
    const source = text("source", 40).toLowerCase().replace(/[^a-z0-9.-]/g, "");
    const invoice: Invoice | undefined = form.has("invoice")
      ? { name: text("invoice-name", 120), tax: text("invoice-tax", 30).toUpperCase(), address: text("invoice-address", 200), sdi: text("invoice-sdi", 80) }
      : undefined;
    if (invoice && (!invoice.name || !invoice.tax || !invoice.address)) return back("fattura");
    if (!price.cents || demo) {
      const { id } = price.cents
        ? { id: db.person(email) }
        : give(email, { kind: "regalo", code: price.code, source, consent: Date.now(), memo: "Codice " + price.code });
      if (price.cents) db.enroll(id, "demo-" + randomUUID(), { cents: price.cents, code: price.code, source, consent: Date.now(), invoice: invoice ? JSON.stringify(invoice) : "" });
      if (user) return go("area");
      if (!demo) return go("grazie?posta=1");
      identify(ctx, db.signIn(id));
      return go("grazie?demo=1");
    }
    try {
      const { url, secret } = await begin({ email, quote: price, invoice, source, trial, before: ctx.cookies.get("__Host-school-ordine")?.value });
      if (!trial) db.count("pagamento", source);
      ctx.cookies.set("__Host-school-ordine", secret, { path: "/", httpOnly: true, sameSite: "lax", secure: true, maxAge: 60 * 60 * 24 });
      return ctx.redirect(url, 303);
    } catch (cause) {
      // No access is given when Stripe does not answer.
      console.error("[school] cassa", (cause as Error).message);
      return back("1");
    }
  }

  if (action === "look") {
    if (!boss) return empty(404);
    const as = text("as", 20);
    look(ctx, as === "visitatore" || as === "iscritto" ? as : "");
    return go(as === "visitatore" ? "" : as === "iscritto" ? "area" : "admin");
  }
  if (!user) return go("accedi");
  if (action === "logout") {
    db.logout(session(ctx));
    look(ctx, "");
    identify(ctx, "");
    return go("");
  }
  if (action === "rename") {
    const name = text("name", 70);
    if (name) db.rename(user.id, name);
    return go(form.has("certificate") ? "attestato" : "area#account");
  }
  if (action === "letters") {
    db.run("UPDATE students SET muted=? WHERE id=?", form.has("on") ? 0 : 1, user.id);
    return go("area#account");
  }
  if (action === "review") {
    const stars = Math.round(Number(form.get("stars")));
    if (!(stars >= 1 && stars <= 5) || !user.enrolled) return go("attestato");
    db.review(user.id, stars, String(form.get("text") ?? "").replace(/\s+/g, " ").trim().slice(0, 800), form.has("public") ? 1 : 0);
    return go("attestato?grazie=1#recensione");
  }
  if (action === "erase") {
    if (text("confirm", 120).toLowerCase() !== user.email) return go("area?errore=email#account");
    db.erase(user.id);
    identify(ctx, "");
    return go("");
  }
  return empty(400);
};
