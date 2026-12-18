import { TTL_SECONDS } from "./config";
import type { ContentSource } from "./delivery";
import { siteLocales } from "./i18n";
import { collectAssetIds, loadAssets, mediaUrl } from "./media";
import { buildModels, type Model, type SiteModels } from "./model";
import { source } from "./source";
import { visibilityMediaIds } from "./visibility";
import { siteConfig } from "../site.config";

/**
 * The site's public origin for absolute links (canonical URLs, feeds, sitemap): Astro's `site`,
 * else `SITE_URL` from src/site.config.ts. Never the build machine's address, so the links stay
 * right when a builder replaces astro.config.mjs with its own.
 */
export function siteOrigin(site: URL | undefined): string {
  return site?.origin ?? new URL(siteConfig.url).origin;
}

/**
 * The Ledger content model: everything the pages need, read once per build from OvertCMS
 * (or from `schema/seed.ndjson` in seed preview) and shaped for rendering by `model.ts`.
 * Uploaded media is copied into the build first, so pages link to `/media/<id>.<ext>`. Search and
 * AI visibility comes from Core's Visibility settings (the seed's `site` record in seed preview).
 *
 * A site with one language reads every entry at once, as it always has. A site with several reads
 * each language with `?locale=`, and the singletons of each language (a language without its own
 * falls back to the default language's in the model).
 */

export * from "./model";

/** Every entry of one language (`locale`), or of all of them when it is left out. */
async function read(src: ContentSource, locale?: string) {
  const [profile, settings, pages, categories, rows, posts] = await Promise.all([
    src.singleton("profile", locale),
    src.singleton("settings", locale),
    src.list("pages", locale),
    src.list("categories", locale),
    src.list("rows", locale),
    src.list("posts", locale),
  ]);
  return { profile, settings, pages, categories, rows, posts };
}

async function build(): Promise<SiteModels> {
  const src = await source();
  const [site, visibility, redirects] = await Promise.all([src.site().catch(() => null), src.visibilitySource(), src.redirects()]);
  const defaultLocale = visibility.public?.site.defaultLocale || site?.defaultLocale || siteConfig.locale;
  const locales = siteLocales(defaultLocale, site?.locales ?? visibility.public?.site.locales);
  const parts = locales.length > 1 ? await Promise.all(locales.map((locale) => read(src, locale))) : [await read(src)];
  const profile = parts.flatMap((p) => (p.profile ? [p.profile] : []));
  const settings = parts.flatMap((p) => (p.settings ? [p.settings] : []));
  const pages = parts.flatMap((p) => p.pages);
  const categories = parts.flatMap((p) => p.categories);
  const rows = parts.flatMap((p) => p.rows);
  const posts = parts.flatMap((p) => p.posts);

  const assetIds = collectAssetIds([profile.map((p) => p.data), settings.map((s) => s.data), pages.map((p) => p.data), posts.map((p) => p.data)]);
  // The default share image and the identity's logo, set in Visibility.
  for (const id of visibilityMediaIds(visibility.public)) assetIds.add(id);
  await loadAssets(src, assetIds);

  return buildModels({ sourceKind: src.kind, profile, settings, pages, categories, rows, posts, site, visibility, redirects }, { mediaUrl });
}

let cached: { at: number; job: Promise<SiteModels> } | undefined;

/** Every language's model. Built once per production build; refreshed every few seconds in `astro dev`. */
export function models(): Promise<SiteModels> {
  const now = Date.now();
  if (!cached || (import.meta.env.DEV && now - cached.at > TTL_SECONDS * 1000)) {
    const job = build();
    // Never cache a failure: the next request (or the next page) tries again.
    job.catch(() => {
      if (cached?.job === job) cached = undefined;
    });
    cached = { at: now, job };
  }
  return cached.job;
}

/** The site model of the default language (the site at the root). */
export async function model(): Promise<Model> {
  return (await models()).default;
}

/** The models of the other languages, each built at `/<locale>`; empty for a single-language site. */
export async function localeModels(): Promise<Model[]> {
  const all = await models();
  return all.locales.slice(1).map((locale) => all.byLocale.get(locale)!);
}
