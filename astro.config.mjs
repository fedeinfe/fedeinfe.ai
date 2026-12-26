// @ts-check
import node from "@astrojs/node";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";

// The personal site stays static. School pages and the API run on Node.
export default defineConfig({
  site: "https://fedeinfe.ai",
  adapter: node({ mode: "standalone" }),
  // Behind the Coolify proxy, trust its forwarded host so the endpoints see https://fedeinfe.ai and the visitor's address.
  security: { allowedDomains: [{ hostname: "fedeinfe.ai", protocol: "https" }] },
  devToolbar: { enabled: false },
  vite: {
    server: {
      fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/.school-local/**"] },
      watch: { ignored: ["**/.school-local/**"] },
    },
    plugins: [tailwindcss()],
  },
});
