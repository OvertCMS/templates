import type { APIRoute } from "astro";
import GithubSlugger from "github-slugger";
import { docs, pageBody, sectionOf } from "../lib/docs";
import { markdownToText } from "../lib/inline";

/**
 * The search index, read by the search dialog. Pages carry their h2/h3 headings with the
 * same ids rehype-slug gives them, so results can open the matching section directly.
 */
export const GET: APIRoute = async () => {
  const model = await docs();
  const tabLabel = new Map(model.tabs.map((t) => [t.key, t.label]));

  const pages = model.pages.map((page) => {
    const body = pageBody(page.entry);
    const source = body.format === "html" ? body.source.replace(/<[^>]+>/g, " ") : body.source;
    const slugger = new GithubSlugger();
    const headings: [string, string][] = [];
    if (body.format === "markdown") {
      const withoutCode = source.replace(/```[\s\S]*?```/g, "");
      for (const match of withoutCode.matchAll(/^(#{1,3})\s+(.+?)\s*#*\s*$/gm)) {
        const text = markdownToText(match[2] ?? "");
        if (!text) continue;
        const id = slugger.slug(text);
        if ((match[1] ?? "").length >= 2) headings.push([text, id]);
      }
    }
    const section = sectionOf(model, page);
    return {
      t: page.title,
      n: page.navTitle,
      u: page.href,
      c: [section ? tabLabel.get(section.tabKey) : undefined, section?.title].filter(Boolean).join(" / "),
      d: page.summary ?? "",
      k: page.keywords ?? "",
      h: headings,
      x: markdownToText(source).slice(0, 6000),
      f: page.featured ? 1 : 0,
    };
  });

  const operations = model.specs.flatMap((spec) =>
    [...(spec.index?.operations.values() ?? [])].map((op) => ({
      t: op.summary,
      u: `${spec.href}/${op.slug}`,
      c: `${spec.title} / ${op.tag}`,
      m: op.method,
      p: op.path,
    })),
  );

  return new Response(JSON.stringify({ pages, operations }), {
    headers: { "content-type": "application/json; charset=utf-8" },
  });
};
