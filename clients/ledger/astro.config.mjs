// @ts-check
import { defineConfig } from "astro/config";
import { loadEnv } from "vite";

// `.env` values reach src/site.config.ts while Astro loads this file, so `site` (canonical URLs,
// sitemap, RSS) follows SITE_URL like the rest of the build.
const mode = process.argv.includes("dev") ? "development" : "production";
for (const [key, value] of Object.entries(loadEnv(mode, process.cwd(), ""))) process.env[key] ??= value;
const { siteConfig } = await import("./src/site.config.ts");

// A plain static site built from the OvertCMS Delivery API: host it anywhere and rebuild on publish
// with an OvertCMS webhook.
export default defineConfig({
  site: siteConfig.url,
  base: process.env.SITE_BASE || "/",
  output: "static",
  trailingSlash: "never",
  build: { format: "file" },
  prefetch: { prefetchAll: true, defaultStrategy: "hover" },
  devToolbar: { enabled: false },
});
