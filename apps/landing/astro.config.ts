import { fileURLToPath } from "node:url";
import { buildDemo, DEV_BASE, serveDemo } from "@umc/dashboard/demo";
import type { AstroIntegration } from "astro";
import { defineConfig } from "astro/config";

/** The dashboard with invented data, at /demo/. Visitors can use it on the page. */
const demo: AstroIntegration = {
  name: "demo",
  hooks: {
    "astro:server:setup": async ({ server }) => {
      const dashboard = await serveDemo();
      server.middlewares.use((request, response, next) => {
        if (request.url?.startsWith("/demo/")) {
          response.writeHead(302, { location: `${DEV_BASE}demo/index.html` }).end();
        } else if (request.url?.startsWith(DEV_BASE))
          dashboard.middlewares(request, response, next);
        else next();
      });
      server.httpServer?.on("close", () => void dashboard.close());
    },
    "astro:build:done": ({ dir }) => buildDemo(fileURLToPath(dir)),
  },
};

export default defineConfig({
  // Search engines and link previews need the full address.
  site: process.env.SITE_URL || "http://localhost:4321",
  server: { port: 4321 },
  devToolbar: { enabled: false },
  integrations: [demo],
});
