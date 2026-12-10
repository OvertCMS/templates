/// <reference types="vitest/config" />
import path from "node:path";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// Anchored patterns mirroring nginx.conf. Plain string keys are prefix matches, so
// "/agent" would also swallow the SPA route "/agents" on a hard reload.
const proxyRules: Array<{ pattern: string; ws?: boolean }> = [
  { pattern: "^/admin-api(?:/|$)", ws: true },
  { pattern: "^/agent/" },
  { pattern: "^/delivery/" },
  { pattern: "^/mcp(?:[/?]|$)" },
  { pattern: "^/oauth/" },
  { pattern: "^/\\.well-known/" },
  { pattern: "^/llms\\.txt(?:\\?|$)" },
  { pattern: "^/llms-full\\.txt(?:\\?|$)" },
  { pattern: "^/robots\\.txt(?:\\?|$)" },
  { pattern: "^/sitemap\\.xml(?:\\?|$)" },
  { pattern: "^/rss\\.xml(?:\\?|$)" },
  { pattern: "^/healthz(?:\\?|$)" },
  { pattern: "^/readyz(?:\\?|$)" },
];

export default defineConfig(({ mode }) => {
  // OVERTCMS_API_URL comes from the shell or from .env / .env.local (see .env.example).
  // The browser never sees it: the dev and preview servers proxy the API planes to it,
  // exactly like nginx does in the production container.
  const env = loadEnv(mode, process.cwd(), "");
  const apiTarget = env.OVERTCMS_API_URL || "http://127.0.0.1:8080";

  const proxy = Object.fromEntries(
    proxyRules.map(({ pattern, ws }) => [
      pattern,
      {
        target: apiTarget,
        changeOrigin: false,
        secure: false,
        ws: Boolean(ws),
      },
    ]),
  );

  return {
    base: env.VITE_BASE_PATH || "/",
    plugins: [react()],
    build: {
      // Dedicated asset prefix prevents collisions with hosted Client `/assets/*` when Admin is mounted under `/admin`.
      assetsDir: "_overtcms_admin_assets",
    },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    server: {
      port: 5173,
      proxy,
    },
    preview: {
      port: 4173,
      proxy,
    },
    test: {
      environment: "jsdom",
      globals: true,
      setupFiles: ["./src/test/setup.ts"],
      css: false,
    },
  };
});
