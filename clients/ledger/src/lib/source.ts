import { getConfig } from "./config";
import {
  Delivery,
  isRecord,
  normalizeRedirects,
  type CollectionSlug,
  type ContentSource,
  type EntryOf,
  type MediaFile,
  type Redirect,
  type SingletonOf,
  type SingletonSlug,
  type Site,
} from "./delivery";
import type { Routable, VisibilitySettings, VisibilitySource } from "./visibility";

/**
 * Seed preview: serves `schema/seed.ndjson` in the same shape as the Delivery API, so the
 * template can be opened with no Core running. Only published entries are served, exactly as
 * Delivery would, each at the address its post type's `urlTemplate` gives it. The seed's `site`
 * record carries the Visibility settings Core takes on import. Media cannot live in the seed file,
 * so `media()` is always empty and the components draw their own fallbacks.
 */
class SeedSource implements ContentSource {
  readonly kind = "seed" as const;
  private entries: EntryOf<CollectionSlug>[] = [];
  private redirectRows: Redirect[] = [];
  private settings: VisibilitySettings | null = null;
  private routable: Record<string, Routable & { template: string }> = {};

  constructor(seed: string, schema: string | undefined) {
    if (schema) this.readSchema(schema);
    const lines = seed.split("\n");
    const redirects: unknown[] = [];
    for (const line of lines) {
      if (!line.trim()) continue;
      const record = JSON.parse(line) as { type?: string; data?: Record<string, unknown> };
      const data = record.data;
      if (!isRecord(data)) continue;
      if (record.type === "redirect") redirects.push(data);
      if (record.type === "site" && isRecord(data.visibility)) this.settings = data.visibility as VisibilitySettings;
      if (record.type !== "entry" || data.status !== "published") continue;
      const fields = isRecord(data.publishedData) ? data.publishedData : isRecord(data.draftData) ? data.draftData : {};
      const postType = String(data.postTypeSlug);
      const slug = String(data.slug ?? data.id);
      const locale = String(data.locale ?? "en");
      this.entries.push({
        id: String(data.id),
        postType,
        locale,
        ...(typeof data.translationGroupId === "string" && data.translationGroupId ? { translationGroupId: data.translationGroupId } : {}),
        slug,
        // As Core writes it for a site with no address yet: the template's path.
        publicUrl: (this.routable[postType]?.template ?? "").replaceAll("{slug}", slug).replaceAll("{locale}", locale),
        publishedAt: typeof data.publishedAt === "string" ? data.publishedAt : undefined,
        updatedAt: String(data.updatedAt ?? data.publishedAt ?? ""),
        data: fields as never,
      });
    }
    this.redirectRows = normalizeRedirects(redirects);
  }

  /** Which post types have an address (`urlTemplate`) and which are collections: Core's Visibility defaults depend on both. */
  private readSchema(text: string) {
    const schema = JSON.parse(text) as { postTypes?: { slug?: string; kind?: string; urlTemplate?: string }[] };
    for (const type of schema.postTypes ?? []) {
      if (!type.slug) continue;
      const template = type.urlTemplate?.trim() ?? "";
      this.routable[type.slug] = { url: template !== "", collection: type.kind === "collection", template };
    }
  }

  async list<K extends CollectionSlug>(postType: K, locale?: string): Promise<EntryOf<K>[]> {
    return this.entries.filter((e) => e.postType === postType && (locale === undefined || e.locale === locale)) as EntryOf<K>[];
  }

  async singleton<K extends SingletonSlug>(slug: K, locale?: string): Promise<SingletonOf<K> | null> {
    const hit = this.entries.find((e) => e.postType === slug && (locale === undefined || e.locale === locale));
    return (hit as unknown as SingletonOf<K>) ?? null;
  }

  async site(): Promise<Site | null> {
    return null;
  }

  async visibilitySource(): Promise<VisibilitySource> {
    const routable = Object.fromEntries(Object.entries(this.routable).map(([slug, r]) => [slug, { url: r.url, collection: r.collection }]));
    return { settings: this.settings, routable };
  }

  async redirects(): Promise<Redirect[]> {
    return this.redirectRows;
  }

  async media(): Promise<MediaFile | null> {
    return null;
  }
}

let chosen: Promise<ContentSource> | undefined;

// The seed and schema files as text, read by Vite at build time (no Node file APIs, so the module
// also runs in sandboxed builders). Each file loads only when the seed preview asks for it.
const SCHEMA_FILES = import.meta.glob<string>(["../../schema/seed.ndjson", "../../schema/schema.json"], { query: "?raw", import: "default" });

async function seedSource(): Promise<ContentSource> {
  const seed = SCHEMA_FILES["../../schema/seed.ndjson"];
  if (!seed) throw new Error("[overtcms] Seed preview needs schema/seed.ndjson, which this build does not have.");
  const schema = SCHEMA_FILES["../../schema/schema.json"];
  return new SeedSource(await seed(), schema ? await schema() : undefined);
}

/**
 * The content source for this build or dev server:
 *  - `OVERTCMS_SEED_PREVIEW=1` always reads the seed file;
 *  - `astro dev` reads Core, and falls back to the seed when Core is not reachable;
 *  - `astro build` always reads Core and fails loudly when it cannot.
 */
export function source(): Promise<ContentSource> {
  chosen ??= (async () => {
    const config = getConfig();
    if (config.seedPreview) {
      console.info("[overtcms] Seed preview: reading schema/seed.ndjson instead of OvertCMS Core.");
      return seedSource();
    }
    const api = new Delivery(config);
    if (import.meta.env.DEV && !(await api.reachable())) {
      console.warn(
        `[overtcms] Core is not reachable at ${config.deliveryUrl}. Previewing schema/seed.ndjson instead. ` +
          "Start Core and restart the dev server to read live content.",
      );
      return seedSource();
    }
    return api;
  })();
  return chosen;
}
