import type { APIRoute } from "astro";
import { readForm, respond } from "../../../consulting/booking";
import { confirm, start } from "../../../courses/list";

export const prerender = false;

export const POST: APIRoute = ({ request, site }) => respond(async () => confirm(await readForm(request, site)), "corsi");

/** Loads the list and starts its sweep. server.mjs calls it once at startup. */
export const GET: APIRoute = () => {
  start();
  return new Response(null, { status: 204 });
};
