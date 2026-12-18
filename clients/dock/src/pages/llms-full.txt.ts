import type { APIRoute } from "astro";
import { fullEntry, opening, pageMarkdown } from "../lib/llms";
import { languageName, models, siteOrigin } from "../lib/site";

/**
 * Everything in one Markdown file, laid out as Core's llms-full.txt: the Visibility summary and
 * custom Markdown, then every page (its blocks), every project case study and every post in full,
 * each with its collection, address and date. Each model appears only while OvertCMS Visibility
 * lists it in llms-full.txt, and the file holds at most as many entries as Visibility allows. It
 * covers the default language; a site with several languages lists the others first.
 */
export const GET: APIRoute = async ({ site }) => {
  const all = await models();
  const { profile, pages, posts, projects, settings, visibility: vis, i18n } = all.default;
  const origin = siteOrigin(site);
  const text = (body: string) => new Response(body, { headers: { "content-type": "text/plain; charset=utf-8" } });

  if (!vis.aeo.llmsFull) return text(`# ${profile.name}\n\n> llms-full.txt is turned off in this site's Visibility settings.\n`);

  const { lines, after } = opening(vis, profile.name, settings.description, origin, `${profile.name}: full content`);
  lines.push(...after);
  const languages = all.locales.slice(1).flatMap((locale) => (i18n.homes[locale] ? [`- [${languageName(locale)}](${origin}${i18n.homes[locale]}): this site in ${locale}`] : []));
  if (languages.length) lines.push("## Languages", "", ...languages, "");
  lines.push("---", "");

  const entries: string[][] = [];
  if (vis.lists("llmsFull", "pages")) {
    for (const page of pages) {
      if (page.seo.noindex) continue;
      const body = pageMarkdown(page, origin);
      if (body.length) entries.push(fullEntry(page.isHome ? profile.name : page.title, "Pages", `${origin}${page.path}`, undefined, body));
    }
  }
  if (vis.lists("llmsFull", "projects")) {
    // Only projects with a case study have a page of their own.
    for (const p of projects.filter((p) => p.hasPage && p.path)) {
      const body = [...(p.dates ? [`Dates: ${p.dates}`, ""] : []), ...(p.stack.length ? [`Stack: ${p.stack.join(", ")}`, ""] : []), `> ${p.summary}`, "", (p.markdown ?? "").trim(), ""];
      entries.push(fullEntry(p.title, "Projects", `${origin}${p.path}`, undefined, body));
    }
  }
  if (vis.lists("llmsFull", "posts")) {
    for (const post of posts) {
      if (post.seo.noindex) continue;
      const body = [...(post.summary ? [`> ${post.summary}`, ""] : []), post.markdown.trim(), ""];
      entries.push(fullEntry(post.title, "Posts", `${origin}${post.href}`, post.hideDate ? undefined : post.date || undefined, body));
    }
  }
  for (const entry of entries.slice(0, vis.cap("llmsFull"))) lines.push(...entry);
  return text(lines.join("\n"));
};
