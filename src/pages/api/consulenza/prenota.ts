import type { APIRoute } from "astro";
import { book, readForm, respond } from "../../../consulting/booking";

export const prerender = false;

export const POST: APIRoute = ({ request, clientAddress, site }) => respond(async () => book(await readForm(request, site), clientAddress));
