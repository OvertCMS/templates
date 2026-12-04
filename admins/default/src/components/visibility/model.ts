import type {
  AEOVisibilitySettings,
  AICrawlerInfo,
  AICrawlerPolicy,
  AICrawlerRule,
  ModelVisibilityOverview,
  ModelVisibilitySettings,
  SEOVisibilitySettings,
  SitemapChangeFreq,
  UpdateSiteVisibilityInput,
  VisibilityArtifact,
  VisibilityEndpoints,
  VisibilitySettings,
} from "@/api/types";

/**
 * Pure helpers for the Visibility page. Defaults mirror OvertCMS Core
 * (`domain.DefaultVisibilitySettings`, `resolveModelVisibility`) so the form can show
 * live "inherited" values before the draft is saved.
 */

export const CHANGE_FREQS: SitemapChangeFreq[] = ["always", "hourly", "daily", "weekly", "monthly", "yearly", "never"];

export const CHANGE_FREQ_LABEL: Record<SitemapChangeFreq, string> = {
  always: "Always",
  hourly: "Hourly",
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  yearly: "Yearly",
  never: "Never",
};

export const LIMITS = {
  titleTemplate: 200,
  defaultDescription: 500,
  customRulesBytes: 8 * 1024,
  summary: 1000,
  customMarkdownBytes: 32 * 1024,
  rssMaxItems: { min: 1, max: 100 },
  llmsMaxFull: { min: 1, max: 200 },
} as const;

const SUMMARY_PREFERRED = ["excerpt", "summary", "description", "subtitle", "lead", "tagline"];
const BODY_PREFERRED = ["body", "content", "article", "markdown", "html"];

export function defaultVisibilitySettings(): VisibilitySettings {
  return {
    seo: {
      allowIndexing: true,
      titleTemplate: "",
      defaultDescription: "",
      defaultOgImageAssetId: "",
      twitterHandle: "",
      robots: { includeSitemapDirective: true, disallowPaths: [], customRules: "" },
      sitemap: { enabled: true, defaultChangeFreq: "weekly", defaultPriority: 0.5 },
      rss: { enabled: true, title: "", description: "", maxItems: 25 },
    },
    aeo: {
      enabled: true,
      summary: "",
      customMarkdown: "",
      llmsTxtEnabled: true,
      llmsFullEnabled: true,
      maxFullEntries: 50,
      crawlerPolicy: "allow_all",
      customBotRules: {},
      entity: { type: "Organization", name: "", logoAssetId: "", sameAs: [] },
    },
    models: {},
  };
}

/** Fills any missing keys with Core's defaults and drops overrides for models that no longer exist. */
export function normalizeSettings(raw: Partial<VisibilitySettings> | undefined, knownSlugs?: Set<string>): VisibilitySettings {
  const d = defaultVisibilitySettings();
  const seo = { ...d.seo, ...(raw?.seo ?? {}) };
  const aeo = { ...d.aeo, ...(raw?.aeo ?? {}) };
  const models: Record<string, ModelVisibilitySettings> = {};
  for (const [slug, override] of Object.entries(raw?.models ?? {})) {
    if (knownSlugs && !knownSlugs.has(slug)) continue;
    const cleaned = cleanOverride(override ?? {});
    if (Object.keys(cleaned).length > 0) models[slug] = cleaned;
  }
  return {
    seo: {
      ...seo,
      robots: { ...d.seo.robots, ...(seo.robots ?? {}), disallowPaths: [...(seo.robots?.disallowPaths ?? [])] },
      sitemap: { ...d.seo.sitemap, ...(seo.sitemap ?? {}) },
      rss: { ...d.seo.rss, ...(seo.rss ?? {}) },
    },
    aeo: {
      ...aeo,
      customBotRules: { ...(aeo.customBotRules ?? {}) },
      entity: { ...d.aeo.entity, ...(aeo.entity ?? {}), sameAs: [...(aeo.entity?.sameAs ?? [])] },
    },
    models,
  };
}

function cleanOverride(o: ModelVisibilitySettings): ModelVisibilitySettings {
  const out: ModelVisibilitySettings = {};
  for (const [k, v] of Object.entries(o) as Array<[keyof ModelVisibilitySettings, unknown]>) {
    if (v === undefined || v === null || v === "") continue;
    (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

/** Deterministic JSON (sorted keys, undefined dropped) for dirty tracking. */
export function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      return Object.fromEntries(
        Object.entries(v as Record<string, unknown>)
          .filter(([, inner]) => inner !== undefined)
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
      );
    }
    return v;
  });
}

function cleanModels(models: Record<string, ModelVisibilitySettings>): Record<string, ModelVisibilitySettings> {
  const out: Record<string, ModelVisibilitySettings> = {};
  for (const [slug, override] of Object.entries(models)) {
    const cleaned = cleanOverride(override);
    if (Object.keys(cleaned).length > 0) out[slug] = cleaned;
  }
  return out;
}

// --- Per-card saves --------------------------------------------------------------------------

export type VisibilitySectionId =
  | "indexing"
  | "metadata"
  | "robots"
  | "sitemap"
  | "rss"
  | "aiVisibility"
  | "llms"
  | "crawlers"
  | "entity";

interface SectionSpec {
  /** Used in the "… saved" toast and error banner. */
  label: string;
  seo?: Array<keyof SEOVisibilitySettings>;
  aeo?: Array<keyof AEOVisibilitySettings>;
  /** Per-model override keys this card edits. */
  modelKeys?: Array<keyof ModelVisibilitySettings>;
}

/** Every visibility field belongs to exactly one settings card. */
export const SECTIONS: Record<VisibilitySectionId, SectionSpec> = {
  indexing: { label: "Search indexing", seo: ["allowIndexing"] },
  metadata: {
    label: "Metadata defaults",
    seo: ["titleTemplate", "defaultDescription", "defaultOgImageAssetId", "twitterHandle"],
  },
  robots: { label: "robots.txt", seo: ["robots"] },
  sitemap: { label: "Sitemap", seo: ["sitemap"], modelKeys: ["includeInSitemap", "changeFreq", "priority"] },
  rss: { label: "RSS feed", seo: ["rss"], modelKeys: ["includeInRss", "summaryField", "bodyField"] },
  aiVisibility: { label: "AI visibility", aeo: ["enabled", "summary", "customMarkdown"] },
  llms: {
    label: "llms.txt files",
    aeo: ["llmsTxtEnabled", "llmsFullEnabled", "maxFullEntries"],
    modelKeys: ["includeInLlmsTxt", "includeInLlmsFull"],
  },
  crawlers: { label: "AI crawlers", aeo: ["crawlerPolicy", "customBotRules"] },
  entity: { label: "Entity identity", aeo: ["entity"] },
};

function pickKeys<T extends object>(obj: T, keys: Array<keyof T>): Partial<T> {
  const out: Partial<T> = {};
  for (const k of keys) out[k] = obj[k];
  return out;
}

/** The slice of settings a card owns, for dirty checks. */
export function pickSection(id: VisibilitySectionId, settings: VisibilitySettings): unknown {
  const spec = SECTIONS[id];
  const models: Record<string, Partial<ModelVisibilitySettings>> = {};
  if (spec.modelKeys) {
    for (const [slug, override] of Object.entries(settings.models)) {
      const picked = cleanOverride(pickKeys(override, spec.modelKeys));
      if (Object.keys(picked).length > 0) models[slug] = picked;
    }
  }
  return {
    seo: spec.seo ? pickKeys(settings.seo, spec.seo) : undefined,
    aeo: spec.aeo ? pickKeys(settings.aeo, spec.aeo) : undefined,
    models: spec.modelKeys ? models : undefined,
  };
}

export function isSectionDirty(id: VisibilitySectionId, draft: VisibilitySettings, saved: VisibilitySettings): boolean {
  return stableStringify(pickSection(id, draft)) !== stableStringify(pickSection(id, saved));
}

/** Copies one card's fields from `source` onto `target`; everything else stays as in `target`. */
export function mergeSection(
  id: VisibilitySectionId,
  target: VisibilitySettings,
  source: VisibilitySettings,
): VisibilitySettings {
  const spec = SECTIONS[id];
  const seo = spec.seo ? { ...target.seo, ...pickKeys(source.seo, spec.seo) } : target.seo;
  const aeo = spec.aeo ? { ...target.aeo, ...pickKeys(source.aeo, spec.aeo) } : target.aeo;
  let models = target.models;
  if (spec.modelKeys) {
    const keys = spec.modelKeys;
    const next: Record<string, ModelVisibilitySettings> = {};
    for (const slug of new Set([...Object.keys(target.models), ...Object.keys(source.models)])) {
      const kept = { ...(target.models[slug] ?? {}) };
      for (const k of keys) delete kept[k];
      next[slug] = { ...kept, ...pickKeys(source.models[slug] ?? {}, keys) };
    }
    models = cleanModels(next);
  }
  return { seo, aeo, models };
}

/**
 * PATCH body for saving one card: that card's fields merged onto the last saved state,
 * sending only the top-level sections it touches (Core replaces each provided key wholesale).
 */
export function sectionPayload(
  id: VisibilitySectionId,
  saved: VisibilitySettings,
  draft: VisibilitySettings,
): UpdateSiteVisibilityInput {
  const spec = SECTIONS[id];
  const merged = mergeSection(id, saved, draft);
  const payload: UpdateSiteVisibilityInput = {};
  if (spec.seo) payload.seo = merged.seo;
  if (spec.aeo) payload.aeo = merged.aeo;
  if (spec.modelKeys) payload.models = cleanModels(merged.models);
  return payload;
}

function pickPreferredField(candidates: string[], preferred: string[]): string {
  if (candidates.length === 0) return "";
  const byLower = new Map(candidates.map((c) => [c.toLowerCase(), c]));
  for (const p of preferred) {
    const hit = byLower.get(p);
    if (hit) return hit;
  }
  return candidates[0] ?? "";
}

export interface ModelDefaults {
  hasUrl: boolean;
  isCollection: boolean;
  includeInSitemap: boolean;
  changeFreq: SitemapChangeFreq;
  priority: number;
  includeInRss: boolean;
  summaryField: string;
  bodyField: string;
  includeInLlmsTxt: boolean;
  includeInLlmsFull: boolean;
}

/** What a model inherits when it has no override, given the current (draft) site defaults. */
export function modelDefaults(model: ModelVisibilityOverview, settings: VisibilitySettings): ModelDefaults {
  const hasUrl = model.urlTemplate.trim() !== "";
  const isCollection = model.kind === "collection";
  return {
    hasUrl,
    isCollection,
    includeInSitemap: hasUrl,
    changeFreq: settings.seo.sitemap.defaultChangeFreq,
    priority: settings.seo.sitemap.defaultPriority,
    includeInRss: isCollection && hasUrl,
    summaryField: pickPreferredField(model.summaryCandidates, SUMMARY_PREFERRED),
    bodyField: pickPreferredField(model.bodyCandidates, BODY_PREFERRED),
    includeInLlmsTxt: hasUrl,
    includeInLlmsFull: hasUrl,
  };
}

export function modelOverride(settings: VisibilitySettings, slug: string): ModelVisibilitySettings {
  return settings.models[slug] ?? {};
}

/**
 * Returns new settings with one override key changed. `undefined` clears the key so the
 * model inherits again; booleans equal to the inherited default are cleared too, so a
 * toggle switched back leaves no stray override.
 */
export function withModelOverride<K extends keyof ModelVisibilitySettings>(
  settings: VisibilitySettings,
  slug: string,
  key: K,
  value: ModelVisibilitySettings[K] | undefined,
  inherited?: ModelVisibilitySettings[K],
): VisibilitySettings {
  const current = { ...(settings.models[slug] ?? {}) };
  if (value === undefined || value === "" || (typeof value === "boolean" && value === inherited)) {
    delete current[key];
  } else {
    current[key] = value;
  }
  const models = { ...settings.models };
  if (Object.keys(current).length === 0) delete models[slug];
  else models[slug] = current;
  return { ...settings, models };
}

// --- AI crawler policy ---------------------------------------------------------------------

export type CrawlerState = "allow" | "disallow" | "inherit";

export const CRAWLER_POLICY_OPTIONS: Array<{ value: AICrawlerPolicy; label: string; description: string }> = [
  { value: "allow_all", label: "Allow all", description: "Every AI crawler may read the site." },
  {
    value: "search_only",
    label: "Search only",
    description: "Allow AI search and citation bots. Block model-training crawlers.",
  },
  { value: "block_all", label: "Block all", description: "Disallow every known AI crawler." },
  { value: "custom", label: "Custom", description: "Choose allow or block for each crawler." },
];

/** The robots.txt rule Core writes for a crawler under a policy (`inherit` = falls back to `User-agent: *`). */
export function crawlerState(
  policy: AICrawlerPolicy,
  crawler: Pick<AICrawlerInfo, "userAgent" | "role">,
  customRules: Record<string, AICrawlerRule>,
): CrawlerState {
  switch (policy) {
    case "allow_all":
      return "inherit";
    case "block_all":
      return "disallow";
    case "search_only":
      return crawler.role === "search" ? "allow" : "disallow";
    case "custom":
      return customRules[crawler.userAgent] ?? "inherit";
    default:
      return "inherit";
  }
}

/** When switching to `custom`, start from what the previous preset did so nothing changes silently. */
export function seedCustomRules(
  previous: AICrawlerPolicy,
  crawlers: AICrawlerInfo[],
  existing: Record<string, AICrawlerRule>,
): Record<string, AICrawlerRule> {
  if (Object.keys(existing).length > 0) return existing;
  const seeded: Record<string, AICrawlerRule> = {};
  for (const c of crawlers) {
    const state = crawlerState(previous, c, {});
    seeded[c.userAgent] = state === "disallow" ? "disallow" : "allow";
  }
  return seeded;
}

// --- Endpoints & previews ------------------------------------------------------------------

/**
 * Core serves every artifact under `/delivery/v1/…` as well as at its root. The admin origin
 * proxies `/delivery/`, so the delivery form is the one that resolves from here.
 */
export function deliveryPath(path: string): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  return p.startsWith("/delivery/") ? p : `/delivery/v1${p}`;
}

export function absoluteUrl(path: string): string {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}${path}`;
}

export const SEO_ARTIFACTS: VisibilityArtifact[] = ["robots.txt", "sitemap.xml", "rss.xml"];
export const AEO_ARTIFACTS: VisibilityArtifact[] = ["llms.txt", "llms-full.txt"];

export const ARTIFACT_ENDPOINT: Record<VisibilityArtifact, keyof VisibilityEndpoints> = {
  "robots.txt": "robotsTxt",
  "sitemap.xml": "sitemapXml",
  "rss.xml": "rssXml",
  "llms.txt": "llmsTxt",
  "llms-full.txt": "llmsFullTxt",
};

export function artifactLanguage(artifact: VisibilityArtifact): string {
  if (artifact.endsWith(".xml")) return "xml";
  if (artifact.startsWith("llms")) return "markdown";
  return "text";
}

/** Whether Core currently serves an artifact, from saved settings. */
export function artifactEnabled(artifact: VisibilityArtifact, saved: VisibilitySettings): boolean {
  switch (artifact) {
    case "robots.txt":
      return true;
    case "sitemap.xml":
      return saved.seo.sitemap.enabled;
    case "rss.xml":
      return saved.seo.rss.enabled;
    case "llms.txt":
      return saved.aeo.enabled && saved.aeo.llmsTxtEnabled;
    case "llms-full.txt":
      return saved.aeo.enabled && saved.aeo.llmsFullEnabled;
    default:
      return true;
  }
}

export function byteLength(s: string): number {
  return new TextEncoder().encode(s).length;
}

export function isValidHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return (u.protocol === "http:" || u.protocol === "https:") && Boolean(u.hostname);
  } catch {
    return false;
  }
}
