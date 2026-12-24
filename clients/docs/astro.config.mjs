// @ts-check
import { defineConfig } from "astro/config";
import { loadEnv } from "vite";
import tailwindcss from "@tailwindcss/vite";

/** @type {{ env: Record<string, string | undefined>; argv: string[]; cwd(): string }} */
const proc = /** @type {any} */ (globalThis).process;

// Make `.env` values visible to src/site.config.ts while Astro loads this file, so `site`
// (canonical URLs, sitemap, RSS) follows SITE_URL exactly like the rest of the build.
const mode = proc.argv.includes("dev") ? "development" : "production";
for (const [key, value] of Object.entries(loadEnv(mode, proc.cwd(), ""))) {
  if (proc.env[key] === undefined) proc.env[key] = value;
}
const { siteConfig } = await import("./src/site.config.ts");

// 100% static output, built from the OvertCMS Delivery API. Host it on any static host
// (Cloudflare Pages, Netlify, Vercel, S3, nginx) and rebuild on publish with an OvertCMS webhook.
export default defineConfig({
  site: siteConfig.url,
  base: proc.env.SITE_BASE || "/",
  output: "static",
  trailingSlash: "never",
  build: {
    format: "file",
  },
  prefetch: { prefetchAll: false, defaultStrategy: "hover" },
  devToolbar: { enabled: false },
  vite: {
    plugins: [tailwindcss()],
  },
});
