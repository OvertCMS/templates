import type { APIRoute } from "astro";
import { docs } from "../lib/docs";
import { escapeHtml } from "../lib/inline";

/** Sitemap XML wired to OvertCMS Visibility `seo.allowIndexing` and `seo.sitemapEnabled`. */
export const GET: APIRoute = async ({ site, url }) => {
  const model = await docs();
  const vis = model.visibility;
  const origin = site?.origin ?? url.origin;

  const enabled = !vis || (vis.seo.allowIndexing && vis.seo.sitemapEnabled);
  const rows: { loc: string; lastmod?: string; priority?: string }[] = [];

  if (enabled) {
    rows.push({ loc: `${origin}/`, priority: "1.0" });
    for (const page of model.pages) {
      rows.push({ loc: `${origin}${page.href}`, lastmod: page.updatedAt, priority: "0.8" });
    }
    for (const spec of model.specs) {
      rows.push({ loc: `${origin}${spec.href}`, lastmod: spec.updatedAt, priority: "0.7" });
      for (const op of spec.index?.operations.values() ?? []) {
        rows.push({ loc: `${origin}${spec.href}/${op.slug}`, lastmod: spec.updatedAt, priority: "0.6" });
      }
    }
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...rows.map(
      (r) =>
        `  <url><loc>${escapeHtml(r.loc)}</loc>${r.lastmod ? `<lastmod>${escapeHtml(r.lastmod)}</lastmod>` : ""}${r.priority ? `<priority>${r.priority}</priority>` : ""}</url>`,
    ),
    "</urlset>",
    "",
  ].join("\n");

  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8" } });
};
