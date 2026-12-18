import type { Block, Page } from "./model";
import { absoluteLinks, hasHeading, type Visibility } from "./visibility";

/**
 * Markdown for language models, shared by llms.txt and llms-full.txt. Both follow Core's layout: a
 * title, the summary as a blockquote, the custom Markdown from OvertCMS Visibility (prose before the
 * first section, headed Markdown after the site's own), then the content of every model Visibility
 * lets that file list.
 */

/** The opening lines: the name, the summary and the custom Markdown that has no headings. */
export function opening(vis: Visibility, name: string, description: string, origin: string, title = name): { lines: string[]; after: string[] } {
  const summary = vis.aeo.summary || description;
  const lines = [`# ${title}`, ""];
  if (summary) lines.push(...summary.split(/\r?\n/).map((l) => `> ${l}`), "");
  const custom = vis.aeo.customMarkdown ? absoluteLinks(vis.aeo.customMarkdown, origin) : "";
  if (custom && !hasHeading(custom)) return { lines: [...lines, custom, ""], after: [] };
  return { lines, after: custom ? [custom, ""] : [] };
}

/** One entry of llms-full.txt, in Core's shape: title, collection, address, date, body, rule. */
export function fullEntry(title: string, collection: string, url: string, published: string | undefined, body: string[]): string[] {
  const meta = [`- Collection: ${collection}`, `- URL: ${url}`, ...(published ? [`- Published: ${published}`] : [])];
  return [`## ${title}`, "", ...meta, "", ...body, "---", ""];
}

/**
 * A page's blocks as Markdown for llms-full.txt: its text, experience, skills, projects, milestones
 * and links, each under the block's heading. Posts, photos and the contact card are left out (posts
 * have their own entries).
 */
export function pageMarkdown(page: Page, origin: string): string[] {
  const abs = (href: string) => (href.startsWith("/") ? `${origin}${href}` : href);
  const lines: string[] = [];
  const heading = (b: Block) => {
    if (b.heading) lines.push(`### ${b.heading}`, "");
  };
  for (const b of page.blocks) {
    switch (b.type) {
      case "hero":
        if (b.text) lines.push(b.text, "");
        break;
      case "text":
        heading(b);
        lines.push(absoluteLinks(b.markdown, origin), "");
        break;
      case "experience":
        if (!b.items.length) break;
        heading(b);
        for (const e of b.items) {
          const label = [e.role, e.organization].filter(Boolean).join(", ");
          lines.push(`- ${e.href ? `[${label}](${abs(e.href)})` : label}${e.dates ? ` (${e.dates})` : ""}`);
          for (const line of (e.summaryMarkdown ?? "").split(/\r?\n/).filter((l) => l.trim())) lines.push(`  ${absoluteLinks(line.trim(), origin)}`);
        }
        lines.push("");
        break;
      case "skills":
        if (!b.skills.length) break;
        heading(b);
        lines.push(b.skills.join(", "), "");
        break;
      case "projects":
        if (!b.items.length) break;
        heading(b);
        for (const p of b.items) lines.push(`- ${p.href ? `[${p.title}](${abs(p.href)})` : p.title}${p.summary ? `: ${p.summary}` : ""}`);
        lines.push("");
        break;
      case "timeline":
        if (!b.items.length) break;
        heading(b);
        for (const ms of b.items) {
          const first = ms.links[0];
          const meta = [ms.category?.title, ms.dateLabel, ms.location].filter(Boolean).join(", ");
          lines.push(`- ${first ? `[${ms.title}](${abs(first.href)})` : ms.title}${meta ? ` (${meta})` : ""}${ms.description ? `: ${ms.description}` : ""}`);
        }
        lines.push("");
        break;
      case "links":
        if (!b.links.length) break;
        heading(b);
        for (const link of b.links) lines.push(`- [${link.label}](${abs(link.href)})${link.note ? `: ${link.note}` : ""}`);
        lines.push("");
        break;
      default:
        break;
    }
  }
  return lines;
}
