import { cachedFetch, parsed } from "./cache";
import { getConfig, TTL_SECONDS, type DocsConfig } from "./config";
import type { OvertCollectionResponse, OvertCollections, OvertEntry } from "./cms";

/**
 * Typed client for the OvertCMS Delivery API (`/delivery/v1`) and Visibility Engine.
 *
 * Entry payloads are typed with `src/lib/cms.d.ts`, which `overtcms codegen` generates from
 * `schema/schema.json`. Regenerate it after changing the schema: `npm run codegen`.
 */

export type { OvertEntry };

/** Post types this template reads, mapped to their generated data interfaces. */
export type CollectionSlug = keyof OvertCollections;
export type EntryOf<K extends CollectionSlug> = OvertEntry<OvertCollections[K]>;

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

export interface PublicVisibility {
  site: {
    slug: string;
    name: string;
    baseUrl: string;
    defaultLocale: string;
    locales: string[];
  };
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
  endpoints: Record<string, string>;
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

function isRecord(value: unknown): value is Record<string, unknown> {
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

type Query = Record<string, string | number | undefined>;

export class Delivery {
  constructor(private readonly config: DocsConfig) {}

  get baseUrl() {
    return this.config.deliveryUrl;
  }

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
    const res = await cachedFetch(this.url(path, query), {
      headers: this.authHeaders(),
      ttl: TTL_SECONDS,
    });
    if (res.status >= 200 && res.status < 300) return { status: res.status, body: parsed<T>(res) };
    let code: string | undefined;
    let message = `Delivery API answered ${res.status}`;
    try {
      const err = parsed<ApiErrorBody>(res).error;
      code = err?.code;
      if (err?.message) message = err.message;
    } catch {
      // Non-JSON error body
    }
    throw new DeliveryError(message, res.status, code);
  }

  async site(): Promise<Site | null> {
    try {
      const { body } = await this.request<Site>("site");
      return body;
    } catch (error) {
      if (error instanceof DeliveryError && error.status === 404) return null;
      throw error;
    }
  }

  async visibility(): Promise<PublicVisibility | null> {
    try {
      const { body } = await this.request<PublicVisibility>("visibility");
      return body;
    } catch {
      return null;
    }
  }

  /** Fetches a plain-text or XML visibility artifact from the Delivery API (e.g., `robots.txt`, `llms.txt`). */
  async textArtifact(rootPath: string): Promise<string | null> {
    try {
      const clean = rootPath.replace(/^\/+/, "").replace(/^delivery\/v1\/+/, "");
      const target = this.url(clean);
      const res = await cachedFetch(target, {
        headers: this.authHeaders(),
        accept: "text/plain, application/xml, text/xml;q=0.9, */*;q=0.8",
        ttl: TTL_SECONDS,
      });
      if (res.status >= 200 && res.status < 300) return res.body;
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Every published entry of a post type, following keyset cursors. A post type that does
   * not exist yet reads as empty, and a sort the schema does not allow is retried unsorted.
   */
  async list<K extends CollectionSlug>(postType: K, query: Query = {}): Promise<EntryOf<K>[]> {
    const items: EntryOf<K>[] = [];
    let cursor: string | undefined;
    let attemptSort = query.sort;
    for (let page = 0; page < 50; page++) {
      let body: OvertCollectionResponse<OvertCollections[K]>;
      try {
        ({ body } = await this.request<OvertCollectionResponse<OvertCollections[K]>>(postType, {
          limit: 100,
          ...query,
          sort: attemptSort,
          cursor,
        }));
      } catch (error) {
        if (error instanceof DeliveryError && error.status === 404) return items;
        if (error instanceof DeliveryError && error.status === 400 && attemptSort && page === 0) {
          attemptSort = undefined;
          page--;
          continue;
        }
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

  async redirects(): Promise<Redirect[]> {
    try {
      const { body } = await this.request<{ redirects?: unknown[]; items?: unknown[] }>("redirects");
      const list = body.redirects ?? body.items ?? [];
      return list.flatMap((raw) => {
        if (!isRecord(raw) || typeof raw.fromPath !== "string" || typeof raw.toPath !== "string") return [];
        const statusCode = Number(raw.statusCode ?? 301);
        return [{ fromPath: raw.fromPath, toPath: raw.toPath, statusCode: [301, 302, 303, 307, 308].includes(statusCode) ? statusCode : 301 }];
      });
    } catch {
      return [];
    }
  }
}

export function delivery(): Delivery {
  return new Delivery(getConfig());
}
