import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import solid from "vite-plugin-solid";
import { defineConfig } from "vite";

// Dev: the browser talks only to Vite (localhost:5173); /api is proxied to FastAPI, so
// the session cookie is same-origin exactly like in production.
export default defineConfig({
  plugins: [solid(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "./src") } },
  server: {
    port: 5173,
    host: true,
    proxy: { "/api": { target: process.env.API_PROXY_TARGET ?? "http://localhost:8000", changeOrigin: false } },
  },
});
