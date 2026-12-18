import type { Block, Page, Row } from "./model";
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

function rowLine(row: Row, abs: (href: string) => string, indent = ""): string {
  const label = [row.title, row.note].filter(Boolean).join(", ");
  const tail = row.metaLabel ?? row.meta;
  return `${indent}- ${row.href ? `[${label}](${abs(row.href)})` : label}${tail ? ` (${tail})` : ""}`;
}

/**
 * A page's blocks as Markdown: text as paragraphs, rows and links as lists under their group's
 * label at `level`. Lists of posts are left out: posts are listed on their own.
 */
export function blocksMarkdown(blocks: Block[], origin: string, level: number): string[] {
  const abs = (href: string) => (href.startsWith("/") ? `${origin}${href}` : href);
  const heading = "#".repeat(level);
  const lines: string[] = [];
  for (const block of blocks) {
    if (block.kind === "text") {
      if (block.label) lines.push(`${heading} ${block.label}`, "");
      lines.push(absoluteLinks(block.markdown, origin), "");
      continue;
    }
    if (block.kind === "image") {
      if (block.picture.alt) lines.push(`![${block.picture.alt}](${abs(block.picture.src)})`, "");
      continue;
    }
    if (block.kind !== "list" || block.source === "posts") continue;
    const { group } = block;
    if (group.label) lines.push(`${heading} ${group.label}`, "");
    if (block.description) lines.push(block.description, "");
    for (const row of group.rows) {
      lines.push(rowLine(row, abs));
      for (const child of row.children) lines.push(rowLine(child, abs, "  "));
    }
    lines.push("");
  }
  return lines;
}

/** One entry of llms-full.txt, in Core's shape: title, collection, address, date, body, rule. */
export function fullEntry(title: string, collection: string, url: string, published: string | undefined, body: string[]): string[] {
  const meta = [`- Collection: ${collection}`, `- URL: ${url}`, ...(published ? [`- Published: ${published}`] : [])];
  return [`## ${title}`, "", ...meta, "", ...body, "---", ""];
}

/** Pages to describe, in site order: the home page first; pages hidden from search engines are left out. */
export function describedPages(home: Page | undefined, pages: Page[]): Page[] {
  return [...(home ? [home] : []), ...pages].filter((p) => !p.seo.noindex);
}
