import type { APIRoute } from "astro";
import { readForm, respond } from "../../../consulting/booking";
import { join } from "../../../courses/list";

export const prerender = false;

export const POST: APIRoute = ({ request, clientAddress, site }) =>
  respond(async () => {
    const form = await readForm(request, site);
    return import.meta.env.DEV ? { demo: true } : join(form, clientAddress);
  }, "corsi");
