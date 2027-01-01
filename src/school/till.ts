// The Stripe account: its keys come from the server's variables or from the dashboard, where they are kept encrypted.
import Stripe from "stripe";
import { seal, secret, unseal } from "./vault";
import type { Store } from "./store";

export const product = "claude-per-intero";
export const endpoint = "https://fedeinfe.ai/api/school/stripe";
/** What Stripe has to tell us. */
export const events = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "charge.refunded",
  "charge.dispute.created",
  "charge.dispute.closed",
] as const;
/** The permissions of a restricted key, as the page where Stripe creates it wants them. */
const permissions = ["checkout_session_write", "webhook_write", "charge_write", "payment_intent_read"];
export const newKeyLink =
  "https://dashboard.stripe.com/apikeys/create?name=Fede%20Infe%20School&" + permissions.map((p) => "permissions%5B%5D=rak_" + p).join("&");

export function keys(db: Store) {
  const { STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET } = process.env;
  if (STRIPE_SECRET_KEY && STRIPE_WEBHOOK_SECRET) return { key: STRIPE_SECRET_KEY, hook: STRIPE_WEBHOOK_SECRET, own: false };
  const [key, hook] = [db.setting("stripe.key"), db.setting("stripe.hook")].map((value) => (value ? unseal(value, secret()) : ""));
  return key && hook ? { key, hook, own: true } : undefined;
}
export const isLive = (key: string) => /^(sk|rk)_live_/.test(key);
export const validKey = (key: string) => /^(sk|rk)_(live|test)_[A-Za-z0-9]{16,}$/.test(key);
export const open = (key: string) => new Stripe(key, { maxNetworkRetries: 1, timeout: 15_000 });
export function stripe(db: Store) {
  const found = keys(db);
  if (!found) throw Error("Stripe is not connected");
  return open(found.key);
}

/** Checks a new key, points the School's webhook at this server and keeps both. Throws what Stripe answers. */
export async function connect(db: Store, key: string) {
  const api = open(key);
  const old = await api.webhookEndpoints.list({ limit: 100 });
  for (const one of old.data) if (one.url === endpoint) await api.webhookEndpoints.del(one.id);
  const hook = await api.webhookEndpoints.create({ url: endpoint, enabled_events: [...events], description: "Fede Infe School: apre e chiude il corso" });
  db.set("stripe.key", seal(key, secret()));
  db.set("stripe.hook", seal(hook.secret!, secret()));
}
export function disconnect(db: Store) {
  db.set("stripe.key", "");
  db.set("stripe.hook", "");
}
