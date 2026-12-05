// @ts-check
import node from "@astrojs/node";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";

// The pages are prerendered. Only the two booking endpoints under /api/consulenza run on the server.
export default defineConfig({
  site: "https://fedeinfe.ai",
  adapter: node({ mode: "standalone" }),
  // Behind the Coolify proxy, trust its forwarded host so the endpoints see https://fedeinfe.ai and the visitor's address.
  security: { allowedDomains: [{ hostname: "fedeinfe.ai", protocol: "https" }] },
  vite: {
    plugins: [tailwindcss()],
  },
});
