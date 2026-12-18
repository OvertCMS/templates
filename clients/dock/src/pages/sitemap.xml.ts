import type { APIRoute } from "astro";
import { escapeHtml } from "../lib/format";
import { type Alternate, models, siteOrigin } from "../lib/site";

/**
 * Sitemap of the pages this site builds: every visible page (hidden and noindex pages are left
 * out), project case studies and posts, honouring OvertCMS Visibility: indexing, the sitemap
 * switch, which models it lists, and each model's change frequency and priority. On a site with
 * several languages it lists every language's pages, each with `xhtml:link` alternates to its
 * translations and an `x-default` to the default language's.
 */
export const GET: APIRoute = async ({ site }) => {
  const all = await models();
  const { visibility: vis } = all.default;
  const origin = siteOrigin(site);
  const enabled = vis.allowIndexing && vis.sitemap;
  const rows: { loc: string; lastmod?: string; changefreq?: string; priority?: number; alternates: Alternate[] }[] = [];
  for (const locale of enabled ? all.locales : []) {
    const m = all.byLocale.get(locale)!;
    const { pages, posts, projects, i18n } = m;
    const here = (path: string) => (i18n.multilingual ? (i18n.alternates[path] ?? []) : []);
    const local = projects.filter((p) => p.hasPage && p.local);
    const latest = [...posts.map((p) => p.updatedAt), ...projects.map((p) => p.updatedAt)].filter(Boolean).sort().at(-1);
    for (const page of vis.lists("sitemap", "pages") ? pages.filter((p) => !p.seo.noindex) : []) {
      const lastmod = [latest, page.updatedAt].filter(Boolean).sort().at(-1);
      rows.push({ loc: `${origin}${page.path}`, lastmod, ...vis.sitemapHints("pages", page.corePath), alternates: here(page.path) });
    }
    for (const p of vis.lists("sitemap", "projects") ? local : []) {
      rows.push({ loc: `${origin}${p.path}`, lastmod: p.updatedAt, ...vis.sitemapHints("projects", p.corePath), alternates: here(p.path!) });
    }
    for (const post of vis.lists("sitemap", "posts") ? posts.filter((p) => !p.seo.noindex) : []) {
      rows.push({ loc: `${origin}${post.href}`, lastmod: post.updatedAt || post.date, ...vis.sitemapHints("posts", post.corePath), alternates: here(post.href) });
    }
  }
  const multilingual = all.locales.length > 1;
  const link = (hreflang: string, href: string) => `<xhtml:link rel="alternate" hreflang="${escapeHtml(hreflang)}" href="${escapeHtml(`${origin}${href}`)}"/>`;
  const links = (alternates: Alternate[]) => {
    if (alternates.length === 0) return "";
    const fallback = alternates.find((a) => a.locale === all.locales[0]);
    return alternates.map((a) => link(a.locale, a.href)).join("") + (fallback ? link("x-default", fallback.href) : "");
  };
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    multilingual
      ? '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">'
      : '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...rows.map(
      (r) =>
        `  <url><loc>${escapeHtml(r.loc)}</loc>${r.lastmod ? `<lastmod>${escapeHtml(r.lastmod)}</lastmod>` : ""}` +
        `${r.changefreq ? `<changefreq>${escapeHtml(r.changefreq)}</changefreq>` : ""}${r.priority !== undefined ? `<priority>${r.priority.toFixed(1)}</priority>` : ""}${links(r.alternates)}</url>`,
    ),
    "</urlset>",
    "",
  ].join("\n");
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8" } });
};
