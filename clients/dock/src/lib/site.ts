import { TTL_SECONDS } from "./config";
import type { ContentSource } from "./delivery";
import { siteLocales } from "./i18n";
import { collectAssetIds, loadAssets, mediaType, mediaUrl } from "./media";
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
 * Reads the content once per build from OvertCMS (or from `schema/seed.ndjson` in seed preview),
 * copies the uploaded media it references into the build, and shapes it with `buildModels()` from
 * `model.ts`, the pure model builder. Search and AI visibility comes from Core's Visibility
 * settings (the seed's `site` record in seed preview).
 *
 * A site with one language reads every entry at once, as it always has. A site with several reads
 * each language with `?locale=`, and the singletons of each language (a language without its own
 * falls back to the default language's in the model).
 */

export * from "./model";

/** Every entry of one language (`locale`), or of all of them when it is left out. */
async function read(src: ContentSource, locale?: string) {
  const [settings, profile, pages, categories, photos, socialLinks, experiences, projects, milestones, posts] = await Promise.all([
    src.singleton("settings", locale),
    src.singleton("profile", locale),
    src.list("pages", locale),
    src.list("categories", locale),
    src.list("photos", locale),
    src.list("social_links", locale),
    src.list("experiences", locale),
    src.list("projects", locale),
    src.list("milestones", locale),
    src.list("posts", locale),
  ]);
  return { settings, profile, pages, categories, photos, socialLinks, experiences, projects, milestones, posts };
}

async function build(): Promise<SiteModels> {
  const src = await source();
  const [site, visibility, redirects] = await Promise.all([src.site().catch(() => null), src.visibilitySource(), src.redirects()]);
  const defaultLocale = visibility.public?.site.defaultLocale || site?.defaultLocale || siteConfig.locale;
  const locales = siteLocales(defaultLocale, site?.locales ?? visibility.public?.site.locales);
  const parts = locales.length > 1 ? await Promise.all(locales.map((locale) => read(src, locale))) : [await read(src)];
  const content = {
    settings: parts.flatMap((p) => (p.settings ? [p.settings] : [])),
    profile: parts.flatMap((p) => (p.profile ? [p.profile] : [])),
    pages: parts.flatMap((p) => p.pages),
    categories: parts.flatMap((p) => p.categories),
    photos: parts.flatMap((p) => p.photos),
    socialLinks: parts.flatMap((p) => p.socialLinks),
    experiences: parts.flatMap((p) => p.experiences),
    projects: parts.flatMap((p) => p.projects),
    milestones: parts.flatMap((p) => p.milestones),
    posts: parts.flatMap((p) => p.posts),
  };

  const assetIds = collectAssetIds([
    content.settings.map((e) => e.data),
    content.profile.map((e) => e.data),
    content.pages.map((e) => e.data),
    content.photos.map((e) => e.data),
    content.experiences.map((e) => e.data),
    content.projects.map((e) => e.data),
    content.milestones.map((e) => e.data),
    content.posts.map((e) => e.data),
  ]);
  // The default share image and the identity's logo, set in Visibility.
  for (const id of visibilityMediaIds(visibility.public)) assetIds.add(id);
  await loadAssets(src, assetIds);

  return buildModels({
    sourceKind: src.kind,
    ...content,
    site,
    visibility,
    redirects,
    // Uploads are served from the build's own `/media/<assetId>.<ext>` copies.
    media: (value) => {
      const src = mediaUrl(value);
      return src ? { src, type: mediaType(value) } : undefined;
    },
  });
}

let cached: { at: number; job: Promise<SiteModels> } | undefined;

/** Every language's model. Built once per production build; refreshed every few seconds in `astro dev`. */
export function models(): Promise<SiteModels> {
  const now = Date.now();
  if (!cached || (import.meta.env.DEV && now - cached.at > TTL_SECONDS * 1000)) {
    const job = build();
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
