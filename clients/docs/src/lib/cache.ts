/**
 * In-memory fetch cache for build-time static generation and local `astro dev`.
 * Deduplicates concurrent requests so hundreds of static pages share a single CMS fetch.
 */

export interface CachedResponse {
  status: number;
  body: string;
  etag?: string;
  at: number;
  parsed?: unknown;
}

interface FetchOptions {
  headers?: Record<string, string>;
  ttl: number;
  accept?: string;
}

const MEMORY_LIMIT = 300;
const memory = new Map<string, CachedResponse>();
const inflight = new Map<string, Promise<CachedResponse>>();

export class OriginError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

function remember(key: string, value: CachedResponse) {
  memory.delete(key);
  memory.set(key, value);
  if (memory.size > MEMORY_LIMIT) {
    const oldest = memory.keys().next().value;
    if (oldest !== undefined) memory.delete(oldest);
  }
}

async function fetchOrigin(url: string, opts: FetchOptions, previous?: CachedResponse | null): Promise<CachedResponse> {
  const headers: Record<string, string> = { accept: opts.accept ?? "application/json", ...opts.headers };
  if (previous?.etag && previous.status === 200) headers["if-none-match"] = previous.etag;
  let res!: Response;
  for (let attempt = 0; attempt < 4; attempt++) {
    res = await fetch(url, { headers });
    if (res.status !== 429 || attempt === 3) break;
    const retryAfter = Number(res.headers.get("retry-after"));
    const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 10_000) : 500 * 2 ** attempt;
    await new Promise((r) => setTimeout(r, waitMs));
  }
  const now = Date.now();
  if (res.status === 304 && previous) {
    return { ...previous, at: now };
  }
  if (res.status >= 500 || res.status === 429) {
    throw new OriginError(`Delivery API answered ${res.status} for ${new URL(url).pathname}`, res.status);
  }
  return {
    status: res.status,
    body: await res.text(),
    etag: res.headers.get("etag") ?? undefined,
    at: now,
  };
}

export async function cachedFetch(url: string, opts: FetchOptions): Promise<CachedResponse> {
  const now = Date.now();
  const fresh = opts.ttl * 1000;

  const local = memory.get(url);
  if (local && now - local.at < fresh) return local;

  const running = inflight.get(url);
  if (running) return running;

  const job = fetchOrigin(url, opts, local)
    .then((res) => {
      remember(url, res);
      return res;
    })
    .catch((err) => {
      if (local) return local;
      throw err;
    })
    .finally(() => inflight.delete(url));
  inflight.set(url, job);
  return job;
}

export function parsed<T>(entry: CachedResponse): T {
  if (entry.parsed === undefined) entry.parsed = JSON.parse(entry.body);
  return entry.parsed as T;
}

/** Small bounded memo for derived values (rendered Markdown, parsed specs) keyed by content version. */
export class Memo<V> {
  private store = new Map<string, V>();
  constructor(private limit = 200) {}
  get(key: string, build: () => V): V {
    const hit = this.store.get(key);
    if (hit !== undefined) {
      this.store.delete(key);
      this.store.set(key, hit);
      return hit;
    }
    const value = build();
    this.store.set(key, value);
    if (this.store.size > this.limit) {
      const oldest = this.store.keys().next().value;
      if (oldest !== undefined) this.store.delete(oldest);
    }
    return value;
  }
}
