// Production server: Astro's handler for the prerendered pages and the dynamic endpoints and School pages,
// with the headers nginx used to add when the site was only static files.
import http from "node:http";

process.env.ASTRO_NODE_AUTOSTART = "disabled";
const { handler } = await import("./dist/server/entry.mjs");

const port = Number(process.env.PORT) || 80;
const host = process.env.HOST || "0.0.0.0";

const server = http.createServer((request, response) => {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  // Hashed files under /_astro/ get a long cache from Astro. Everything else is checked again on each visit.
  if (!request.url?.startsWith("/_astro/")) response.setHeader("Cache-Control", "no-cache");
  handler(request, response);
});

server.listen(port, host, () => {
  console.log("fedeinfe.ai on http://" + host + ":" + port);
  // Endpoints load on their first request. This one starts the waiting list's round of late confirmation emails.
  fetch("http://127.0.0.1:" + port + "/api/corsi/conferma").catch((cause) => console.error("[corsi] avvio", cause));
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.close(() => process.exit(0)));
