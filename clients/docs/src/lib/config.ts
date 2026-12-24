/** Default OvertCMS Core origin for local development (`overtcms serve`). */
export const DEFAULT_OVERTCMS_URL = "http://127.0.0.1:8080";

/** Fresh window for Delivery reads, in seconds. `astro dev` asks every time, so an edit shows at once. */
export const TTL_SECONDS = import.meta.env.DEV ? 0 : 60;

export interface DocsConfig {
  /** Delivery API base, for example `https://cms.example.com/delivery/v1`. */
  deliveryUrl: string;
  /** Which site of the Core to read, when it holds several (`OVERTCMS_SITE`). Core uses its default site otherwise. */
  siteSlug?: string;
  /** Optional `public_read` API key when Core sets OVERTCMS_DELIVERY_REQUIRE_API_KEY=true. */
  apiKey?: string;
}

type EnvKey = "OVERTCMS_URL" | "OVERTCMS_SITE" | "OVERTCMS_DELIVERY_URL" | "OVERTCMS_DELIVERY_API_KEY";

function readEnv(key: EnvKey): string | undefined {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  const fromProcess = proc?.env?.[key];
  if (typeof fromProcess === "string" && fromProcess.trim()) return fromProcess.trim();
  const fromVite = (import.meta.env as Record<string, unknown>)[key];
  if (typeof fromVite === "string" && fromVite.trim()) return fromVite.trim();
  return undefined;
}

/**
 * Reads the Core location from `OVERTCMS_URL` (origin, for example `http://core:8080`).
 * `OVERTCMS_DELIVERY_URL` (full `/delivery/v1` base) is still accepted for setups that expose
 * the Delivery plane on its own host or port.
 */
export function getConfig(): DocsConfig {
  const explicit = readEnv("OVERTCMS_DELIVERY_URL");
  const origin = (readEnv("OVERTCMS_URL") ?? DEFAULT_OVERTCMS_URL).replace(/\/+$/, "");
  const deliveryUrl = (explicit ?? `${origin}/delivery/v1`).replace(/\/+$/, "");
  return { deliveryUrl, siteSlug: readEnv("OVERTCMS_SITE"), apiKey: readEnv("OVERTCMS_DELIVERY_API_KEY") };
}
