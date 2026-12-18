import type { APIRoute } from "astro";
import { blocksMarkdown, describedPages, opening } from "../lib/llms";
import { languageName, models, siteOrigin } from "../lib/site";

/**
 * llmstxt.org index, laid out as Core lays out its own: who this is (the Visibility summary and
 * custom Markdown), the home page's blocks in order (text as paragraphs, rows and links as lists),
 * the other pages, and every post with a link to its Markdown twin. Each model appears only while
 * OvertCMS Visibility lists it in llms.txt. It covers the default language; a site with several
 * languages lists the others under "Languages".
 */
export const GET: APIRoute = async ({ site }) => {
  const all = await models();
  const { profile, home, pages, archive, posts, visibility: vis, i18n } = all.default;
  const origin = siteOrigin(site);
  const text = (body: string) => new Response(body, { headers: { "content-type": "text/plain; charset=utf-8" } });

  if (!vis.aeo.llmsTxt) return text(`# ${profile.name}\n\n> llms.txt is turned off in this site's Visibility settings.\n`);

  const { lines, after } = opening(vis, profile.name, profile.description, origin);

  if (vis.lists("llms", "pages")) {
    if (home && !home.seo.noindex) lines.push(...blocksMarkdown(home.blocks, origin, 2));
    const others = describedPages(undefined, pages).filter((p) => p !== archive || !vis.lists("llms", "posts"));
    if (others.length) lines.push("## Pages", "", ...others.map((p) => `- [${p.title}](${origin}${p.href})${p.seo.description ? `: ${p.seo.description}` : ""}`), "");
  }

  const listed = vis.lists("llms", "posts") ? posts.filter((p) => !p.seo.noindex) : [];
  if (listed.length) {
    lines.push(`## ${archive?.title ?? "Writing"}`, "");
    if (archive) lines.push(`All posts, newest first: ${origin}${archive.href}`, "");
    for (const post of listed) lines.push(`- [${post.title}](${origin}${post.href}.md)${post.summary ? `: ${post.summary}` : ""}`);
    lines.push("");
  }

  lines.push(...after);

  const languages = all.locales.slice(1).flatMap((locale) => (i18n.homes[locale] ? [`- [${languageName(locale)}](${origin}${i18n.homes[locale]}): this site in ${locale}`] : []));
  if (languages.length) lines.push("## Languages", "", ...languages, "");

  const optional = [
    ...(vis.aeo.llmsFull ? [`- [Full content](${origin}/llms-full.txt): every page and post in one file`] : []),
    ...(vis.rss.enabled ? [`- [RSS feed](${origin}/rss.xml): ${vis.rss.title || "the writing"}`] : []),
    ...(vis.allowIndexing && vis.sitemap ? [`- [Sitemap](${origin}/sitemap.xml)`] : []),
  ];
  if (optional.length) lines.push("## Optional", "", ...optional, "");
  return text(lines.join("\n"));
};
