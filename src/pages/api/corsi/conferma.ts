import type { APIRoute } from "astro";
import { readForm, respond } from "../../../consulting/booking";
import { confirm, start } from "../../../courses/list";
import { start as school } from "../../../school/jobs";

export const prerender = false;

export const POST: APIRoute = ({ request, site }) => respond(async () => confirm(await readForm(request, site)), "corsi");

/** Starts the rounds of the list and of the School. server.mjs calls it once at startup. */
export const GET: APIRoute = () => {
  start();
  school();
  return new Response(null, { status: 204 });
};
