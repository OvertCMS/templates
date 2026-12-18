import { escapeHtml, parseDate } from "./format";
import { renderMarkdown } from "./markdown";
import type { Model } from "./model";

/**
 * RSS 2.0 feed of one language's posts with full content, honouring OvertCMS Visibility: the feed
 * switch, whether posts are in it, its title, description and number of items. /rss.xml for the
 * default language (src/pages/rss.xml.ts), /<locale>/rss.xml for the others
 * (src/pages/[locale]/rss.xml.ts).
 */
export async function rssFeed(model: Model, origin: string): Promise<Response> {
  const { posts, profile, settings, visibility: vis, i18n } = model;
  const enabled = vis.rss.enabled && vis.lists("rss", "posts");
  const items = enabled ? posts.slice(0, vis.cap("rss")) : [];

  const itemsXml = await Promise.all(
    items.map(async (post) => {
      const link = `${origin}${post.href}`;
      const date = parseDate(post.date);
      const { html } = await renderMarkdown(post.markdown, `${post.id}:${post.updatedAt}`);
      return [
        "    <item>",
        `      <title>${escapeHtml(post.title)}</title>`,
        `      <link>${escapeHtml(link)}</link>`,
        `      <guid isPermaLink="true">${escapeHtml(link)}</guid>`,
        date ? `      <pubDate>${date.toUTCString()}</pubDate>` : "",
        post.summary ? `      <description>${escapeHtml(post.summary)}</description>` : "",
        `      <content:encoded><![CDATA[${html.replaceAll("]]>", "]]]]><![CDATA[>")}]]></content:encoded>`,
        "    </item>",
      ]
        .filter(Boolean)
        .join("\n");
    }),
  );

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">',
    "  <channel>",
    `    <title>${escapeHtml(vis.rss.title || profile.name)}</title>`,
    `    <link>${escapeHtml(`${origin}${i18n.prefix || "/"}`)}</link>`,
    `    <description>${escapeHtml(vis.rss.description || settings.description)}</description>`,
    // Only a site with several languages says which one each feed is in.
    i18n.multilingual ? `    <language>${escapeHtml(i18n.locale)}</language>` : "",
    `    <atom:link href="${escapeHtml(`${origin}${i18n.prefix}/rss.xml`)}" rel="self" type="application/rss+xml" />`,
    ...itemsXml,
    "  </channel>",
    "</rss>",
    "",
  ]
    .filter((line, i, all) => line !== "" || i === all.length - 1)
    .join("\n");

  return new Response(xml, { headers: { "content-type": "application/rss+xml; charset=utf-8" } });
}
