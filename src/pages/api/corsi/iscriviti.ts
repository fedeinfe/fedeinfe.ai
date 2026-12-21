import type { APIRoute } from "astro";
import { readForm, respond } from "../../../consulting/booking";
import { join } from "../../../courses/list";

export const prerender = false;

export const POST: APIRoute = ({ request, clientAddress, site }) => respond(async () => join(await readForm(request, site), clientAddress), "corsi");
