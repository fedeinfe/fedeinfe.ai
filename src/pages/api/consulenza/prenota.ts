import type { APIRoute } from "astro";
import { book, Refusal, respond } from "../../../consulting/booking";

export const prerender = false;

export const POST: APIRoute = ({ request, clientAddress, site }) =>
  respond(async () => {
    // Only this site's own page may book: a page on another site gets nothing.
    // A browser sets both headers itself, so a foreign page cannot make them agree.
    const origin = URL.parse(request.headers.get("origin") ?? "");
    if (!origin || (origin.host !== request.headers.get("host") && origin.origin !== site?.origin)) throw new Refusal(403, "forbidden");
    if (Number(request.headers.get("content-length")) > 10_000) throw new Refusal(413, "too-large");
    const input = await request.json().catch(() => null);
    if (!input || typeof input !== "object") throw new Refusal(400, "invalid");
    return book(input as Record<string, unknown>, clientAddress);
  });
