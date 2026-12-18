import type { APIRoute } from "astro";
import { opening } from "../lib/llms";
import { type Block, type Experience, languageName, models, siteOrigin } from "../lib/site";

/**
 * llmstxt.org index, laid out as Core lays out its own: who this is (the Visibility summary and
 * custom Markdown), the home page's text and facts, experience by category, projects, milestones,
 * every post with a link to its Markdown twin, and the other pages. Experience, milestones and
 * facts are page content, so they follow the pages model; each model appears only while OvertCMS
 * Visibility lists it in llms.txt. It covers the default language; a site with several languages
 * lists the others under "Languages".
 */
export const GET: APIRoute = async ({ site }) => {
  const all = await models();
  const m = all.default;
  const { profile, visibility: vis } = m;
  const origin = siteOrigin(site);
  const text = (body: string) => new Response(body, { headers: { "content-type": "text/plain; charset=utf-8" } });

  if (!vis.aeo.llmsTxt) return text(`# ${profile.name}\n\n> llms.txt is turned off in this site's Visibility settings.\n`);

  const abs = (href: string) => (href.startsWith("/") ? `${origin}${href}` : href);
  const absLinks = (markdown: string) => markdown.replace(/\]\((\/[^)]*)\)/g, (_, p: string) => `](${abs(p)})`);
  const listsPages = vis.lists("llms", "pages");
  /** The title of the page that lists this kind of block first, else the first such block's heading. */
  const titleOf = (type: Block["type"], fallback: string) =>
    m.pages.find((page) => !page.isHome && page.blocks[0]?.type === type)?.title ??
    m.pages.flatMap((page) => page.blocks).find((b) => b.type === type && b.heading)?.heading ??
    fallback;

  const { lines, after } = opening(vis, profile.name, m.settings.description, origin);
  if (listsPages && !m.home?.seo.noindex) for (const b of m.home?.blocks ?? []) if (b.type === "text") lines.push(absLinks(b.markdown), "");
  const facts = !listsPages ? [] : [
    profile.location && `- Location: ${profile.location}`,
    profile.availability && m.settings.showAvailability && `- Availability: ${profile.availability.note}`,
    profile.email && `- Email: ${profile.email}`,
    profile.skills.length > 0 && `- Skills: ${profile.skills.join(", ")}`,
  ].filter(Boolean);
  if (facts.length) lines.push(...(facts as string[]), "");

  const experience = (title: string, items: Experience[]) => {
    if (!items.length) return;
    lines.push(`## ${title}`, "");
    for (const e of items) {
      const label = [e.role, e.organization].filter(Boolean).join(", ");
      lines.push(`- ${e.href ? `[${label}](${abs(e.href)})` : label}${e.dates ? ` (${e.dates})` : ""}`);
      if (e.summaryMarkdown) lines.push(`  ${e.summaryMarkdown.split(/\r?\n/).filter(Boolean)[0]}`);
    }
    lines.push("");
  };
  // Each category under the heading of the block that shows it ("Work Experience"), else its own title.
  const headings = new Map<string, string>();
  for (const b of m.pages.flatMap((page) => page.blocks)) {
    if (b.type !== "experience" || !b.heading) continue;
    for (const e of b.items) if (e.category && !headings.has(e.category.id)) headings.set(e.category.id, b.heading);
  }
  for (const category of listsPages ? m.categories.filter((c) => !c.hidden) : []) {
    experience(headings.get(category.id) ?? category.title, m.experiences.filter((e) => e.category === category));
  }

  if (m.projects.length && vis.lists("llms", "projects")) {
    lines.push(`## ${titleOf("projects", "Projects")}`, "");
    for (const p of m.projects) {
      const href = p.hasPage ? `${origin}/projects/${p.slug}.md` : p.href ? abs(p.href) : undefined;
      const stack = p.stack.length ? ` [${p.stack.join(", ")}]` : "";
      lines.push(`- ${href ? `[${p.title}](${href})` : p.title}: ${p.summary}${stack}`);
    }
    lines.push("");
  }

  const milestones = listsPages ? m.milestones.filter((ms) => !ms.category?.hidden) : [];
  if (milestones.length) {
    lines.push(`## ${titleOf("timeline", "Milestones")}`, "");
    for (const ms of milestones) {
      const first = ms.links[0];
      const label = first ? `[${ms.title}](${abs(first.href)})` : ms.title;
      const meta = [ms.category?.title, ms.dateLabel, ms.location].filter(Boolean).join(", ");
      lines.push(`- ${label} (${meta})${ms.description ? `: ${ms.description}` : ""}`);
    }
    lines.push("");
  }

  const posts = vis.lists("llms", "posts") ? m.posts.filter((post) => !post.seo.noindex) : [];
  if (posts.length) {
    lines.push(`## ${titleOf("posts", "Posts")}`, "");
    for (const post of posts) {
      lines.push(`- [${post.title}](${origin}${post.href}.md)${post.summary ? `: ${post.summary}` : ""}`);
    }
    lines.push("");
  }

  // The other pages; those that only list projects, milestones or posts are covered above.
  const pages = listsPages ? m.pages.filter((page) => !page.seo.noindex && !page.isHome && !["projects", "timeline", "posts"].includes(page.blocks[0]?.type ?? "")) : [];
  if (pages.length) lines.push("## Pages", "", ...pages.map((page) => `- [${page.title}](${origin}${page.path})${page.seo.description ? `: ${page.seo.description}` : ""}`), "");

  lines.push(...after);

  const languages = all.locales.slice(1).flatMap((locale) => {
    const home = m.i18n.homes[locale];
    return home ? [`- [${languageName(locale)}](${origin}${home}): this site in ${locale}`] : [];
  });
  if (languages.length) lines.push("## Languages", "", ...languages, "");

  const optional = [
    // The feed has its own line below, while Visibility has it turned on.
    ...m.socials.filter((s) => s.href !== "/rss.xml").map((s) => `- [${s.label}](${abs(s.href)})`),
    ...(vis.aeo.llmsFull ? [`- [Full content](${origin}/llms-full.txt): every page, case study and post in one file`] : []),
    ...(vis.rss.enabled ? [`- [RSS feed](${origin}/rss.xml): ${vis.rss.title || "the blog"}`] : []),
    ...(vis.allowIndexing && vis.sitemap ? [`- [Sitemap](${origin}/sitemap.xml)`] : []),
  ];
  if (optional.length) lines.push("## Optional", "", ...optional, "");
  return text(lines.join("\n"));
};
