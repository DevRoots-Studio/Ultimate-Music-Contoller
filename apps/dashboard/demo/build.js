import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { build, createServer } from "vite";

const root = path.join(import.meta.dirname, "..");

/** @satisfies {import("vite").InlineConfig} */
const shared = {
  root,
  configFile: false,
  publicDir: false,
  plugins: [react(), tailwindcss()],
  // The example answers itself, whatever address the real dashboard was built for.
  define: { "import.meta.env.VITE_API_URL": '""' },
};

/**
 * Builds the dashboard with invented data into the folder `demo` of a website.
 * @param {string} website
 */
export async function buildDemo(website) {
  await build({
    ...shared,
    base: "./",
    logLevel: "warn",
    build: {
      outDir: website,
      emptyOutDir: false,
      assetsDir: "demo/assets",
      rolldownOptions: { input: path.join(root, "demo/index.html") },
    },
  });
}

/** The same while developing. It answers below this address. */
export const DEV_BASE = "/_dashboard/";
export const serveDemo = () =>
  createServer({
    ...shared,
    base: DEV_BASE,
    appType: "mpa",
    server: { middlewareMode: true, hmr: { port: 24_679 } },
  });
