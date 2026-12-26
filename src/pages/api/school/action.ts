import type { APIRoute } from "astro";
import Stripe from "stripe";
import { randomUUID } from "node:crypto";
import { accounts, demo, empty, identify, priceFor, sales, sameOrigin, session, store, student } from "../../../school/server";
import { product } from "../../../school/payments";
import { isEmail, limit, line } from "../../../consulting/booking";

export const prerender = false;
export const POST: APIRoute = async (ctx) => {
  if (!sameOrigin(ctx)) return empty(403);
  if (Number(ctx.request.headers.get("content-length")) > 8000) return empty(413);
  const form = await ctx.request.formData().catch(() => null);
  if (!form) return empty(400);
  const action = form.get("action");
  const go = (path: string) => ctx.redirect("/school/" + path, 303);
  if (!accounts) return go("accedi?errore=servizio");
  const db = store();
  const back = form.get("next") === "checkout" ? "acquista" : "area";
  if (demo && (action === "demo" || action === "studio") && !student(ctx)) {
    const value = db.redeem(db.issue(randomUUID() + "@school.example"))!;
    db.enroll(db.student(value)!.id, "demo-" + randomUUID());
    identify(ctx, value);
    return go(action === "studio" ? "studio" : "area");
  }
  if (action === "request") {
    const email = line(form.get("email"), 120).toLowerCase();
    if (!isEmail(email) || !form.has("privacy")) return go("accedi?errore=dati");
    try {
      limit("school:" + ctx.clientAddress, 15, 30);
      limit("school:" + email, 5, 30);
    } catch {
      return go("accedi?errore=limite");
    }
    const link = "/school/entra?next=" + (back === "area" ? "area" : "checkout") + "#" + db.issue(email);
    if (demo) return ctx.redirect(link, 303);
    const sent = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: "Bearer " + process.env.RESEND_API_KEY, "content-type": "application/json" },
      body: JSON.stringify({
        from: process.env.BOOKING_MAIL_FROM || "Fede Infe School <noreply@fedeinfe.ai>",
        to: [email],
        subject: "Il tuo accesso a Fede Infe School",
        text:
          "Apri questo link entro 15 minuti per accedere. Puoi usarlo una volta sola.\n\nhttps://fedeinfe.ai" +
          link +
          "\n\nSe non hai richiesto tu il link, ignora questa email.",
      }),
      signal: AbortSignal.timeout(10000),
    }).catch(() => null);
    return go(sent?.ok ? "accedi?inviato=1" : "accedi?errore=servizio");
  }
  if (action === "redeem") {
    const token = db.redeem(line(form.get("token"), 100));
    if (!token) return go("accedi?errore=link");
    identify(ctx, token);
    return go(back);
  }
  const user = student(ctx);
  if (!user) return go("accedi");
  if (action === "logout") {
    db.logout(session(ctx));
    identify(ctx, "");
    return go("");
  }
  if (action === "rename") {
    const name = line(form.get("name"), 70);
    if (name) db.rename(user.id, name);
    return go("area");
  }
  if (action === "erase" && form.get("confirm") !== user.email) return go("area?errore=email#account");
  if (action === "erase") {
    db.erase(user.id);
    identify(ctx, "");
    return go("");
  }
  if (action === "buy") {
    if (user.enrolled) return go("area");
    if (!form.has("terms")) return go("acquista");
    if (demo) {
      db.enroll(user.id, "demo-" + randomUUID());
      return go("area");
    }
    if (!sales()) return go("#lista");
    try {
      limit("checkout:" + user.id, 8, 15);
    } catch {
      return go("acquista?errore=1");
    }
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
    const base = "https://fedeinfe.ai/school/";
    try {
      const euros = await priceFor(user.email);
      const checkout = await stripe.checkout.sessions.create(
        {
          mode: "payment",
          locale: "it",
          customer_email: user.email,
          client_reference_id: user.id,
          metadata: { school: product },
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: "eur",
                unit_amount: euros * 100,
                product_data: { name: "Claude per intero · Fede Infe School" },
              },
            },
          ],
          allow_promotion_codes: false,
          success_url: base + "area?pagamento=1",
          cancel_url: base + "acquista?annullato=1",
        },
        { idempotencyKey: "school-" + user.id + "-" + euros + "-" + Math.floor(Date.now() / 600000) },
      );
      if (checkout.url) return ctx.redirect(checkout.url, 303);
    } catch {
      /* No local grant on Stripe failures. */
    }
    return go("acquista?errore=1");
  }
  return empty(400);
};
