import type { APIRoute } from "astro";
import Stripe from "stripe";
import { launch } from "../../../courses/content";
import { record } from "../../../school/payments";
import { store, demo, empty } from "../../../school/server";
export const prerender = false;
export const POST: APIRoute = async ({ request }) => {
  const { STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, SCHOOL_DB } = process.env;
  if (demo || !STRIPE_SECRET_KEY || !STRIPE_WEBHOOK_SECRET || !SCHOOL_DB) return empty(503);
  if (Number(request.headers.get("content-length")) > 1000000) return empty(413);
  const stripe = new Stripe(STRIPE_SECRET_KEY);
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      await request.text(),
      request.headers.get("stripe-signature") || "",
      STRIPE_WEBHOOK_SECRET,
    );
  } catch {
    return empty(400);
  }
  if (event.livemode !== STRIPE_SECRET_KEY.startsWith("sk_live_")) return empty(400);
  record(store(), event, [launch.price, launch.then]);
  return empty(204);
};
