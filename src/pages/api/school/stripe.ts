// Stripe's messages: a payment done opens the course, a refund closes it.
import type { APIRoute } from "astro";
import type Stripe from "stripe";
import { record } from "../../../school/checkout";
import { accounts, demo, empty, store } from "../../../school/server";
import { isLive, keys, open } from "../../../school/till";
export const prerender = false;
export const POST: APIRoute = async ({ request }) => {
  const found = !demo && accounts && keys(store());
  if (!found) return empty(503);
  if (Number(request.headers.get("content-length")) > 1_000_000) return empty(413);
  let event: Stripe.Event;
  try {
    event = open(found.key).webhooks.constructEvent(await request.text(), request.headers.get("stripe-signature") || "", found.hook);
  } catch {
    return empty(400);
  }
  if (event.livemode !== isLive(found.key)) return empty(400);
  // The letters that confirm the purchase are written down with the order and tried again until they leave.
  record(event);
  return empty(204);
};
