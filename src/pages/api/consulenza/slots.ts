import type { APIRoute } from "astro";
import { listSlots, respond } from "../../../consulting/booking";

export const prerender = false;

export const GET: APIRoute = () => respond(listSlots);
