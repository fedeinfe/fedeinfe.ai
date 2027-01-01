// From the order to the open course. Whoever tells us a payment is done, Stripe's message or the buyer's own page, ends up in `settle`.
import type Stripe from "stripe";
import { euro } from "../courses/content";
import { gift, receipt, sold, trouble } from "./mail";
import { dispatch, draft, post } from "./outbox";
import { desk, patience, seller, site, store, type Quote } from "./server";
import { hash, type Kind } from "./store";
import { keys, product, stripe } from "./till";
import { randomBytes, randomUUID } from "node:crypto";

export type Invoice = { name: string; tax: string; address: string; sdi: string };
export type Wish = {
  email: string;
  quote: Quote;
  invoice?: Invoice;
  source: string;
  trial?: boolean;
  /** The cookie of the payment this browser had started before. */
  before?: string;
};

/** Opens the page where to pay. The secret goes in a cookie: only this browser can walk in after the payment. */
export async function begin({ email, quote, invoice, source, trial = false, before }: Wish) {
  const db = store();
  const till = stripe(db);
  // Going back and starting again closes the page left open: one browser cannot pay twice. Nobody else's page is touched.
  const open = before && db.one<{ session: string }>("SELECT session FROM checkouts WHERE secret=? AND payment='' AND created>?", hash(before), Date.now() - patience);
  if (open && before) {
    const closed = await till.checkout.sessions.expire(open.session).catch(() => undefined);
    // It cannot be closed because it was just paid.
    if (!closed && (await verify(open.session).catch(() => undefined))) return { url: `${site}/school/grazie?ordine=${open.session}`, secret: before };
  }
  const secret = randomBytes(24).toString("base64url");
  const known = db.one<{ id: string }>("SELECT id FROM students WHERE email=?", email);
  const consent = Date.now();
  const session = await till.checkout.sessions.create({
    mode: "payment",
    locale: "it",
    customer_email: email,
    metadata: { school: product, email, consent: new Date(consent).toISOString() },
    payment_intent_data: { description: "Claude per intero · Fede Infe School", metadata: { school: product } },
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "eur",
          unit_amount: quote.cents,
          product_data: { name: "Claude per intero · Fede Infe School", description: "Accesso personale senza scadenza a lezioni, file e aggiornamenti" },
        },
      },
    ],
    allow_promotion_codes: false,
    success_url: `${site}/school/grazie?ordine={CHECKOUT_SESSION_ID}`,
    cancel_url: `${site}/school/acquista?annullato=1${quote.code ? "&codice=" + encodeURIComponent(quote.code) : ""}`,
    expires_at: Math.floor((Date.now() + patience) / 1000),
  });
  if (!session.url) throw Error("Stripe gave no page");
  const row = { session: session.id, email, cents: quote.cents, code: quote.code ?? "", source, consent, invoice: invoice ? JSON.stringify(invoice) : "", secret: hash(secret), fresh: known ? 0 : 1, trial: trial ? 1 : 0 };
  db.saveCheckout(row);
  return { url: session.url, secret };
}

type Paid = Pick<Stripe.Checkout.Session, "id" | "mode" | "payment_status" | "currency" | "metadata" | "amount_total" | "payment_intent" | "customer_email" | "customer_details" | "created">;
/** Turns a paid session into an order, once. Gives back who bought, or nothing when the session is not a good payment of ours. */
export function settle(session: Paid) {
  const payment = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
  if (session.metadata?.school !== product || session.mode !== "payment" || session.payment_status !== "paid" || session.currency !== "eur" || !payment) return;
  const db = store();
  const old = db.order(payment);
  // Already written, whoever it belongs to now: somebody who left must not come back to life.
  if (old?.paid) return { payment };
  const row = db.checkout(session.id);
  const email = (row?.email || session.metadata.email || session.customer_email || session.customer_details?.email || "").toLowerCase();
  if (!email) return;
  const cents = session.amount_total ?? row?.cents ?? 0;
  const consent = row?.consent ?? (Date.parse(session.metadata.consent ?? "") || session.created * 1000);
  // The order and its letters are written together: one cannot exist without the other.
  const letters = db.together(() => {
    const id = db.person(email);
    const had = db.one("SELECT 1 FROM orders WHERE student=? AND paid>0 AND refunded=0 AND payment!=?", id, payment);
    const isNew = db.enroll(id, payment, { cents, kind: row?.trial ? "prova" : "stripe", code: row?.code, source: row?.source, consent, invoice: row?.invoice });
    db.run("UPDATE checkouts SET payment=? WHERE session=?", payment, session.id);
    if (!isNew || old?.refunded) return [];
    if (!row?.trial) db.count("pagato", row?.source ?? "");
    const order = db.order(payment)!;
    const link = `${site}/school/admin/studenti/${id}`;
    return [
      draft(email, "ricevuta", receipt(order, seller()), id),
      had && !row?.trial
        ? draft(desk(), "vendita", trouble("Qualcuno ha pagato due volte", `${email} aveva già il corso e ha pagato altri ${euro(cents / 100)}. Apri la scheda e rimborsa il secondo pagamento.`, link))
        : draft(desk(), "vendita", sold(email, cents, order.code, db.sold(), link)),
    ];
  });
  void dispatch(...letters);
  return { payment };
}

/** What Stripe tells us, already checked. */
export function record(event: Stripe.Event) {
  const db = store();
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") settle(event.data.object);
  if (event.type === "charge.refunded") {
    const charge = event.data.object;
    const payment = typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id;
    // The account may sell other things too: a refund that is not ours leaves no trace.
    if (payment && (db.order(payment) || charge.metadata?.school === product)) db.refund(payment, charge.amount_refunded, charge.refunded);
  }
  if (event.type === "charge.dispute.created" || event.type === "charge.dispute.closed") {
    const { payment_intent, status, amount } = event.data.object;
    const payment = typeof payment_intent === "string" ? payment_intent : payment_intent?.id;
    if (!payment || !db.order(payment)) return;
    db.dispute(payment, event.type === "charge.dispute.created");
    if (status === "lost") db.refund(payment, amount);
    if (event.type === "charge.dispute.created")
      void post(desk(), "vendita", trouble("Un pagamento è contestato", `Qualcuno ha chiesto alla banca di annullare un pagamento di ${euro(amount / 100)}. Hai pochi giorni per rispondere da Stripe.`, `${site}/school/admin/vendite`));
  }
}

/** Asks Stripe about one payment page and settles it if the money is there. */
export async function verify(session: string) {
  return settle(await stripe(store()).checkout.sessions.retrieve(session));
}
/** What Stripe said while nobody was listening, such as during a restart: payments done and money given back. */
export async function catchUp() {
  const db = store();
  if (!keys(db)) return;
  const api = stripe(db);
  for (const { session } of db.all<{ session: string }>("SELECT session FROM checkouts WHERE payment='' AND created<? ORDER BY created LIMIT 100", Date.now() - 5 * 60_000)) {
    const found = await api.checkout.sessions.retrieve(session).catch(() => undefined);
    if (!found) continue;
    settle(found);
    // Nobody can pay there any more: no need to ask again.
    if (found.status === "expired") db.run("DELETE FROM checkouts WHERE session=? AND payment=''", session);
  }
  const { data } = await api.refunds.list({ limit: 100, created: { gte: Math.floor(Date.now() / 1000) - 7 * 86_400 } });
  const name = (r: Stripe.Refund) => (typeof r.payment_intent === "string" ? r.payment_intent : r.payment_intent?.id) ?? "";
  for (const payment of new Set(data.map(name))) {
    const order = db.order(payment);
    if (!order?.paid || order.refunded) continue;
    const all = await api.refunds.list({ payment_intent: payment, limit: 100 });
    const back = all.data.filter((r) => r.status === "succeeded" || r.status === "pending").reduce((t, r) => t + r.amount, 0);
    if (back > order.returned) db.refund(payment, back, back >= order.cents);
  }
}

/** The course without a payment on the site: a gift, a bank transfer, a code that brings the price to zero. */
export function give(email: string, order: { kind: Kind; cents?: number; memo?: string; code?: string; source?: string; consent?: number; name?: string }, tell = true) {
  const db = store();
  const id = db.person(email);
  if (order.name) db.run("UPDATE students SET name=? WHERE id=? AND name=''", order.name, id);
  const payment = `${order.kind}-${randomUUID()}`;
  db.enroll(id, payment, order);
  const { name } = db.one<{ name: string }>("SELECT name FROM students WHERE id=?", id)!;
  if (tell) void post(email, "regalo", gift(name, order.kind === "bonifico" ? "Il pagamento è arrivato, grazie." : ""), id);
  return { id, payment };
}
