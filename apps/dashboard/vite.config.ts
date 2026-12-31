import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  build: {
    rolldownOptions: {
      output: {
        // Changes far less often than the pages, so browsers can keep it longer.
        codeSplitting: {
          groups: [
            {
              name: "react",
              test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/,
            },
          ],
        },
      },
    },
  },
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // The same address for page and API, as in production, where the API serves the page.
    proxy: { "/api": process.env.API_URL ?? "http://localhost:3001" },
  },
  test: { include: ["test/**/*.test.ts"] },
});
