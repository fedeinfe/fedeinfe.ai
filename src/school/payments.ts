import type Stripe from "stripe";
import type { openStore } from "./store";
export const product = "claude-per-intero";
type DB = ReturnType<typeof openStore>;
/**
 * Opens or closes the course. Gives back the purchase when the event is a good payment.
 * `euros` lists every price the course can have: one may change between the checkout and its confirmation.
 */
export function record(db: DB, event: Stripe.Event, euros: number[]) {
  if (event.type === "charge.refunded") {
    const charge = event.data.object;
    if (charge.refunded && typeof charge.payment_intent === "string") db.refund(charge.payment_intent);
  }
  if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") return;
  const session = event.data.object;
  const id = session.client_reference_id;
  if (
    !id ||
    session.metadata?.school !== product ||
    session.mode !== "payment" ||
    session.payment_status !== "paid" ||
    !euros.some((price) => session.amount_total === price * 100) ||
    session.currency !== "eur" ||
    typeof session.payment_intent !== "string"
  )
    return;
  db.enroll(id, session.payment_intent);
  return {
    id,
    payment: session.payment_intent,
    cents: session.amount_total!,
    consent: session.metadata.consent ?? new Date(session.created * 1000).toISOString(),
  };
}
