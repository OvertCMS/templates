import type { PublicVisibility } from "./delivery";

/**
 * Search and AI visibility (SEO and AEO), as OvertCMS Core sets it.
 *
 * Core owns every site-wide setting: the title template, the default description and share image,
 * indexing, robots.txt rules and AI crawler policy, the sitemap, the RSS feed, llms.txt and
 * llms-full.txt, the identity behind the JSON-LD, and which content models each of those files
 * lists. Editors change them in Visibility; nothing here duplicates them in Site settings. The site
 * adds only what Core cannot know: which pages it actually builds (hidden pages, project case
 * studies, the home page at `/`), the Markdown twins and the full text of every post.
 *
 * Where the settings come from:
 *  - built from Core: `GET /delivery/v1/visibility`, plus Core's own robots.txt, sitemap.xml,
 *    rss.xml, llms.txt and llms-full.txt for what that endpoint leaves out (the feed's title and
 *    description, the custom Markdown for language models, which models each file lists, and its
 *    caps). An entry is matched to Core's files by its Core address (`publicUrl`, from the post
 *    type's `urlTemplate`);
 *  - seed preview: the `site` record in `schema/seed.ndjson`, resolved exactly as Core resolves it
 *    once the seed is imported (an omitted switch is off, as it is after an import);
 *  - neither: Core's defaults.
 *
 * Pure: no fetching and no file system.
 */

/** A file Core generates from the Visibility settings that lists content. */
export type VisibilityFile = "sitemap" | "rss" | "llms" | "llmsFull";

/** One content model's row in Visibility › Models. Empty fields follow Core's defaults. */
export interface ModelVisibility {
  includeInSitemap?: boolean;
  changeFreq?: string;
  priority?: number;
  includeInRss?: boolean;
  summaryField?: string;
  bodyField?: string;
  includeInLlmsTxt?: boolean;
  includeInLlmsFull?: boolean;
}

/** Core's Visibility settings: the `visibility` of the `site` record in `schema/seed.ndjson`. */
export interface VisibilitySettings {
  seo?: {
    allowIndexing?: boolean;
    titleTemplate?: string;
    defaultDescription?: string;
    defaultOgImageAssetId?: string;
    twitterHandle?: string;
    robots?: { includeSitemapDirective?: boolean; disallowPaths?: string[]; customRules?: string };
    sitemap?: { enabled?: boolean; defaultChangeFreq?: string; defaultPriority?: number };
    rss?: { enabled?: boolean; title?: string; description?: string; maxItems?: number };
  };
  aeo?: {
    enabled?: boolean;
    summary?: string;
    customMarkdown?: string;
    llmsTxtEnabled?: boolean;
    llmsFullEnabled?: boolean;
    maxFullEntries?: number;
    crawlerPolicy?: string;
    customBotRules?: Record<string, string>;
    entity?: { type?: string; name?: string; logoAssetId?: string; sameAs?: string[] };
  };
  models?: Record<string, ModelVisibility>;
}

/** Core's own generated files, as text; null when Core answered with an error (a file turned off). */
export interface CoreFiles {
  robots?: string | null;
  sitemap?: string | null;
  rss?: string | null;
  llms?: string | null;
  llmsFull?: string | null;
}

/** Whether a post type has a `urlTemplate` and is a collection: Core's defaults depend on both. */
export interface Routable {
  url: boolean;
  collection: boolean;
}

/** Everything a content source knows about Visibility. `resolveVisibility` turns it into `Visibility`. */
export interface VisibilitySource {
  /** `GET /delivery/v1/visibility`, when the site builds from Core. */
  public?: PublicVisibility | null;
  /** Core's generated files, when the site builds from Core. */
  files?: CoreFiles;
  /** The seed's `site` record settings, in seed preview. */
  settings?: VisibilitySettings | null;
  /** Each post type of `schema/schema.json`, in seed preview. */
  routable?: Record<string, Routable>;
}

/** A content entry as Core addresses it. */
export interface Addressed {
  postType: string;
  /** Core's address of the entry, from its post type's `urlTemplate`; empty when it has none. */
  publicUrl?: string;
}

export interface SitemapHints {
  changefreq?: string;
  priority?: number;
}

/** The site's Visibility, resolved once per build. */
export interface Visibility {
  /** Core's settings, the seed's `site` record, or Core's defaults when there is neither. */
  from: "core" | "seed" | "defaults";
  allowIndexing: boolean;
  /** Page title pattern: `%s` (or `{{title}}`) stands for the page's own title. */
  titleTemplate?: string;
  /** Default meta description, for every page that has none of its own. */
  description?: string;
  /** Default share image (1200x630): the uploaded asset's copy in this build, or Core's address for it. */
  ogImage?: string;
  /** `twitter:site`, with the @. */
  twitterHandle?: string;
  /** Core's JSON-LD: the identity (a Person or an Organization) and, once the site has an address, its WebSite. */
  jsonLd: Record<string, unknown>[];
  /** robots.txt: Core's own, or written from the seed's settings exactly as Core writes it. */
  robotsTxt: string;
  sitemap: boolean;
  rss: { enabled: boolean; title?: string; description?: string };
  aeo: {
    llmsTxt: boolean;
    llmsFull: boolean;
    /** The llms.txt summary for answer engines. */
    summary?: string;
    /** Markdown written for language models: key facts, quick links. Links may be site paths. */
    customMarkdown?: string;
  };
  /** Whether `file` lists entries of `postType`. */
  lists(file: VisibilityFile, postType: string): boolean;
  /** How many entries `file` lists at most: the feed's and llms-full.txt's caps; Infinity otherwise. */
  cap(file: VisibilityFile): number;
  /** `<changefreq>` and `<priority>` for an entry in the sitemap. */
  sitemapHints(postType: string, publicUrl?: string): SitemapHints;
}

const CHANGE_FREQS = new Set(["always", "hourly", "daily", "weekly", "monthly", "yearly", "never"]);
const DEFAULT_RSS_MAX = 25;
const DEFAULT_LLMS_FULL_MAX = 50;

/** The AI crawlers Core writes rules for, in Core's order. */
const AI_CRAWLERS: { agent: string; role: "search" | "training" }[] = [
  { agent: "OAI-SearchBot", role: "search" },
  { agent: "PerplexityBot", role: "search" },
  { agent: "Claude-SearchBot", role: "search" },
  { agent: "GPTBot", role: "training" },
  { agent: "ClaudeBot", role: "training" },
  { agent: "Google-Extended", role: "training" },
  { agent: "CCBot", role: "training" },
  { agent: "Bytespider", role: "training" },
  { agent: "Applebot-Extended", role: "training" },
];

/* ------------------------------------------------------------------ settings, as Core holds them */

interface Normal {
  seo: {
    allowIndexing: boolean;
    titleTemplate: string;
    defaultDescription: string;
    defaultOgImageAssetId: string;
    twitterHandle: string;
    robots: { includeSitemapDirective: boolean; disallowPaths: string[]; customRules: string };
    sitemap: { enabled: boolean; defaultChangeFreq: string; defaultPriority: number };
    rss: { enabled: boolean; title: string; description: string; maxItems: number };
  };
  aeo: {
    enabled: boolean;
    summary: string;
    customMarkdown: string;
    llmsTxtEnabled: boolean;
    llmsFullEnabled: boolean;
    maxFullEntries: number;
    crawlerPolicy: string;
    customBotRules: Record<string, string>;
    entity: { type: string; name: string; logoAssetId: string; sameAs: string[] };
  };
  models: Record<string, ModelVisibility>;
}

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/**
 * The settings as Core stores them after importing them: an omitted switch is off, and empty
 * enums and limits take Core's defaults (Core's `VisibilitySettings.Normalize`).
 */
function normalize(raw: VisibilitySettings | null | undefined): Normal {
  const seo = raw?.seo ?? {};
  const aeo = raw?.aeo ?? {};
  const freq = text(seo.sitemap?.defaultChangeFreq).toLowerCase();
  const priority = seo.sitemap?.defaultPriority;
  const policy = text(aeo.crawlerPolicy).toLowerCase();
  return {
    seo: {
      allowIndexing: seo.allowIndexing === true,
      titleTemplate: text(seo.titleTemplate),
      defaultDescription: text(seo.defaultDescription),
      defaultOgImageAssetId: text(seo.defaultOgImageAssetId),
      twitterHandle: text(seo.twitterHandle),
      robots: {
        includeSitemapDirective: seo.robots?.includeSitemapDirective === true,
        disallowPaths: (seo.robots?.disallowPaths ?? []).map(text).filter((p) => p.startsWith("/")),
        customRules: text(seo.robots?.customRules),
      },
      sitemap: {
        enabled: seo.sitemap?.enabled === true,
        defaultChangeFreq: CHANGE_FREQS.has(freq) ? freq : "weekly",
        defaultPriority: typeof priority === "number" && priority >= 0 && priority <= 1 ? priority : 0.5,
      },
      rss: {
        enabled: seo.rss?.enabled === true,
        title: text(seo.rss?.title),
        description: text(seo.rss?.description),
        maxItems: (seo.rss?.maxItems ?? 0) > 0 ? seo.rss!.maxItems! : DEFAULT_RSS_MAX,
      },
    },
    aeo: {
      enabled: aeo.enabled === true,
      summary: text(aeo.summary),
      customMarkdown: text(aeo.customMarkdown),
      llmsTxtEnabled: aeo.llmsTxtEnabled === true,
      llmsFullEnabled: aeo.llmsFullEnabled === true,
      maxFullEntries: (aeo.maxFullEntries ?? 0) > 0 ? aeo.maxFullEntries! : DEFAULT_LLMS_FULL_MAX,
      crawlerPolicy: ["allow_all", "search_only", "block_all", "custom"].includes(policy) ? policy : "allow_all",
      customBotRules: aeo.customBotRules ?? {},
      entity: {
        type: aeo.entity?.type === "Person" ? "Person" : "Organization",
        name: text(aeo.entity?.name),
        logoAssetId: text(aeo.entity?.logoAssetId),
        sameAs: (aeo.entity?.sameAs ?? []).map(text).filter((u) => /^https?:\/\/[^/\s]/i.test(u)),
      },
    },
    models: raw?.models ?? {},
  };
}

/** Core's defaults for a site whose Visibility was never saved (Core's `DefaultVisibilitySettings`). */
const DEFAULTS: VisibilitySettings = {
  seo: {
    allowIndexing: true,
    robots: { includeSitemapDirective: true, disallowPaths: [] },
    sitemap: { enabled: true, defaultChangeFreq: "weekly", defaultPriority: 0.5 },
    rss: { enabled: true, maxItems: DEFAULT_RSS_MAX },
  },
  aeo: { enabled: true, llmsTxtEnabled: true, llmsFullEnabled: true, maxFullEntries: DEFAULT_LLMS_FULL_MAX, crawlerPolicy: "allow_all" },
};

/** One model's effective settings, worked out as Core does (`resolveModelVisibility`). */
function effective(s: Normal, slug: string, routable: Routable) {
  const o = s.models[slug] ?? {};
  const freq = text(o.changeFreq).toLowerCase();
  return {
    sitemap: o.includeInSitemap ?? routable.url,
    changefreq: CHANGE_FREQS.has(freq) ? freq : s.seo.sitemap.defaultChangeFreq,
    priority: typeof o.priority === "number" ? o.priority : s.seo.sitemap.defaultPriority,
    rss: o.includeInRss !== undefined ? o.includeInRss && routable.collection : routable.collection && routable.url,
    llms: o.includeInLlmsTxt ?? routable.url,
    llmsFull: o.includeInLlmsFull ?? routable.url,
  };
}

/** robots.txt as Core writes it (`RenderRobotsTxt`). Its Sitemap line is a path; robots.txt.ts makes it absolute. */
function writeRobots(s: Normal): string {
  if (!s.seo.allowIndexing) return "# Indexing disabled in OvertCMS Visibility settings\nUser-agent: *\nDisallow: /\n";
  const disallow = s.seo.robots.disallowPaths.map((p) => `Disallow: ${p}\n`).join("");
  let out = `User-agent: *\nAllow: /\n${disallow}`;
  if (s.aeo.crawlerPolicy === "search_only") {
    out += "\n# AI Search & Citation Crawlers (Allowed)\n";
    for (const c of AI_CRAWLERS) if (c.role === "search") out += `User-agent: ${c.agent}\nAllow: /\n${disallow}\n`;
    out += "# AI Model Training Crawlers (Disallowed)\n";
    for (const c of AI_CRAWLERS) if (c.role === "training") out += `User-agent: ${c.agent}\nDisallow: /\n\n`;
  } else if (s.aeo.crawlerPolicy === "block_all") {
    out += "\n# AI Crawlers (Disallowed)\n";
    for (const c of AI_CRAWLERS) out += `User-agent: ${c.agent}\nDisallow: /\n\n`;
  } else if (s.aeo.crawlerPolicy === "custom") {
    const bots = Object.keys(s.aeo.customBotRules)
      .map((b) => b.trim())
      .filter((b) => b && !/\s/.test(b))
      .sort();
    if (bots.length) out += "\n# Custom AI Crawler Rules\n";
    for (const bot of bots) {
      out += text(s.aeo.customBotRules[bot]).toLowerCase() === "disallow" ? `User-agent: ${bot}\nDisallow: /\n\n` : `User-agent: ${bot}\nAllow: /\n${disallow}\n`;
    }
  }
  if (s.seo.robots.customRules) out += `\n${s.seo.robots.customRules.replaceAll("\r\n", "\n")}\n`;
  if (s.seo.sitemap.enabled && s.seo.robots.includeSitemapDirective) out += "\nSitemap: /sitemap.xml\n";
  return out;
}

/* ------------------------------------------------------------------ reading Core's files */

const MEDIA_PATH = /\/delivery\/v1\/media\/([A-Za-z0-9_-]+)(?=$|[/?#])/;

/** The asset id of an address Core serves an upload at (`/delivery/v1/media/<id>`), if it is one. */
export function coreMediaId(url: unknown): string | undefined {
  return typeof url === "string" ? MEDIA_PATH.exec(url)?.[1] : undefined;
}

/** Every upload the public Visibility refers to (the default share image, the identity's logo), to copy into the build. */
export function visibilityMediaIds(pub: PublicVisibility | null | undefined): string[] {
  if (!pub) return [];
  const urls = [pub.seo.defaultOgImageUrl, ...(pub.jsonLd ?? []).flatMap((b) => [b.logo, b.image])];
  return [...new Set(urls.map(coreMediaId).filter((id): id is string => Boolean(id)))];
}

/** The path of an address, written the same way on both sides of a comparison. */
export function addressPath(url: string | undefined): string | undefined {
  if (!url?.trim()) return undefined;
  try {
    const path = decodeURI(new URL(url.trim(), "http://site.invalid").pathname);
    return path.length > 1 ? path.replace(/\/+$/, "") : path;
  } catch {
    return undefined;
  }
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function unxml(value: string): string {
  return value
    .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, e: string) => {
      if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? whole;
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
    })
    .trim();
}

function tag(xml: string, name: string): string | undefined {
  const hit = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(xml);
  return hit ? unxml(hit[1]!) : undefined;
}

/** sitemap.xml: each listed address with its `<changefreq>` and `<priority>`. */
function readSitemap(xml: string): Map<string, SitemapHints> {
  const out = new Map<string, SitemapHints>();
  for (const [, row] of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const path = addressPath(tag(row!, "loc"));
    if (!path) continue;
    const priority = Number.parseFloat(tag(row!, "priority") ?? "");
    out.set(path, { changefreq: tag(row!, "changefreq") || undefined, priority: Number.isFinite(priority) ? priority : undefined });
  }
  return out;
}

/** rss.xml: the channel's title and description, and the address of every item. */
function readFeed(xml: string): { title?: string; description?: string; links: string[] } {
  const head = xml.split(/<item[\s>]/)[0] ?? "";
  const channel = head.slice(Math.max(0, head.indexOf("<channel")));
  const links = [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/g)].map(([item]) => tag(item, "link") ?? "").filter(Boolean);
  return { title: tag(channel, "title"), description: tag(channel, "description"), links };
}

/** llms.txt: the address of every listed link. */
function readIndex(md: string): string[] {
  return [...md.matchAll(/^\s*- \[(?:\\.|[^\]\\])*\]\(([^)\s]+)\)/gm)].map(([, url]) => url!);
}

/** llms-full.txt: the address of every entry, how many entries it has, and the custom Markdown between the summary and the first entry. */
function readFull(md: string): { links: string[]; count: number; custom?: string } {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const links = lines.flatMap((l) => (l.startsWith("- URL: ") ? [l.slice(7).trim()] : []));
  const count = lines.filter((l) => l.startsWith("- Collection: ")).length;
  let i = lines[0]?.startsWith("# ") ? 1 : 0;
  while (i < lines.length && !lines[i]!.trim()) i++;
  while (i < lines.length && lines[i]!.startsWith(">")) i++;
  const end = lines.indexOf("---", i);
  const block = end < 0 ? [] : lines.slice(i, end);
  const custom = block.some((l) => l.startsWith("- Collection: ")) ? undefined : block.join("\n").trim() || undefined;
  return { links, count, custom };
}

/**
 * The custom Markdown in Core's llms.txt, for when llms-full.txt (which holds it plainly) is off:
 * prose before the first section, and the sections that list none of the site's entries.
 */
function customFromIndex(md: string, entries: Set<string>): string | undefined {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  let i = lines[0]?.startsWith("# ") ? 1 : 0;
  while (i < lines.length && !lines[i]!.trim()) i++;
  while (i < lines.length && lines[i]!.startsWith(">")) i++;
  const parts: string[] = [];
  const first = lines.findIndex((l, n) => n >= i && l.startsWith("## "));
  const prose = lines.slice(i, first < 0 ? undefined : first).join("\n").trim();
  if (prose) parts.push(prose);
  if (first >= 0) {
    const sections = lines.slice(first).join("\n").split(/\n(?=## )/);
    for (const section of sections) {
      if (/^## Optional\s*$/m.test(section.split("\n")[0] ?? "")) continue;
      const listsEntries = readIndex(section).some((url) => entries.has(addressPath(url) ?? ""));
      if (!listsEntries) parts.push(section.trim());
    }
  }
  return parts.join("\n\n").trim() || undefined;
}

/* ------------------------------------------------------------------ resolving */

type Media = (assetId: string) => string | undefined;

/** Core's identity JSON-LD for settings that never went through Core (`GetPublicVisibility`, before the site has an address). */
function entityJsonLd(s: Normal, media: Media): Record<string, unknown>[] {
  const { entity } = s.aeo;
  const logo = entity.logoAssetId ? media(entity.logoAssetId) : undefined;
  return [
    {
      "@context": "https://schema.org",
      "@type": entity.type,
      ...(entity.name ? { name: entity.name } : {}),
      ...(logo ? { logo } : {}),
      ...(entity.sameAs.length ? { sameAs: entity.sameAs } : {}),
    },
  ];
}

function fromSettings(raw: VisibilitySettings | null | undefined, routable: Record<string, Routable>, media: Media, from: "seed" | "defaults"): Visibility {
  const s = normalize(raw);
  const of = (postType: string) => effective(s, postType, routable[postType] ?? { url: true, collection: true });
  const enabled: Record<VisibilityFile, boolean> = {
    sitemap: s.seo.sitemap.enabled,
    rss: s.seo.rss.enabled,
    llms: s.aeo.enabled && s.aeo.llmsTxtEnabled,
    llmsFull: s.aeo.enabled && s.aeo.llmsFullEnabled,
  };
  return {
    from,
    allowIndexing: s.seo.allowIndexing,
    titleTemplate: s.seo.titleTemplate || undefined,
    description: s.seo.defaultDescription || undefined,
    ogImage: s.seo.defaultOgImageAssetId ? media(s.seo.defaultOgImageAssetId) : undefined,
    twitterHandle: s.seo.twitterHandle || undefined,
    jsonLd: entityJsonLd(s, media),
    robotsTxt: writeRobots(s),
    sitemap: enabled.sitemap,
    rss: { enabled: enabled.rss, title: s.seo.rss.title || undefined, description: s.seo.rss.description || undefined },
    aeo: { llmsTxt: enabled.llms, llmsFull: enabled.llmsFull, summary: s.aeo.summary || undefined, customMarkdown: s.aeo.customMarkdown || undefined },
    lists: (file, postType) => enabled[file] && of(postType)[file],
    cap: (file) => (file === "rss" ? s.seo.rss.maxItems : file === "llmsFull" ? s.aeo.maxFullEntries : Infinity),
    sitemapHints: (postType) => {
      const e = of(postType);
      return { changefreq: e.changefreq, priority: e.priority };
    },
  };
}

function fromCore(pub: PublicVisibility, files: CoreFiles, entries: Addressed[], media: Media): Visibility {
  // Every entry's Core address, by post type, to tell which models each of Core's files lists.
  const owned = new Map<string, Set<string>>();
  const everyEntry = new Set<string>();
  for (const e of entries) {
    const path = addressPath(e.publicUrl);
    if (!path) continue;
    if (!owned.has(e.postType)) owned.set(e.postType, new Set());
    owned.get(e.postType)!.add(path);
    everyEntry.add(path);
  }
  const sitemap = files.sitemap ? readSitemap(files.sitemap) : null;
  const feed = files.rss ? readFeed(files.rss) : null;
  const index = files.llms ? readIndex(files.llms) : null;
  const full = files.llmsFull ? readFull(files.llmsFull) : null;
  const paths = (urls: string[]) => new Set(urls.map(addressPath).filter((p): p is string => Boolean(p)));
  const listed: Record<VisibilityFile, Set<string> | null> = {
    sitemap: sitemap ? new Set(sitemap.keys()) : null,
    rss: feed ? paths(feed.links) : null,
    llms: index ? paths(index) : null,
    llmsFull: full ? paths(full.links) : null,
  };
  const enabled: Record<VisibilityFile, boolean> = {
    sitemap: pub.seo.sitemapEnabled,
    rss: pub.seo.rssEnabled,
    llms: pub.aeo.enabled && pub.aeo.llmsTxtEnabled,
    llmsFull: pub.aeo.enabled && pub.aeo.llmsFullEnabled,
  };
  const lists = (file: VisibilityFile, postType: string) => {
    if (!enabled[file]) return false;
    const inFile = listed[file];
    const own = owned.get(postType);
    // Core's file could not be read, or Core has no address for these entries: Core's default (listed) stands.
    if (!inFile || !own?.size) return true;
    for (const path of own) if (inFile.has(path)) return true;
    return false;
  };

  // Core writes the site's name when the feed has no title of its own, and the default description
  // (or "Latest updates from <name>") when it has no description: those are fallbacks, not settings.
  const siteName = text(pub.site?.name);
  const feedTitle = feed?.title && feed.title !== siteName ? feed.title : undefined;
  const defaultDescription = text(pub.seo.defaultDescription);
  const feedDescription = feed?.description && feed.description !== defaultDescription && feed.description !== `Latest updates from ${siteName}` ? feed.description : undefined;

  const local = (url: string | undefined) => {
    const id = coreMediaId(url);
    return (id && media(id)) || url || undefined;
  };
  const jsonLd = (pub.jsonLd ?? []).map((block) => {
    const copy = { ...block };
    for (const key of ["logo", "image"]) if (typeof copy[key] === "string") copy[key] = local(copy[key] as string);
    return copy;
  });

  // Without Core's robots.txt, the same rules from what the public settings say (Core's other defaults).
  const robots =
    files.robots?.trim() ||
    writeRobots(
      normalize({
        seo: { ...DEFAULTS.seo, allowIndexing: pub.seo.allowIndexing, sitemap: { enabled: pub.seo.sitemapEnabled } },
        aeo: { crawlerPolicy: pub.aeo.crawlerPolicy },
      }),
    );

  return {
    from: "core",
    allowIndexing: pub.seo.allowIndexing,
    titleTemplate: text(pub.seo.titleTemplate) || undefined,
    description: defaultDescription || undefined,
    ogImage: local(text(pub.seo.defaultOgImageUrl) || undefined),
    twitterHandle: text(pub.seo.twitterHandle) || undefined,
    jsonLd,
    robotsTxt: robots.endsWith("\n") ? robots : `${robots}\n`,
    sitemap: enabled.sitemap,
    rss: { enabled: enabled.rss, title: feedTitle, description: feedDescription },
    aeo: {
      llmsTxt: enabled.llms,
      llmsFull: enabled.llmsFull,
      summary: text(pub.aeo.summary) || undefined,
      customMarkdown: full?.custom ?? (files.llms ? customFromIndex(files.llms, everyEntry) : undefined),
    },
    lists,
    cap: (file) => (file === "rss" ? (feed ? feed.links.length : DEFAULT_RSS_MAX) : file === "llmsFull" ? (full ? full.count : DEFAULT_LLMS_FULL_MAX) : Infinity),
    sitemapHints: (postType, publicUrl) => {
      if (!sitemap) return {};
      const path = addressPath(publicUrl);
      const own = path ? sitemap.get(path) : undefined;
      if (own) return own;
      // An entry Core does not list itself (the home page under another address): its model's.
      for (const p of owned.get(postType) ?? []) if (sitemap.has(p)) return sitemap.get(p)!;
      return {};
    },
  };
}

/**
 * The site's Visibility from what its content source knows. `entries` are every routable entry as
 * Core addresses them (hidden ones too): they tell which models Core's files list. `media` gives
 * the build's copy of an uploaded asset.
 */
export function resolveVisibility(source: VisibilitySource | null | undefined, entries: Addressed[], media: Media = () => undefined): Visibility {
  if (source?.public) return fromCore(source.public, source.files ?? {}, entries, media);
  if (source?.settings) return fromSettings(source.settings, source.routable ?? {}, media, "seed");
  return fromSettings(DEFAULTS, source?.routable ?? {}, media, "defaults");
}

/* ------------------------------------------------------------------ helpers for pages and files */

const PLACEHOLDER = /%s|\{\{\s*title\s*\}\}/;

/** A page's `<title>`: the title template with the page's title in it, else "Title · Name". */
export function titleOf(vis: Visibility, pageTitle: string, name: string): string {
  const template = vis.titleTemplate?.trim();
  return template && PLACEHOLDER.test(template) ? template.replace(PLACEHOLDER, () => pageTitle) : `${pageTitle} · ${name}`;
}

/** True when Markdown has a heading line: llms.txt then puts it after the site's sections, as Core does. */
export function hasHeading(markdown: string): boolean {
  return /^[ \t]*#/m.test(markdown);
}

/** Markdown with its site-path links (`](/writing)`) made absolute, for files read away from the site. */
export function absoluteLinks(markdown: string, origin: string): string {
  return markdown.replace(/\]\((\/[^)\s]*)\)/g, (_, path: string) => `](${origin}${path})`);
}

export interface Identity {
  /** The site's origin, without a trailing slash. */
  origin: string;
  /** The name to use when Core's identity has none. */
  name: string;
  description?: string;
  /** What the site knows about the person (job title, email, portrait...), added where Core's Person leaves them out. */
  person?: Record<string, unknown>;
  /** Addresses the site links to, used when Core's identity lists no profiles (`sameAs`) of its own. */
  sameAs?: string[];
}

/**
 * The site-wide JSON-LD: Core's identity (Person or Organization) and WebSite, at this site's
 * address, with what the site knows about the person filled in, then any other blocks Core sends.
 */
export function siteJsonLd(vis: Visibility, me: Identity): Record<string, unknown>[] {
  const url = `${me.origin}/`;
  const absolute = (value: unknown) => (typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? `${me.origin}${value}` : value);
  const blocks = vis.jsonLd.map((b) => ({ ...b }));
  const isIdentity = (b: Record<string, unknown>) => b["@type"] === "Person" || b["@type"] === "Organization";
  let identity = blocks.find(isIdentity);
  if (!identity) {
    identity = { "@context": "https://schema.org", "@type": "Person" };
    blocks.unshift(identity);
  }
  identity.name = text(identity.name) || me.name;
  identity.url = url;
  if (identity["@type"] === "Person") {
    // schema.org gives a Person an image, not a logo.
    if (identity.logo && !identity.image) identity.image = identity.logo;
    delete identity.logo;
    for (const [key, value] of Object.entries(me.person ?? {})) if (identity[key] === undefined && value !== undefined) identity[key] = value;
  }
  for (const key of ["logo", "image"]) if (identity[key] !== undefined) identity[key] = absolute(identity[key]);
  // The profiles set in Visibility say who this is; the site's own links stand in only when there are none.
  if (!(Array.isArray(identity.sameAs) && identity.sameAs.length) && me.sameAs?.length) identity.sameAs = [...new Set(me.sameAs)];
  let website = blocks.find((b) => b["@type"] === "WebSite");
  if (!website) {
    website = { "@context": "https://schema.org", "@type": "WebSite", name: me.name };
    blocks.splice(blocks.indexOf(identity) + 1, 0, website);
  }
  website.url = url;
  if (!website.description && me.description) website.description = me.description;
  return blocks;
}
