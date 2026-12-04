import { Memo } from "./cache";
import { TTL_SECONDS } from "./config";
import {
  delivery,
  refId,
  type Delivery,
  type EntryOf,
  type PublicVisibility,
  type Redirect,
  type Site,
} from "./delivery";
import { specIndex, type SpecIndex } from "./openapi";

/**
 * The docs content model, built from the three post types in `schema/schema.json`
 * (typed by `src/lib/cms.d.ts`) plus the OvertCMS Visibility Engine:
 *
 *   doc_sections  sidebar groups: title, description, order, tab, tab_label, tab_order
 *   doc_pages     pages: title, sidebar_title, path, summary, order, badge, featured,
 *                 seo_keywords, body_markdown, section -> doc_sections
 *   api_specs     OpenAPI references: title, summary, path, base_path, plane, tab, order, spec_json
 *
 * Plus `/delivery/v1/visibility`, `/delivery/v1/redirects`, `/robots.txt`, and `/delivery/v1/llms.txt`.
 */

export interface DocPage {
  id: string;
  slug: string;
  path: string;
  href: string;
  title: string;
  navTitle: string;
  summary?: string;
  order: number;
  badge?: string;
  featured: boolean;
  keywords?: string;
  sectionId?: string;
  updatedAt?: string;
  publishedAt?: string | null;
  entry: EntryOf<"doc_pages">;
}

export interface Section {
  id: string;
  slug: string;
  title: string;
  description?: string;
  order: number;
  tabKey: string;
  pages: DocPage[];
}

export interface ApiSpec {
  id: string;
  slug: string;
  path: string;
  href: string;
  title: string;
  summary?: string;
  order: number;
  plane?: string;
  basePath?: string;
  tabKey: string;
  updatedAt?: string;
  index: SpecIndex | null;
}

export interface Tab {
  key: string;
  label: string;
  order: number;
  href: string;
  sections: Section[];
  specs: ApiSpec[];
}

export interface DocsModel {
  site: Site | null;
  visibility: PublicVisibility | null;
  redirects: Redirect[];
  robotsTxt: string | null;
  cmsLlmsTxt: string | null;
  tabs: Tab[];
  /** Every page in reading order: tab, then section, then page. */
  pages: DocPage[];
  byPath: Map<string, DocPage>;
  bySlug: Map<string, DocPage>;
  specs: ApiSpec[];
  sectionById: Map<string, Section>;
  updatedAt?: string;
}

export const API_TAB_KEY = "api-reference";

export function cleanPath(path: string) {
  return path
    .trim()
    .replace(/[?#].*$/, "")
    .replace(/^\/+|\/+$/g, "")
    .replace(/\/{2,}/g, "/");
}

function titleCase(key: string) {
  return key
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join(" ");
}

function byOrder<T extends { order: number; title?: string }>(a: T, b: T) {
  return a.order - b.order || (a.title ?? "").localeCompare(b.title ?? "");
}

function nonEmpty(value: string | undefined): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

function finite(value: number | undefined): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function pageFromEntry(entry: EntryOf<"doc_pages">): DocPage {
  const d = entry.data;
  const title = nonEmpty(d.title) ?? entry.slug;
  const path = cleanPath(nonEmpty(d.path) ?? entry.slug);
  return {
    id: entry.id,
    slug: entry.slug,
    path,
    href: `/${path}`,
    title,
    navTitle: nonEmpty(d.sidebar_title) ?? title,
    summary: nonEmpty(d.summary),
    order: finite(d.order) ?? 1000,
    badge: nonEmpty(d.badge),
    featured: d.featured === true,
    keywords: nonEmpty(d.seo_keywords),
    sectionId: refId(d.section),
    updatedAt: entry.updatedAt,
    publishedAt: entry.publishedAt ?? null,
    entry,
  };
}

/** The page body. Markdown, unless an editor pasted HTML into it. */
export function pageBody(entry: EntryOf<"doc_pages">): { format: "markdown" | "html"; source: string } {
  const source = entry.data.body_markdown ?? "";
  return { format: /^\s*<(p|h[1-6]|div|ul|ol|section|article|figure|pre|table)[\s>]/i.test(source) ? "html" : "markdown", source };
}

const specMemo = new Memo<SpecIndex | null>(20);

function specFromEntry(entry: EntryOf<"api_specs">, tabKey: string): ApiSpec {
  const d = entry.data;
  const path = cleanPath(nonEmpty(d.path) ?? `${API_TAB_KEY}/${entry.slug}`);
  const index = specMemo.get(`${entry.id}:${entry.updatedAt ?? ""}`, () => specIndex(d.spec_json));
  return {
    id: entry.id,
    slug: entry.slug,
    path,
    href: `/${path}`,
    title: nonEmpty(d.title) ?? index?.title ?? entry.slug,
    summary: nonEmpty(d.summary),
    order: finite(d.order) ?? 1000,
    plane: nonEmpty(d.plane),
    basePath: nonEmpty(d.base_path),
    tabKey,
    updatedAt: entry.updatedAt,
    index,
  };
}

async function build(api: Delivery): Promise<DocsModel> {
  const [site, visibility, redirects, robotsTxt, cmsLlmsTxt, sectionEntries, pageEntries, specEntries] = await Promise.all([
    api.site().catch(() => null),
    api.visibility().catch(() => null),
    api.redirects().catch(() => []),
    api.textArtifact("/robots.txt").catch(() => null),
    api.textArtifact("/delivery/v1/llms.txt").catch(() => null),
    api.list("doc_sections", { sort: "tab_order" }),
    api.list("doc_pages", { expand: "section", sort: "order" }),
    api.list("api_specs", { sort: "order" }),
  ]);

  const tabs = new Map<string, Tab>();
  const ensureTab = (key: string, label?: string, order?: number) => {
    let tab = tabs.get(key);
    if (!tab) {
      tab = { key, label: label ?? titleCase(key), order: order ?? 1000, href: "/", sections: [], specs: [] };
      tabs.set(key, tab);
    }
    if (label && tab.label === titleCase(key)) tab.label = label;
    if (order !== undefined && order < tab.order) tab.order = order;
    return tab;
  };

  const sectionById = new Map<string, Section>();
  for (const entry of sectionEntries) {
    const d = entry.data;
    const tabKey = nonEmpty(d.tab) ?? "docs";
    const section: Section = {
      id: entry.id,
      slug: entry.slug,
      title: nonEmpty(d.title) ?? titleCase(entry.slug),
      description: nonEmpty(d.description),
      order: finite(d.order) ?? 1000,
      tabKey,
      pages: [],
    };
    sectionById.set(entry.id, section);
    sectionById.set(entry.slug, section);
    ensureTab(tabKey, nonEmpty(d.tab_label), finite(d.tab_order));
    ensureTab(tabKey).sections.push(section);
  }

  const pages = pageEntries.map(pageFromEntry);
  let orphans: Section | undefined;
  for (const page of pages) {
    const section = page.sectionId ? sectionById.get(page.sectionId) : undefined;
    if (section) {
      section.pages.push(page);
      continue;
    }
    if (!orphans) {
      const tab = [...tabs.values()].sort(byOrder)[0] ?? ensureTab("docs", "Docs", 1);
      orphans = { id: "_more", slug: "more", title: "More", order: 9999, tabKey: tab.key, pages: [] };
      tab.sections.push(orphans);
    }
    orphans.pages.push(page);
  }

  const apiTab = tabs.get(API_TAB_KEY) ?? [...tabs.values()].find((t) => /api/i.test(t.key)) ?? undefined;
  const specs = specEntries
    .map((entry) => {
      const key = nonEmpty(entry.data.tab) ?? apiTab?.key ?? API_TAB_KEY;
      return specFromEntry(entry, key);
    })
    .sort(byOrder);
  for (const spec of specs) ensureTab(spec.tabKey, spec.tabKey === API_TAB_KEY ? "API reference" : undefined).specs.push(spec);

  const orderedTabs = [...tabs.values()].sort(byOrder);
  const reading: DocPage[] = [];
  for (const tab of orderedTabs) {
    tab.sections.sort(byOrder);
    for (const section of tab.sections) {
      section.pages.sort(byOrder);
      reading.push(...section.pages);
    }
    tab.sections = tab.sections.filter((s) => s.pages.length > 0);
    tab.href = tab.sections[0]?.pages[0]?.href ?? tab.specs[0]?.href ?? "/";
  }

  const byPath = new Map<string, DocPage>();
  const bySlug = new Map<string, DocPage>();
  for (const page of reading) {
    if (!byPath.has(page.path)) byPath.set(page.path, page);
    bySlug.set(page.slug, page);
  }

  const updatedAt = [...pageEntries, ...specEntries]
    .map((e) => e.updatedAt ?? "")
    .sort()
    .at(-1);

  return {
    site,
    visibility,
    redirects,
    robotsTxt,
    cmsLlmsTxt,
    tabs: orderedTabs.filter((t) => t.sections.length || t.specs.length),
    pages: reading,
    byPath,
    bySlug,
    specs,
    sectionById,
    updatedAt: updatedAt || undefined,
  };
}

let cachedModel: { at: number; promise: Promise<DocsModel> } | null = null;

/** Shared docs model built once during static generation (and refreshed every TTL_SECONDS in `astro dev`). */
export function docs(): Promise<DocsModel> {
  const now = Date.now();
  if (!cachedModel || (import.meta.env.DEV && now - cachedModel.at > TTL_SECONDS * 1000)) {
    const promise = build(delivery()).catch((err) => {
      cachedModel = null;
      throw err;
    });
    cachedModel = { at: now, promise };
  }
  return cachedModel.promise;
}

/** Extracts any custom Markdown block placed in OvertCMS Visibility AEO `customMarkdown` from Core's `/delivery/v1/llms.txt`. */
export function extractAeoCustomMarkdown(model: DocsModel): string | undefined {
  const raw = model.cmsLlmsTxt;
  if (!raw) return undefined;
  // H2 sections Core generates itself (one per post type plural name, plus "Optional").
  const knownModelSections = new Set(["api specs", "doc pages", "doc sections", "optional"]);
  const lines = raw.split(/\r?\n/);

  // 1. Capture non-heading prose before the first H2 (if any).
  let i = 0;
  while (i < lines.length && (lines[i]!.startsWith("# ") || lines[i]!.startsWith("> ") || lines[i]!.trim() === "")) {
    i++;
  }
  const chunks: string[] = [];
  const intro: string[] = [];
  while (i < lines.length && !lines[i]!.startsWith("## ")) {
    intro.push(lines[i]!);
    i++;
  }
  if (intro.join("\n").trim()) chunks.push(intro.join("\n").trim());

  // 2. Capture any custom H2 sections authored in AEO `customMarkdown` (everything not generated from models/Optional).
  while (i < lines.length) {
    const heading = lines[i]!.slice(3).trim();
    const block: string[] = [lines[i]!];
    i++;
    while (i < lines.length && !lines[i]!.startsWith("## ")) {
      block.push(lines[i]!);
      i++;
    }
    if (!knownModelSections.has(heading.toLowerCase())) {
      chunks.push(block.join("\n").trim());
    }
  }

  const joined = chunks.join("\n\n").trim();
  return joined || undefined;
}

export function neighbours(model: DocsModel, page: DocPage) {
  const i = model.pages.findIndex((p) => p.id === page.id);
  return { prev: i > 0 ? model.pages[i - 1] : undefined, next: i >= 0 ? model.pages[i + 1] : undefined };
}

export function tabOf(model: DocsModel, key: string | undefined) {
  return model.tabs.find((t) => t.key === key) ?? model.tabs[0];
}

export function sectionOf(model: DocsModel, page: DocPage) {
  return page.sectionId ? model.sectionById.get(page.sectionId) : undefined;
}
