import { defineConfig } from "astro/config";

export default defineConfig({
  // Search engines and link previews need the full address.
  site: process.env.SITE_URL || "http://localhost:4321",
  server: { port: 4321 },
  devToolbar: { enabled: false },
});
