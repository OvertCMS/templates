import type { APIRoute } from "astro";
import { docs } from "../lib/docs";
import { escapeHtml } from "../lib/inline";
import { siteConfig } from "../site.config";

/** RSS 2.0 feed of published documentation pages, honoring OvertCMS Visibility `seo.rssEnabled`. */
export const GET: APIRoute = async ({ site, url }) => {
  const model = await docs();
  const vis = model.visibility;
  const origin = site?.origin ?? url.origin;
  const siteName = siteConfig.name;
  const feedDesc = vis?.seo.defaultDescription?.trim() || siteConfig.description || `Latest documentation updates from ${siteName}.`;

  const enabled = !vis || vis.seo.rssEnabled;
  const sorted = enabled
    ? [...model.pages]
        .sort((a, b) => (b.updatedAt ?? b.publishedAt ?? "").localeCompare(a.updatedAt ?? a.publishedAt ?? ""))
        .slice(0, 30)
    : [];

  const itemsXml = sorted.map((page) => {
    const link = `${origin}${page.href}`;
    const rawDate = page.publishedAt || page.updatedAt;
    const pubDate = rawDate && !Number.isNaN(Date.parse(rawDate)) ? new Date(rawDate).toUTCString() : undefined;
    return [
      "    <item>",
      `      <title>${escapeHtml(page.title)}</title>`,
      `      <link>${escapeHtml(link)}</link>`,
      `      <guid isPermaLink="true">${escapeHtml(link)}</guid>`,
      page.summary ? `      <description>${escapeHtml(page.summary)}</description>` : "",
      pubDate ? `      <pubDate>${escapeHtml(pubDate)}</pubDate>` : "",
      "    </item>",
    ]
      .filter(Boolean)
      .join("\n");
  });

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${escapeHtml(siteName)}</title>`,
    `    <link>${escapeHtml(origin)}</link>`,
    `    <description>${escapeHtml(feedDesc)}</description>`,
    `    <atom:link href="${escapeHtml(`${origin}/rss.xml`)}" rel="self" type="application/rss+xml" />`,
    ...itemsXml,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");

  return new Response(xml, {
    headers: { "content-type": "application/rss+xml; charset=utf-8" },
  });
};
