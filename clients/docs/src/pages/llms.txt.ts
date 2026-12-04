import type { APIRoute } from "astro";
import { docs, extractAeoCustomMarkdown } from "../lib/docs";
import { siteConfig } from "../site.config";

/**
 * llmstxt.org index wired directly to OvertCMS Visibility AEO settings
 * (summary, customMarkdown, llmsTxtEnabled, llmsFullEnabled) plus every page's `.md` URL.
 */
export const GET: APIRoute = async ({ site, url }) => {
  const model = await docs();
  const vis = model.visibility;
  const origin = site?.origin ?? url.origin;
  const siteName = siteConfig.name;

  if (vis && (!vis.aeo.enabled || !vis.aeo.llmsTxtEnabled)) {
    return new Response(`# ${siteName}\n\n> llms.txt is currently disabled in OvertCMS Visibility settings.\n`, {
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }

  const summary = vis?.aeo.summary?.trim() || vis?.seo.defaultDescription?.trim() || siteConfig.description;
  const customMd = extractAeoCustomMarkdown(model);

  const lines: string[] = [
    `# ${siteName}`,
    "",
    ...summary.split(/\r?\n/).map((l) => `> ${l}`),
    "",
  ];

  if (customMd) {
    lines.push(customMd, "");
  }

  for (const tab of model.tabs) {
    for (const section of tab.sections) {
      lines.push(`## ${tab.label}: ${section.title}`, "");
      for (const page of section.pages) {
        lines.push(`- [${page.title}](${origin}${page.href}.md)${page.summary ? `: ${page.summary}` : ""}`);
      }
      lines.push("");
    }
    if (tab.specs.length) {
      lines.push(`## ${tab.label}: OpenAPI`, "");
      for (const spec of tab.specs) {
        lines.push(`- [${spec.title}](${origin}${spec.href})${spec.summary ? `: ${spec.summary}` : ""}`);
      }
      lines.push("");
    }
  }

  lines.push("## Discovery & Feeds", "");
  if (!vis || (vis.aeo.enabled && vis.aeo.llmsFullEnabled)) {
    lines.push(`- [Full Documentation Digest (llms-full.txt)](${origin}/llms-full.txt)`);
  }
  if (!vis || vis.seo.sitemapEnabled) {
    lines.push(`- [Sitemap XML](${origin}/sitemap.xml)`);
  }
  if (!vis || vis.seo.rssEnabled) {
    lines.push(`- [RSS Feed](${origin}/rss.xml)`);
  }
  lines.push("");

  return new Response(lines.join("\n"), {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
};
