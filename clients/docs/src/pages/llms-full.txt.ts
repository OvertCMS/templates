import type { APIRoute } from "astro";
import { docs, extractAeoCustomMarkdown, pageBody } from "../lib/docs";
import { siteConfig } from "../site.config";

/**
 * Full Markdown documentation digest for LLM context ingestion,
 * wired to OvertCMS Visibility AEO settings (`aeo.enabled`, `aeo.llmsFullEnabled`, `summary`, `customMarkdown`).
 */
export const GET: APIRoute = async ({ site, url }) => {
  const model = await docs();
  const vis = model.visibility;
  const origin = site?.origin ?? url.origin;
  const siteName = siteConfig.name;

  if (vis && (!vis.aeo.enabled || !vis.aeo.llmsFullEnabled)) {
    return new Response(`# ${siteName}\n\n> llms-full.txt is currently disabled in OvertCMS Visibility settings.\n`, {
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }

  const summary = vis?.aeo.summary?.trim() || vis?.seo.defaultDescription?.trim() || siteConfig.description;
  const customMd = extractAeoCustomMarkdown(model);

  const parts: string[] = [`# ${siteName}`];
  if (summary) parts.push(summary.split(/\r?\n/).map((l) => `> ${l}`).join("\n"));
  if (customMd) parts.push(customMd);

  for (const page of model.pages) {
    const body = pageBody(page.entry);
    const pageUrl = `${origin}${page.href}`;
    const section = [
      `---`,
      ``,
      `# ${page.title}`,
      `URL: ${pageUrl}`,
      page.summary ? `> ${page.summary}` : "",
      body.source.trim(),
    ]
      .filter((line) => line !== "")
      .join("\n\n");
    parts.push(section);
  }

  return new Response(`${parts.join("\n\n")}\n`, {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
};
