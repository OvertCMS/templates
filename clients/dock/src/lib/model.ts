import type { LabelsComponent, LinkComponent, MediaComponent, PagesData, SeoComponent } from "./cms";
import { refId, type EntryOf, type Redirect, type SingletonOf, type Site } from "./delivery";
import { resolveVisibility, type Visibility, type VisibilitySource } from "./visibility";
import { formatMonthRange, formatMonthYear, hueOf, isExternal, monogram, parseDate, slugify, type AgoWords, type PostDateStyle } from "./format";
import { dateLocale, groupOf, prefixOf, siteLocales, singletons, Translations, type Alternate, type I18n } from "./i18n";
import { renderInline, renderMarkdown } from "./markdown";
import { siteConfig, type ThemePreference } from "../site.config";

export type { Alternate, I18n, LanguageLink } from "./i18n";
export { alternatesOf, dateLocale, languageLinks, languageName } from "./i18n";

/**
 * The Dock content model: everything the pages need, built from the raw entries with every
 * reference resolved by id and every hidden or unpublished target left out.
 *
 *   settings    Site settings: home page, dock items, default SEO, theme, switches, 404, labels
 *   profile     the person
 *   pages       pages built from blocks; the home page renders at /, the others at /<slug>
 *   categories  groups that experiences, projects, milestones and posts point at
 *   ...         photos, social links, experiences, projects, milestones, posts
 *
 * Languages: `buildModels()` builds one model per language of the site (see `src/lib/i18n.ts`).
 * Pages and posts show in a language only when they are translated into it. Settings, the profile
 * and the other collections use the language's translation, else the default language's entry.
 * References resolve to the translation of their target; a link to a page, post or case study
 * without a translation goes to its default-language address.
 *
 * Pure TypeScript: `site.ts` feeds it.
 */

export interface Picture {
  src: string;
  alt: string;
}

export interface Figure extends Picture {
  caption?: string;
}

export interface Link {
  label: string;
  href: string;
  external: boolean;
  note?: string;
}

export interface Video {
  src: string;
  type?: string;
}

export interface Seo {
  title?: string;
  description?: string;
  image?: string;
  noindex: boolean;
}

/** Every interface word, from Site settings › Interface words. Empty words are left out of the page. */
export type Labels = { [K in keyof Required<LabelsComponent>]: string };

export interface Settings {
  theme: ThemePreference;
  showThemeToggle: boolean;
  showDock: boolean;
  showAvailability: boolean;
  postDate: PostDateStyle;
  showContents: boolean;
  showPager: boolean;
  notFound: { title: string; text?: string };
  /** The site-wide meta description: OvertCMS Visibility's, then the headline, then site.config. */
  description: string;
  /** The default share image: OvertCMS Visibility's, then site.config, then the portrait. */
  shareImage?: string;
  labels: Labels;
  ago: AgoWords;
}

export type Availability = "open" | "limited" | "booked";

export interface Profile {
  name: string;
  headline?: string;
  avatar?: Picture;
  monogram: string;
  skills: string[];
  location?: string;
  availability?: { state: Availability; note: string };
  email?: string;
}

export interface Category {
  id: string;
  slug: string;
  title: string;
  description?: string;
  icon?: string;
  meaning: "none" | "work" | "education";
  order: number;
  hidden: boolean;
}

export interface Photo {
  id: string;
  src: string;
  alt: string;
  /** CSS aspect ratio when the editor picked a shape; undefined keeps the photo's own shape. */
  ratio?: string;
}

export interface Social extends Link {
  id: string;
  icon: string;
}

export interface Experience {
  id: string;
  category?: Category;
  organization: string;
  role?: string;
  location?: string;
  dates: string;
  startDate?: string;
  order?: number;
  logo?: Picture;
  href?: string;
  external: boolean;
  summaryHtml: string;
  summaryMarkdown?: string;
}

export interface Project {
  id: string;
  slug: string;
  title: string;
  summary: string;
  dates: string;
  stack: string[];
  links: Link[];
  categories: Category[];
  cover?: Picture;
  video?: Video;
  hue: number;
  featured: boolean;
  /** `/projects/<slug>` when the project has a case study, otherwise its first link. */
  href?: string;
  hasPage: boolean;
  /** The case study's address (`/projects/<slug>`, `/fr/projects/<slug>`), when the project has one. */
  path?: string;
  /** The project's address in OvertCMS (`publicUrl`), which Core's sitemap and llms files list it under. */
  corePath?: string;
  /** Written in this model's language. False when the project falls back to the default language's entry. */
  local: boolean;
  markdown?: string;
  related: Post[];
  updatedAt: string;
}

export interface Milestone {
  id: string;
  title: string;
  category?: Category;
  /** Icon drawn when there is no logo: the category's icon. */
  icon: string;
  date: string;
  dateLabel: string;
  location?: string;
  description?: string;
  logo?: Picture;
  links: Link[];
}

export interface Post {
  id: string;
  slug: string;
  title: string;
  summary?: string;
  date: string;
  hideDate: boolean;
  categories: Category[];
  cover?: Figure;
  seo: Seo;
  href: string;
  /** The post's address in OvertCMS (`publicUrl`, normally the same as `href`). */
  corePath?: string;
  markdown: string;
  related: Post[];
  publishedAt?: string;
  updatedAt: string;
}

interface BlockBase {
  /** Position in the page's block list, for stable ids. */
  index: number;
  /** DOM id of the section: the block's anchor, or the slug of the one category it shows. */
  anchor?: string;
  heading?: string;
}
export type Block =
  | (BlockBase & { type: "hero"; text?: string; availability?: Profile["availability"]; location?: string })
  | (BlockBase & { type: "text"; html: string; markdown: string })
  | (BlockBase & { type: "photos"; photos: Photo[] })
  | (BlockBase & { type: "experience"; items: Experience[] })
  | (BlockBase & { type: "skills"; skills: string[] })
  | (BlockBase & { type: "projects"; badge?: string; introHtml: string; intro?: string; items: Project[]; more?: Link })
  | (BlockBase & { type: "timeline"; badge?: string; introHtml: string; intro?: string; items: Milestone[]; more?: Link })
  | (BlockBase & { type: "posts"; introHtml: string; intro?: string; items: Post[]; dateStyle: "iso" | "long" | "hidden"; more?: Link })
  | (BlockBase & { type: "contact"; badge?: string; html: string })
  | (BlockBase & { type: "links"; links: Link[] })
  | (BlockBase & { type: "image"; image: Figure });

export interface Page {
  id: string;
  slug: string;
  title: string;
  /** "/" for the home page, "/<slug>" for every other page. */
  path: string;
  isHome: boolean;
  seo: Seo;
  /** Meta description: the page's SEO description, else its title block's intro, else the site description. */
  description: string;
  blocks: Block[];
  /** The page's address in OvertCMS (`publicUrl`): Core lists the home page under its slug. */
  corePath?: string;
  updatedAt: string;
}

/** `index` is the item's position in Site settings › Dock. */
export type DockItem =
  | { kind: "link"; index: number; href: string; label: string; icon: string; external: boolean }
  | { kind: "divider"; index: number }
  | { kind: "theme"; index: number };

export interface Model {
  sourceKind: "delivery" | "seed";
  /** This model's language, the site's languages and where its pages live in the others. */
  i18n: I18n;
  settings: Settings;
  profile: Profile;
  /** Every visible page, the home page first. */
  pages: Page[];
  home?: Page;
  dock: DockItem[];
  categories: Category[];
  photos: Photo[];
  socials: Social[];
  experiences: Experience[];
  projects: Project[];
  milestones: Milestone[];
  posts: Post[];
  site: Site | null;
  /** Search and AI visibility, from OvertCMS Visibility settings (see `visibility.ts`). */
  visibility: Visibility;
  redirects: Redirect[];
  /** Absolute URLs of external social links, used for JSON-LD `sameAs`. */
  sameAs: string[];
}

/** Where an uploaded media value is served: the build's static copy. */
export interface MediaRef {
  src: string;
  type?: string;
}
export type MediaResolver = (value: unknown) => MediaRef | undefined;

/**
 * The raw content the model is built from: what Core's Delivery API (or the seed) returns. Entries
 * of every language may be mixed: each says its `locale` and translation group. The singletons take
 * one entry or one per language.
 */
export interface ModelInput {
  sourceKind: "delivery" | "seed";
  settings: SingletonOf<"settings"> | SingletonOf<"settings">[] | null;
  profile: SingletonOf<"profile"> | SingletonOf<"profile">[] | null;
  pages: EntryOf<"pages">[];
  categories: EntryOf<"categories">[];
  photos: EntryOf<"photos">[];
  socialLinks: EntryOf<"social_links">[];
  experiences: EntryOf<"experiences">[];
  projects: EntryOf<"projects">[];
  milestones: EntryOf<"milestones">[];
  posts: EntryOf<"posts">[];
  site: Site | null;
  /** What the content source knows of OvertCMS Visibility settings; null for Core's defaults. */
  visibility: VisibilitySource | null;
  redirects: Redirect[];
  /** Resolves uploaded image and video values to the address pages use. */
  media: MediaResolver;
}

/** Slugs the site itself uses at the top level; a page with one of them gets no route. Language codes are reserved too. */
export const RESERVED_SLUGS = new Set(["404", "index", "media"]);

/** Every language's model, built by `buildModels()`. */
export interface SiteModels {
  /** The default language's model: the site at the root. */
  default: Model;
  /** Every language of the site, the default first. */
  locales: string[];
  /** Each language's model. */
  byLocale: Map<string, Model>;
}

/** One language's view of the content: one settings and one profile entry, references resolved for it. */
type LocaleInput = Omit<ModelInput, "settings" | "profile"> & { settings: SingletonOf<"settings"> | null; profile: SingletonOf<"profile"> | null };

/** A page, post or case study with an address. */
interface Route {
  id: string;
  href: string;
  title: string;
}

interface LocaleContext {
  i18n: I18n;
  /** Any entry id to the id of the same entry in this language (its translation, or its fallback). */
  alias: Map<string, string>;
  /** The default-language address of a page, post or case study with no translation in this language. */
  fallback: (id: string) => Route | undefined;
  /** Slugs a page of this language cannot use. */
  reserved: Set<string>;
  /** The site's Visibility, the same in every language. */
  visibility: Visibility;
}

const PHOTO_RATIOS: Record<string, string> = { square: "1 / 1", landscape: "4 / 3", portrait: "3 / 4", wide: "16 / 9" };
const LABEL_KEYS: (keyof Labels)[] = [
  "skip_to_content", "present", "on_this_page", "older", "newer", "more_projects", "related_posts", "today", "days_ago", "weeks_ago",
  "months_ago", "years_ago", "open_to_work", "limited", "booked", "footer_credit", "footer_llms", "footer_rss",
];

const orderValue = (n: number | undefined) => (typeof n === "number" ? n : Number.MAX_SAFE_INTEGER);
const time = (d: string | undefined) => parseDate(d)?.getTime() ?? 0;
const trim = (value: string | undefined) => value?.trim() || undefined;

/** An uploaded image, else the `<name>_url` sample address, else nothing (components draw a fallback). */
function pictureOf(media: MediaResolver, upload: unknown, url: string | undefined, fallbackAlt: string): Picture | undefined {
  const uploaded = media(upload)?.src;
  const alt = (upload as { alt?: string } | undefined)?.alt?.trim() || fallbackAlt;
  if (uploaded) return { src: uploaded, alt };
  const href = url?.trim();
  return href ? { src: href, alt: fallbackAlt } : undefined;
}

/** A `media` component: the upload (with its own alt text) or the image URL, with the caption. */
function figureOf(resolve: MediaResolver, media: MediaComponent | undefined): Figure | undefined {
  if (!media) return undefined;
  const alt = media.alt?.trim() ?? "";
  const pic = pictureOf(resolve, media.image, media.image_url, alt);
  if (!pic) return undefined;
  return { src: pic.src, alt: resolve(media.image) ? (media.image?.alt?.trim() || alt) : alt, caption: trim(media.caption) };
}

function videoOf(media: MediaResolver, upload: unknown, url: string | undefined): Video | undefined {
  const uploaded = media(upload);
  if (uploaded) return { src: uploaded.src, type: uploaded.type };
  const href = url?.trim();
  if (!href) return undefined;
  return { src: href, type: /\.webm(\?|$)/i.test(href) ? "video/webm" : /\.mp4(\?|$)/i.test(href) ? "video/mp4" : undefined };
}

function seoFrom(media: MediaResolver, value: SeoComponent | undefined): Seo {
  return {
    title: trim(value?.title),
    description: trim(value?.description),
    image: pictureOf(media, value?.image, value?.image_url, "")?.src,
    noindex: value?.noindex === true,
  };
}

/**
 * Builds the site model of one language (the default language when `locale` is left out) from raw
 * entries. Pure: no fetching and no file system. `site.ts` feeds it from Core (or the seed file)
 * after copying media into the build.
 */
export async function buildModel(input: ModelInput, locale?: string): Promise<Model> {
  const models = await buildModels(input);
  return (locale !== undefined ? models.byLocale.get(locale) : undefined) ?? models.default;
}

/**
 * Builds the model of every language of the site from raw entries of every language, and links
 * them: each model knows where each of its pages lives in the other languages (`model.i18n`).
 * With one language this is exactly the model the site has always had.
 */
export async function buildModels(input: ModelInput): Promise<SiteModels> {
  const defaultLocale = input.visibility?.public?.site.defaultLocale || input.site?.defaultLocale || siteConfig.locale;
  const locales = siteLocales(defaultLocale, input.site?.locales ?? input.visibility?.public?.site.locales);
  const multilingual = locales.length > 1;
  // Every page, post and project as Core addresses them (hidden ones too): Core's files are matched against them.
  const visibility = resolveVisibility(
    input.visibility,
    [...input.pages, ...input.posts, ...input.projects].map((e) => ({ postType: e.postType, publicUrl: e.publicUrl })),
    (assetId) => input.media({ assetId })?.src,
  );
  const t = new Translations(defaultLocale, locales);
  const settingsAll = singletons(input.settings);
  const profileAll = singletons(input.profile);
  const all = [settingsAll, profileAll, input.pages, input.categories, input.photos, input.socialLinks, input.experiences, input.projects, input.milestones, input.posts];
  const groupById = new Map<string, string>();
  for (const list of all) for (const e of list) groupById.set(e.id, groupOf(e));

  const built = new Map<string, { model: Model; routes: Route[] }>();
  for (const locale of locales) {
    const view: LocaleInput = {
      ...input,
      settings: t.single(settingsAll, locale),
      profile: t.single(profileAll, locale),
      // Pages and posts exist in a language only when translated into it.
      pages: t.own(input.pages, locale),
      posts: t.own(input.posts, locale),
      // Everything else falls back to the default language, entry by entry.
      categories: t.merged(input.categories, locale),
      photos: t.merged(input.photos, locale),
      socialLinks: t.merged(input.socialLinks, locale),
      experiences: t.merged(input.experiences, locale),
      projects: t.merged(input.projects, locale),
      milestones: t.merged(input.milestones, locale),
    };
    const views = [singletons(view.settings), singletons(view.profile), view.pages, view.categories, view.photos, view.socialLinks, view.experiences, view.projects, view.milestones, view.posts];
    const fallbacks = locale === defaultLocale ? undefined : new Map(built.get(defaultLocale)!.routes.map((r) => [groupById.get(r.id) ?? r.id, r]));
    built.set(
      locale,
      await buildLocale(view, {
        i18n: { locale, defaultLocale, locales, prefix: prefixOf(locale, defaultLocale), multilingual, homes: {}, alternates: {} },
        alias: multilingual ? t.aliases(all, views) : new Map(),
        fallback: (id) => fallbacks?.get(groupById.get(id) ?? id),
        // A default-language page named like a language would sit where that language's home page is.
        reserved: locale === defaultLocale ? new Set([...RESERVED_SLUGS, ...locales.slice(1), ...locales.slice(1).map((l) => l.toLowerCase())]) : RESERVED_SLUGS,
        visibility,
      }),
    );
  }

  if (multilingual) {
    // Where each page lives in every language: by translation group, and the home pages by role.
    const homes: Record<string, string> = {};
    const byGroup = new Map<string, Map<string, string>>();
    for (const [locale, { model, routes }] of built) {
      if (model.home) homes[locale] = model.home.path;
      byGroup.set(locale, new Map(routes.map((r) => [groupById.get(r.id) ?? r.id, r.href])));
    }
    for (const [locale, { model, routes }] of built) {
      model.i18n.homes = homes;
      for (const r of routes) {
        const group = groupById.get(r.id) ?? r.id;
        const alternates: Alternate[] =
          model.home?.id === r.id
            ? locales.flatMap((l) => (homes[l] ? [{ locale: l, href: homes[l]! }] : []))
            : locales.flatMap((l) => {
                const href = l === locale ? r.href : byGroup.get(l)!.get(group);
                return href ? [{ locale: l, href }] : [];
              });
        // A page that exists in one language only has no alternates (and no hreflang links).
        if (alternates.length > 1) model.i18n.alternates[r.href] = alternates;
      }
    }
  }

  const byLocale = new Map([...built].map(([locale, b]) => [locale, b.model]));
  return { default: byLocale.get(defaultLocale)!, locales, byLocale };
}

/** One language's model, from that language's view of the content. */
async function buildLocale(input: LocaleInput, ctx: LocaleContext): Promise<{ model: Model; routes: Route[] }> {
  const { i18n, alias, fallback } = ctx;
  const prefix = i18n.prefix;
  /** The language dates are written in: undefined (the template's own style) for the default language. */
  const dateLang = dateLocale(i18n);
  /** Written in this language (in another language's model, an entry may fall back to the default language's). */
  const local = (entry: { locale?: string }) => i18n.locale === i18n.defaultLocale || entry.locale === i18n.locale;
  /** A reference's id, moved to this language's entry (the target's translation, or its fallback). */
  const refOf = (value: unknown): string | undefined => {
    const id = refId(value);
    return id === undefined ? undefined : (alias.get(id) ?? id);
  };
  const ids = (value: unknown): string[] => (Array.isArray(value) ? value.map(refOf).filter((id): id is string => Boolean(id)) : []);
  /** Looks up referenced ids in a map, keeping their order and dropping missing (hidden, unpublished) ones. */
  const pick = <T>(value: unknown, map: Map<string, T>): T[] => ids(value).flatMap((id) => (map.has(id) ? [map.get(id)!] : []));
  const {
    settings: settingsEntry,
    profile: profileEntry,
    pages: pageEntries,
    categories: categoryEntries,
    photos: photoEntries,
    socialLinks: socialEntries,
    experiences: experienceEntries,
    projects: projectEntries,
    milestones: milestoneEntries,
    posts: postEntries,
    site,
    redirects,
  } = input;
  const { visibility } = ctx;
  const media = input.media;
  const picture = (upload: unknown, url: string | undefined, fallbackAlt: string) => pictureOf(media, upload, url, fallbackAlt);
  const figure = (value: MediaComponent | undefined) => figureOf(media, value);
  const video = (upload: unknown, url: string | undefined) => videoOf(media, upload, url);
  const seoOf = (value: SeoComponent | undefined) => seoFrom(media, value);

  // Settings and labels ---------------------------------------------------------------------
  const s = settingsEntry?.data;
  const rawLabels = s?.labels ?? {};
  const labels = Object.fromEntries(LABEL_KEYS.map((key) => [key, rawLabels[key]?.trim() ?? ""])) as Labels;
  const p = profileEntry?.data;
  const name = p?.name?.trim() || siteConfig.name;
  const headline = trim(p?.headline);
  const theme = s?.theme_default ?? siteConfig.theme.default;
  const settings: Settings = {
    theme,
    showThemeToggle: s?.show_theme_toggle !== false,
    showDock: s?.show_dock !== false,
    showAvailability: s?.show_availability === true,
    postDate: s?.post_date ?? "relative",
    showContents: s?.show_contents !== false,
    showPager: s?.show_pager !== false,
    notFound: { title: s?.not_found_title?.trim() || "404", text: trim(s?.not_found_text) },
    description: visibility.description || headline || siteConfig.description,
    labels,
    ago: { today: labels.today, days: labels.days_ago, weeks: labels.weeks_ago, months: labels.months_ago, years: labels.years_ago },
  };

  // Profile ---------------------------------------------------------------------------------
  const availabilityWord: Record<Availability, string> = { open: labels.open_to_work, limited: labels.limited, booked: labels.booked };
  const state = p?.availability;
  const note = state ? p?.availability_note?.trim() || availabilityWord[state] : "";
  const profile: Profile = {
    name,
    headline,
    avatar: picture(p?.avatar, p?.avatar_url, name),
    monogram: monogram(name),
    skills: (p?.skills ?? []).map((skill) => String(skill).trim()).filter(Boolean),
    location: trim(p?.location),
    availability: state && note ? { state, note } : undefined,
    email: trim(p?.email),
  };
  settings.shareImage = visibility.ogImage || siteConfig.ogImage || profile.avatar?.src || undefined;

  // Categories ------------------------------------------------------------------------------
  const categories: Category[] = categoryEntries
    .flatMap((entry) => {
      const d = entry.data;
      if (!d.title?.trim()) return [];
      return [
        {
          id: entry.id,
          slug: d.slug?.trim() || entry.slug,
          title: d.title.trim(),
          description: trim(d.description),
          icon: d.icon,
          meaning: d.meaning ?? "none",
          order: orderValue(d.order),
          hidden: d.hidden === true,
        },
      ];
    })
    .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const categoryOf = (value: unknown) => categoryById.get(refOf(value) ?? "");
  const categoryIndex = (c: Category | undefined) => (c ? categories.indexOf(c) : categories.length);

  // Photos and social links ------------------------------------------------------------------
  const photos: Photo[] = [...photoEntries]
    .filter((e) => e.data.hidden !== true)
    .sort((a, b) => orderValue(a.data.order) - orderValue(b.data.order))
    .flatMap((entry) => {
      const d = entry.data;
      const pic = picture(d.image, d.image_url, d.alt?.trim() ?? "");
      if (!pic) return [];
      return [{ id: entry.id, src: pic.src, alt: d.alt?.trim() || pic.alt, ratio: PHOTO_RATIOS[d.shape ?? ""] }];
    });
  const photoById = new Map(photos.map((photo) => [photo.id, photo]));

  const socials: Social[] = [...socialEntries]
    .filter((e) => e.data.hidden !== true)
    .sort((a, b) => orderValue(a.data.order) - orderValue(b.data.order))
    .flatMap((entry) => {
      const label = entry.data.label?.trim();
      const href = entry.data.url?.trim();
      if (!label || !href) return [];
      return [{ id: entry.id, label, href, external: isExternal(href), icon: entry.data.icon ?? "website" }];
    });
  const socialById = new Map(socials.map((social) => [social.id, social]));

  // Posts (first, because projects, milestones and links point at them) ----------------------
  const postEntriesById = new Map<string, EntryOf<"posts">>();
  const posts: Post[] = postEntries
    .filter((e) => e.data.hidden !== true)
    .flatMap((entry) => {
      const d = entry.data;
      if (!d.title || !entry.slug) return [];
      postEntriesById.set(entry.id, entry);
      return [
        {
          id: entry.id,
          slug: entry.slug,
          title: d.title,
          summary: trim(d.summary),
          date: d.published_on ?? entry.publishedAt?.slice(0, 10) ?? "",
          hideDate: d.hide_date === true,
          categories: pick(d.categories, categoryById).filter((c) => !c.hidden),
          cover: figure(d.cover),
          seo: seoOf(d.seo),
          href: `${prefix}/blog/${entry.slug}`,
          corePath: entry.publicUrl || undefined,
          markdown: d.body_markdown ?? "",
          related: [],
          publishedAt: entry.publishedAt,
          updatedAt: entry.updatedAt,
        },
      ];
    })
    .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
  const postById = new Map(posts.map((post) => [post.id, post]));
  for (const post of posts) post.related = pick(postEntriesById.get(post.id)?.data.related, postById).filter((r) => r.id !== post.id);

  // Pages are needed to resolve links, so collect their paths before anything links to them.
  const homeId = refOf(s?.home_page);
  const visiblePages = pageEntries.filter((e) => e.id === homeId || e.data.hidden !== true);
  const homeEntry = visiblePages.find((e) => e.id === homeId) ?? visiblePages.find((e) => (e.data.slug ?? e.slug) === "home");
  const pathById = new Map<string, string>();
  for (const entry of visiblePages) {
    const slug = (entry.data.slug ?? entry.slug).trim();
    if (entry === homeEntry) pathById.set(entry.id, prefix || "/");
    else if (slug && !ctx.reserved.has(slug)) pathById.set(entry.id, `${prefix}/${slug}`);
  }

  // Projects ----------------------------------------------------------------------------------
  const projectEntriesById = new Map<string, EntryOf<"projects">>();
  const projectPath = new Map<string, string>();
  for (const entry of projectEntries) {
    // A project that falls back to the default language keeps its default-language case study.
    if (entry.data.hidden !== true && entry.data.title && entry.slug && entry.data.body_markdown?.trim()) projectPath.set(entry.id, `${local(entry) ? prefix : ""}/projects/${entry.slug}`);
  }

  /**
   * A `link` component: the referenced post, project or page when it is visible (its default-language
   * address when it has no translation in this language), else the web address.
   */
  const linkOf = (l: LinkComponent | undefined): Link | undefined => {
    const label = l?.label?.trim();
    if (!label) return undefined;
    const target = refOf(l?.entry);
    const href = (target && (postById.get(target)?.href ?? projectPath.get(target) ?? pathById.get(target) ?? fallback(target)?.href)) || l?.url?.trim();
    if (!href) return undefined;
    return { label, href, external: isExternal(href), note: trim(l?.note) };
  };
  const linksOf = (list: LinkComponent[] | undefined) => (list ?? []).flatMap((l) => linkOf(l) ?? []);

  const present = labels.present;
  const projects: Project[] = projectEntries
    .filter((e) => e.data.hidden !== true)
    .sort((a, b) => orderValue(a.data.order) - orderValue(b.data.order) || time(b.data.start_date) - time(a.data.start_date))
    .flatMap((entry) => {
      const d = entry.data;
      if (!d.title || !entry.slug) return [];
      projectEntriesById.set(entry.id, entry);
      const links = linksOf(d.links);
      const hasPage = projectPath.has(entry.id);
      return [
        {
          id: entry.id,
          slug: entry.slug,
          title: d.title,
          summary: d.summary?.trim() ?? "",
          dates: formatMonthRange(d.start_date, d.end_date, d.is_active, present, dateLang),
          stack: (d.stack ?? []).map((item) => String(item).trim()).filter(Boolean),
          links,
          categories: pick(d.categories, categoryById).filter((c) => !c.hidden),
          cover: picture(d.cover, d.cover_url, `${d.title} screenshot`),
          video: video(d.video, d.video_url),
          hue: hueOf(d.title),
          featured: d.featured === true,
          hasPage,
          path: projectPath.get(entry.id),
          corePath: entry.publicUrl || undefined,
          local: local(entry),
          href: hasPage ? projectPath.get(entry.id) : links[0]?.href,
          markdown: hasPage ? d.body_markdown : undefined,
          related: pick(d.related_posts, postById),
          updatedAt: entry.updatedAt,
        },
      ];
    });
  const projectById = new Map(projects.map((project) => [project.id, project]));

  // Experiences -------------------------------------------------------------------------------
  const experiences: Experience[] = (
    await Promise.all(
      experienceEntries
        .filter((e) => e.data.hidden !== true && e.data.organization)
        .map(async (entry): Promise<Experience> => {
          const d = entry.data;
          const url = trim(d.url);
          const summary = trim(d.summary_markdown);
          return {
            id: entry.id,
            category: categoryOf(d.category),
            organization: d.organization!,
            role: trim(d.role),
            location: trim(d.location),
            dates: formatMonthRange(d.start_date, d.end_date, d.is_current, present, dateLang),
            startDate: d.start_date,
            order: d.order,
            logo: picture(d.logo, d.logo_url, d.organization!),
            href: url,
            external: isExternal(url),
            summaryMarkdown: summary,
            summaryHtml: summary ? (await renderMarkdown(summary, `${entry.id}:${entry.updatedAt}`)).html : "",
          };
        }),
    )
  ).sort(
    (a, b) =>
      categoryIndex(a.category) - categoryIndex(b.category) ||
      orderValue(a.order) - orderValue(b.order) ||
      time(b.startDate) - time(a.startDate),
  );
  const experienceById = new Map(experiences.map((e) => [e.id, e]));

  // Milestones --------------------------------------------------------------------------------
  const milestones: Milestone[] = [...milestoneEntries]
    .filter((e) => e.data.hidden !== true)
    .sort((a, b) => time(b.data.date) - time(a.data.date) || orderValue(a.data.order) - orderValue(b.data.order))
    .flatMap((entry) => {
      const d = entry.data;
      if (!d.title) return [];
      const category = categoryOf(d.category);
      return [
        {
          id: entry.id,
          title: d.title,
          category,
          icon: category?.icon ?? "flag",
          date: d.date ?? "",
          dateLabel: d.date_label?.trim() || formatMonthYear(d.date, dateLang),
          location: trim(d.location),
          description: trim(d.description),
          logo: picture(d.logo, d.logo_url, d.title),
          links: linksOf(d.links),
        },
      ];
    });
  const milestoneById = new Map(milestones.map((m) => [m.id, m]));

  // Blocks ------------------------------------------------------------------------------------
  /** Items of the picked categories (empty = all). Items in a hidden category only show when picked one by one. */
  const inCategories = <T extends { category?: Category }>(items: T[], filter: unknown): T[] => {
    const wanted = pick(filter, categoryById);
    if (ids(filter).length === 0) return items.filter((item) => !item.category?.hidden);
    const visible = new Set(wanted.filter((c) => !c.hidden).map((c) => c.id));
    return items.filter((item) => item.category && visible.has(item.category.id));
  };
  const inAnyCategory = <T extends { categories: Category[] }>(items: T[], filter: unknown): T[] => {
    if (ids(filter).length === 0) return items;
    const visible = new Set(pick(filter, categoryById).filter((c) => !c.hidden).map((c) => c.id));
    return items.filter((item) => item.categories.some((c) => visible.has(c.id)));
  };
  /** The one visible category a block shows, for its default anchor and intro. */
  const soleCategory = (filter: unknown) => {
    const list = ids(filter);
    return list.length === 1 ? categoryById.get(list[0]!) : undefined;
  };
  const limited = <T>(items: T[], limit: number | undefined) => (typeof limit === "number" && limit > 0 ? items.slice(0, limit) : items);
  const moreLink = (label: string | undefined, page: unknown, all: number, shown: number): Link | undefined => {
    const target = refOf(page) ?? "";
    const href = pathById.get(target) ?? fallback(target)?.href;
    const text = label?.trim();
    return text && href && all > shown ? { label: text, href, external: false } : undefined;
  };

  type RawBlock = NonNullable<PagesData["blocks"]>[number];
  async function block(raw: RawBlock, index: number): Promise<Block | null> {
    if (raw.hidden === true) return null;
    const base = { index, anchor: trim(raw.anchor), heading: trim(raw.heading) };
    switch (raw.type) {
      case "hero":
        return {
          ...base,
          type: "hero",
          heading: base.heading ?? profile.name,
          text: trim(raw.text) ?? profile.headline,
          availability: settings.showAvailability ? profile.availability : undefined,
          location: profile.location,
        };
      case "text": {
        const markdown = raw.body_markdown?.trim();
        if (!markdown) return null;
        const { html } = await renderMarkdown(markdown, `text:${markdown.length}:${hueOf(markdown)}`);
        return { ...base, type: "text", html, markdown };
      }
      case "photos": {
        const chosen = ids(raw.photos).length ? pick(raw.photos, photoById) : photos;
        return chosen.length ? { ...base, type: "photos", photos: chosen } : null;
      }
      case "experience": {
        const items = ids(raw.items).length ? pick(raw.items, experienceById) : inCategories(experiences, raw.categories);
        const sole = ids(raw.items).length ? undefined : soleCategory(raw.categories);
        return items.length ? { ...base, anchor: base.anchor ?? sole?.slug, type: "experience", items } : null;
      }
      case "skills":
        return profile.skills.length ? { ...base, type: "skills", skills: profile.skills } : null;
      case "projects": {
        const picked = ids(raw.items).length > 0;
        const all = picked ? pick(raw.items, projectById) : inAnyCategory(projects, raw.categories);
        let pool = all;
        if (!picked && raw.show !== "all") {
          const featured = pool.filter((project) => project.featured);
          if (featured.length) pool = featured;
        }
        const items = limited(pool, raw.limit);
        const sole = picked ? undefined : soleCategory(raw.categories);
        const intro = trim(raw.intro_markdown) ?? sole?.description;
        return items.length
          ? {
              ...base,
              anchor: base.anchor ?? sole?.slug,
              type: "projects",
              badge: trim(raw.badge),
              intro,
              introHtml: await renderInline(intro),
              items,
              // "All projects" shows when the linked page lists more than this block does.
              more: moreLink(raw.link_label, raw.link_page, all.length, items.length),
            }
          : null;
      }
      case "timeline": {
        const picked = ids(raw.items).length > 0;
        const pool = picked ? pick(raw.items, milestoneById) : inCategories(milestones, raw.categories);
        const items = limited(pool, raw.limit);
        const sole = picked ? undefined : soleCategory(raw.categories);
        const intro = trim(raw.intro_markdown) ?? sole?.description;
        return items.length
          ? {
              ...base,
              anchor: base.anchor ?? sole?.slug,
              type: "timeline",
              badge: trim(raw.badge),
              intro,
              introHtml: await renderInline(intro),
              items,
              more: moreLink(raw.link_label, raw.link_page, pool.length, items.length),
            }
          : null;
      }
      case "posts": {
        const pool = inAnyCategory(posts, raw.categories);
        const items = limited(pool, raw.limit);
        const intro = trim(raw.intro_markdown);
        return items.length
          ? {
              ...base,
              anchor: base.anchor ?? soleCategory(raw.categories)?.slug,
              type: "posts",
              intro,
              introHtml: await renderInline(intro),
              items,
              dateStyle: raw.date_style ?? "iso",
              more: moreLink(raw.link_label, raw.link_page, pool.length, items.length),
            }
          : null;
      }
      case "contact": {
        const html = await renderInline(trim(raw.body_markdown));
        return html ? { ...base, type: "contact", badge: trim(raw.badge), html } : null;
      }
      case "links": {
        const links = linksOf(raw.links);
        return links.length ? { ...base, type: "links", links } : null;
      }
      case "image": {
        const image = figure(raw.image);
        return image ? { ...base, type: "image", image } : null;
      }
      default:
        return null;
    }
  }

  /** Gives every block a unique anchor on its page, so repeated blocks never share an id. */
  function uniqueAnchors(blocks: Block[]): Block[] {
    const seen = new Map<string, number>();
    return blocks.map((b) => {
      const anchor = b.anchor ? slugify(b.anchor) : "";
      if (!anchor) return { ...b, anchor: undefined };
      const n = (seen.get(anchor) ?? 0) + 1;
      seen.set(anchor, n);
      return { ...b, anchor: n === 1 ? anchor : `${anchor}-${n}` };
    });
  }

  const pages: Page[] = [];
  for (const entry of visiblePages) {
    const path = pathById.get(entry.id);
    if (!path) continue;
    const d = entry.data;
    const blocks = uniqueAnchors((await Promise.all((d.blocks ?? []).map(block))).filter((b): b is Block => b !== null));
    const seo = seoOf(d.seo);
    // Without a hero, the first block is the page's title block and its intro describes the page.
    const lead = blocks.some((b) => b.type === "hero") ? undefined : blocks[0];
    const leadIntro = lead && "intro" in lead ? lead.intro : undefined;
    pages.push({
      id: entry.id,
      slug: (d.slug ?? entry.slug).trim(),
      title: d.title?.trim() || entry.slug,
      path,
      isHome: entry === homeEntry,
      seo,
      description: seo.description || leadIntro || settings.description,
      blocks,
      corePath: entry.publicUrl || undefined,
      updatedAt: entry.updatedAt,
    });
  }
  pages.sort((a, b) => Number(b.isHome) - Number(a.isHome));
  const pageById = new Map(pages.map((page) => [page.id, page]));

  // Dock --------------------------------------------------------------------------------------
  const dockItems: DockItem[] = [];
  if (settings.showDock) {
    for (const [index, item] of (s?.dock ?? []).entries()) {
      if (item.hidden === true) continue;
      if (item.type === "divider") dockItems.push({ kind: "divider", index });
      else if (item.type === "theme_toggle") {
        if (settings.showThemeToggle) dockItems.push({ kind: "theme", index });
      } else if (item.type === "page") {
        // The page in this language, else its default-language page.
        const target = refOf(item.page) ?? "";
        const page = pageById.get(target) ?? fallback(target);
        if (page) dockItems.push({ kind: "link", index, href: "path" in page ? page.path : page.href, label: item.label?.trim() || page.title, icon: item.icon ?? "file", external: false });
      } else if (item.type === "social") {
        const social = socialById.get(refOf(item.link) ?? "");
        if (social) dockItems.push({ kind: "link", index, href: social.href, label: social.label, icon: social.icon, external: social.external });
      } else if (item.type === "link") {
        const label = item.label?.trim();
        const href = item.url?.trim();
        if (label && href) dockItems.push({ kind: "link", index, href, label, icon: item.icon ?? "website", external: isExternal(href) });
      }
    }
  }
  // Dividers only ever sit between two buttons, whatever is hidden around them.
  const dock: DockItem[] = [];
  for (const item of dockItems) {
    if (item.kind === "divider" && (dock.length === 0 || dock.at(-1)!.kind === "divider")) continue;
    dock.push(item);
  }
  while (dock.at(-1)?.kind === "divider") dock.pop();

  const model: Model = {
    sourceKind: input.sourceKind,
    i18n,
    settings,
    profile,
    pages,
    home: pages.find((page) => page.isHome),
    dock,
    categories,
    photos,
    socials,
    experiences,
    projects,
    milestones,
    posts,
    site,
    visibility,
    redirects,
    sameAs: [...new Set(socials.filter((social) => social.external).map((social) => social.href))],
  };
  const routes: Route[] = [
    ...pages.map((p) => ({ id: p.id, href: p.path, title: p.title })),
    ...posts.map((p) => ({ id: p.id, href: p.href, title: p.title })),
    ...projects.flatMap((p) => (p.hasPage && p.local ? [{ id: p.id, href: p.path!, title: p.title }] : [])),
  ];
  return { model, routes };
}
