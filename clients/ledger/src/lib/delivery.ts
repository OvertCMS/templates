import { cachedFetch, parsed } from "./cache";
import { getConfig, TTL_SECONDS, type CmsConfig } from "./config";
import type {
  OvertCollectionResponse,
  OvertCollections,
  OvertEntry,
  OvertSingleResponse,
  OvertSingletons,
} from "./cms";
import type { VisibilitySource } from "./visibility";

/**
 * Typed client for the OvertCMS Delivery API (`/delivery/v1`) and the Visibility Engine.
 *
 * Entry payloads are typed with `src/lib/cms.d.ts`, which `overtcms codegen` generates from
 * `schema/schema.json`. Regenerate it after changing the schema: `npm run codegen`.
 */

export type { OvertEntry };

export type CollectionSlug = keyof OvertCollections;
export type SingletonSlug = keyof OvertSingletons;
/**
 * Translations of one entry share a group: `translationGroupId`, or the source entry's own id when
 * it is empty. Cores before translation groups leave the field out (see `src/lib/i18n.ts`).
 */
export interface Translated {
  translationGroupId?: string;
}
export type EntryOf<K extends CollectionSlug> = OvertEntry<OvertCollections[K]> & Translated;
export type SingletonOf<K extends SingletonSlug> = OvertEntry<OvertSingletons[K]> & Translated;

export interface Site {
  slug: string;
  name: string;
  baseUrl: string;
  defaultLocale: string;
  locales: string[];
}

export interface Redirect {
  fromPath: string;
  toPath: string;
  statusCode: number;
}

/** `GET /delivery/v1/visibility`: the public part of Core's Visibility settings (see `src/lib/visibility.ts`). */
export interface PublicVisibility {
  site: Site;
  seo: {
    allowIndexing: boolean;
    titleTemplate?: string;
    defaultDescription?: string;
    defaultOgImageUrl?: string;
    twitterHandle?: string;
    sitemapEnabled: boolean;
    rssEnabled: boolean;
  };
  aeo: {
    enabled: boolean;
    summary?: string;
    llmsTxtEnabled: boolean;
    llmsFullEnabled: boolean;
    crawlerPolicy: string;
  };
  jsonLd: Record<string, unknown>[];
  /** Where Core serves each generated file, for example `{ "llmsTxt": "/delivery/v1/llms.txt" }`. */
  endpoints: Partial<Record<"robotsTxt" | "sitemapXml" | "rssXml" | "llmsTxt" | "llmsFullTxt", string>> & Record<string, string>;
}

export interface MediaFile {
  bytes: Uint8Array<ArrayBuffer>;
  contentType: string;
}

/** Everything the site reads from OvertCMS. Implemented by Core (Delivery API) and by the seed file. */
export interface ContentSource {
  readonly kind: "delivery" | "seed";
  /** Every published entry of a post type; only those in `locale` when one is given. */
  list<K extends CollectionSlug>(postType: K, locale?: string): Promise<EntryOf<K>[]>;
  /** A singleton in `locale` (Core's default language when none is given), or null when it has none. */
  singleton<K extends SingletonSlug>(slug: K, locale?: string): Promise<SingletonOf<K> | null>;
  site(): Promise<Site | null>;
  /** What the site needs to resolve Core's Visibility settings (`src/lib/visibility.ts`). */
  visibilitySource(): Promise<VisibilitySource>;
  redirects(): Promise<Redirect[]>;
  /** Bytes of an uploaded media asset, so the build can copy it next to the pages. */
  media(assetId: string): Promise<MediaFile | null>;
}

interface ApiErrorBody {
  error?: { code?: string; message?: string };
}

export class DeliveryError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Id of a reference field, whether it came back expanded (an entry) or as a bare id. */
export function refId(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (isRecord(value)) {
    if (typeof value.id === "string") return value.id;
    if (typeof value.slug === "string") return value.slug;
  }
  if (Array.isArray(value)) return refId(value[0]);
  return undefined;
}

/** Ids of a multiple reference field, in order, whether bare ids or expanded entries. */
export function refIds(value: unknown): string[] {
  if (!Array.isArray(value)) {
    const one = refId(value);
    return one ? [one] : [];
  }
  return value.flatMap((item) => {
    const one = refId(item);
    return one ? [one] : [];
  });
}

type Query = Record<string, string | number | undefined>;

export class Delivery implements ContentSource {
  readonly kind = "delivery" as const;
  constructor(private readonly config: CmsConfig) {}

  get origin() {
    return new URL(this.config.deliveryUrl).origin;
  }

  private url(path: string, query: Query = {}) {
    const url = new URL(`${this.config.deliveryUrl}/${path.replace(/^\/+/, "")}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
    }
    return url.toString();
  }

  private authHeaders(): Record<string, string> {
    const headers: Record<string, string> = {};
    if (this.config.siteSlug) headers["x-overtcms-site"] = this.config.siteSlug;
    if (this.config.apiKey) headers.authorization = `Bearer ${this.config.apiKey}`;
    return headers;
  }

  private async request<T>(path: string, query: Query = {}) {
    const res = await cachedFetch(this.url(path, query), { headers: this.authHeaders(), ttl: TTL_SECONDS });
    if (res.status >= 200 && res.status < 300) return parsed<T>(res);
    let code: string | undefined;
    let message = `Delivery API answered ${res.status} for ${path}`;
    try {
      const err = parsed<ApiErrorBody>(res).error;
      code = err?.code;
      if (err?.message) message = err.message;
    } catch {
      // Non-JSON error body
    }
    throw new DeliveryError(message, res.status, code);
  }

  /** True when Core answers at all, even with an error status. Used by the dev-mode seed fallback. */
  async reachable(timeoutMs = 1500): Promise<boolean> {
    try {
      await fetch(this.url("site"), { headers: this.authHeaders(), signal: AbortSignal.timeout(timeoutMs) });
      return true;
    } catch {
      return false;
    }
  }

  async site(): Promise<Site | null> {
    try {
      return await this.request<Site>("site");
    } catch (error) {
      if (error instanceof DeliveryError && error.status === 404) return null;
      throw error;
    }
  }

  async visibility(): Promise<PublicVisibility | null> {
    try {
      return await this.request<PublicVisibility>("visibility");
    } catch (error) {
      if (error instanceof DeliveryError && error.status === 404) return null;
      throw error;
    }
  }

  /**
   * Core's public Visibility settings, and the files Core generates from them: they carry what the
   * public settings leave out (the feed's title, the custom Markdown for language models, which
   * models each file lists). A file that is turned off is not read.
   */
  async visibilitySource(): Promise<VisibilitySource> {
    const pub = await this.visibility();
    if (!pub) return {};
    const at = { robotsTxt: "/robots.txt", sitemapXml: "/sitemap.xml", rssXml: "/rss.xml", llmsTxt: "/delivery/v1/llms.txt", llmsFullTxt: "/llms-full.txt", ...pub.endpoints };
    const read = (on: boolean, path: string | undefined) => (on && path ? this.textArtifact(path) : Promise.resolve(null));
    const aeo = pub.aeo.enabled;
    const [robots, sitemap, rss, llms, llmsFull] = await Promise.all([
      read(true, at.robotsTxt),
      read(pub.seo.sitemapEnabled, at.sitemapXml),
      read(pub.seo.rssEnabled, at.rssXml),
      read(aeo && pub.aeo.llmsTxtEnabled, at.llmsTxt),
      read(aeo && pub.aeo.llmsFullEnabled, at.llmsFullTxt),
    ]);
    return { public: pub, files: { robots, sitemap, rss, llms, llmsFull } };
  }

  /** A plain-text file from the Delivery API (e.g. `robots.txt`, `sitemap.xml`), honoring prefixed proxy URLs. */
  async textArtifact(rootPath: string): Promise<string | null> {
    const clean = rootPath.replace(/^\/+/, "").replace(/^delivery\/v1\/+/, "");
    const target = this.url(clean);
    const res = await cachedFetch(target, {
      headers: this.authHeaders(),
      accept: "text/plain, application/xml;q=0.9, */*;q=0.8",
      ttl: TTL_SECONDS,
    });
    if (res.status === 404) return null;
    if (res.status >= 200 && res.status < 300) return res.body;
    throw new DeliveryError(`Delivery API answered ${res.status} for ${clean}`, res.status);
  }

  /**
   * Every published entry of a post type, following keyset cursors. A post type that does not
   * exist yet reads as empty, so the site still builds against a fresh Core.
   */
  async list<K extends CollectionSlug>(postType: K, locale?: string): Promise<EntryOf<K>[]> {
    const items: EntryOf<K>[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 50; page++) {
      let body: OvertCollectionResponse<OvertCollections[K]>;
      try {
        body = await this.request<OvertCollectionResponse<OvertCollections[K]>>(postType, { limit: 100, cursor, locale });
      } catch (error) {
        if (error instanceof DeliveryError && error.status === 404) return items;
        throw error;
      }
      for (const entry of body.items ?? []) {
        if (isRecord(entry) && typeof entry.id === "string") {
          items.push({ ...entry, data: isRecord(entry.data) ? entry.data : ({} as OvertCollections[K]) });
        }
      }
      if (!body.hasMore || !body.nextCursor) break;
      cursor = body.nextCursor;
    }
    return items;
  }

  async singleton<K extends SingletonSlug>(slug: K, locale?: string): Promise<SingletonOf<K> | null> {
    try {
      const body = await this.request<OvertSingleResponse<OvertSingletons[K]>>(`singletons/${slug}`, { locale });
      const entry = body.entry;
      if (!isRecord(entry)) return null;
      return { ...entry, data: isRecord(entry.data) ? entry.data : ({} as OvertSingletons[K]) };
    } catch (error) {
      if (error instanceof DeliveryError && error.status === 404) return null;
      throw error;
    }
  }

  async redirects(): Promise<Redirect[]> {
    try {
      const body = await this.request<{ redirects?: unknown[]; items?: unknown[] }>("redirects");
      return normalizeRedirects(body.redirects ?? body.items ?? []);
    } catch (error) {
      if (error instanceof DeliveryError && error.status === 404) return [];
      throw error;
    }
  }

  async media(assetId: string): Promise<MediaFile | null> {
    try {
      const res = await fetch(this.url(`media/${encodeURIComponent(assetId)}`), { headers: this.authHeaders() });
      if (!res.ok) return null;
      return {
        bytes: new Uint8Array(await res.arrayBuffer()),
        contentType: (res.headers.get("content-type") ?? "application/octet-stream").split(";")[0]!.trim(),
      };
    } catch {
      return null;
    }
  }
}

export function normalizeRedirects(list: unknown[]): Redirect[] {
  return list.flatMap((raw) => {
    if (!isRecord(raw) || typeof raw.fromPath !== "string" || typeof raw.toPath !== "string") return [];
    const statusCode = Number(raw.statusCode ?? 301);
    return [
      {
        fromPath: raw.fromPath,
        toPath: raw.toPath,
        statusCode: [301, 302, 303, 307, 308].includes(statusCode) ? statusCode : 301,
      },
    ];
  });
}

export function delivery(): Delivery {
  return new Delivery(getConfig());
}
