import type { LabelsComponent, MediaComponent, SeoComponent } from "./cms";
import { refId, refIds, type EntryOf, type Redirect, type SingletonOf, type Site } from "./delivery";
import { resolveVisibility, type Visibility, type VisibilitySource } from "./visibility";
import { formatDayMonth, formatListDate, formatMetric, formatMonthYear, formatPostDate, formatRange, isExternal, parseDate, type DateStyle } from "./format";
import { dateLocale, groupOf, prefixOf, siteLocales, singletons, Translations, type Alternate, type I18n } from "./i18n";
import { renderInline } from "./markdown";
import { siteConfig, type ThemePreference } from "../site.config";

export type { Alternate, I18n, LanguageLink } from "./i18n";
export { alternatesOf, dateLocale, languageLinks, languageName } from "./i18n";

/**
 * The Ledger content model, shaped for rendering. Pure: it takes the entries as Delivery returns
 * them and returns everything the pages need. `site.ts` feeds it from OvertCMS or the seed file at
 * build time.
 *
 * Pages are lists of blocks. References (categories, rows, posts, pages) are resolved here by id
 * from the collections passed in; a reference to something missing, hidden or unpublished is
 * skipped.
 *
 * Languages: a site with several languages gets one model per language (`buildModels`). The default
 * language is at the root; every other one is at `/<locale>` with the same address shapes
 * (`/fr`, `/fr/<page>`, `/fr/writing/<post>`), each translation under its own slug. Pages and posts
 * exist in a language only when translated into it. Site settings and the profile fall back to the
 * default language's, and so does each row and category without a translation. A reference to a
 * page or post that has no translation links to the default language's. Translations are matched
 * by `translationGroupId` (else the entry's own id); see `src/lib/i18n.ts`.
 */

export interface Row {
  id: string;
  title: string;
  note?: string;
  href?: string;
  external: boolean;
  /** Right-hand column text, for example "2019 – 2022" or "48.6M". */
  meta?: string;
  /** Long form of the meta for tooltips and screen readers, for example "48,600,000 weekly downloads". */
  metaLabel?: string;
  /** ISO date when the meta is a date, for `<time datetime>`. */
  metaDate?: string;
  /** Metric rows: the compact figure, its spoken form and the exact count for the tooltip. */
  tally?: { brief: string; label: string; title: string };
  /** The trailing "more" row, set in the muted colour. */
  more?: boolean;
  children: Row[];
}

export interface More {
  href: string;
  label: string;
  count: number;
}

export interface Picture {
  src: string;
  alt: string;
  caption?: string;
}

/** One labelled list of rows, as the ledger draws it. */
export interface Group {
  /** The heading id is `section-<id>`. */
  id: string;
  label?: string;
  rows: Row[];
  more?: More;
  /** Titles and figures only, no notes (lists of posts). */
  bare?: boolean;
  /** `id` of the section element, from the block's Anchor. */
  anchor?: string;
}

/** `at` is the block's position in the page's `blocks` field, hidden and empty blocks included. */
export type Block =
  | { kind: "text"; at: number; id: string; label?: string; anchor?: string; markdown: string; html: string }
  | { kind: "list"; at: number; source: "rows" | "posts" | "links"; group: Group; description?: string }
  | { kind: "archive"; at: number; groups: Group[]; count: number; showCount: boolean; anchor?: string }
  | { kind: "image"; at: number; id: string; label?: string; anchor?: string; picture: Picture };

export interface Seo {
  title?: string;
  description?: string;
  image?: string;
  noindex: boolean;
}

export interface Page {
  id: string;
  slug: string;
  title: string;
  href: string;
  home: boolean;
  blocks: Block[];
  /** Right of the title on inner pages, for example "5 posts". */
  meta?: string;
  seo: Seo;
  /** The page's address in OvertCMS (`publicUrl`), which Core's sitemap and llms.txt list it under. */
  corePath?: string;
  updatedAt: string;
  /** Lists posts, so it changes whenever a post does (sitemap `lastmod`). */
  listsPosts: boolean;
}

export interface Post {
  id: string;
  slug: string;
  title: string;
  summary?: string;
  date: string;
  /**
   * The date as the post's header writes it, in the page's language: "16 January, 2026" in the
   * default language, "16 janvier 2026" in French. `postMainHtml` falls back to the default style.
   */
  dateLabel?: string;
  hideDate: boolean;
  href: string;
  markdown: string;
  categoryIds: string[];
  cover?: Picture;
  related: Row[];
  seo: Seo;
  /** The post's address in OvertCMS (`publicUrl`, normally the same as `href`). */
  corePath?: string;
  publishedAt?: string;
  updatedAt: string;
}

export interface Profile {
  name: string;
  headline?: string;
  email?: string;
  /** The default description: OvertCMS Visibility's, then `site.config.ts`. */
  description: string;
  avatar?: { src: string; alt: string };
}

export type Labels = Required<LabelsComponent>;

export interface NavLink {
  label: string;
  href: string;
  external: boolean;
  /** The item's position in Site settings' `navigation` field, hidden and empty items included. */
  at: number;
}

/** Switches and choices from Site settings. */
export interface Settings {
  theme: ThemePreference;
  showThemeToggle: boolean;
  showDuck: boolean;
  showDate: boolean;
  dateFormat: string;
  /** The language today's date beside the duck is written in; unset in the default language, which keeps its own style. */
  dateLocale?: string;
  showContents: boolean;
  nav: NavLink[];
}

export interface NotFound {
  title: string;
  text?: string;
  label?: string;
  rows: Row[];
}

export interface Model {
  sourceKind: "delivery" | "seed";
  /** This model's language, the site's languages and where each page lives in the others. */
  i18n: I18n;
  profile: Profile;
  settings: Settings;
  labels: Labels;
  /** The home page, or undefined when Site settings point nowhere. */
  home?: Page;
  /** Every other visible page, each built at `/<slug>`. */
  pages: Page[];
  /** The page with the post archive (normally /writing), for llms.txt and the feed. */
  archive?: Page;
  notFound: NotFound;
  /** Default share image: OvertCMS Visibility's, then `site.config.ts`, then the portrait. */
  shareImage?: string;
  posts: Post[];
  site: Site | null;
  /** Search and AI visibility, from OvertCMS Visibility settings (see `visibility.ts`). */
  visibility: Visibility;
  redirects: Redirect[];
  /** Absolute URLs of external rows, used for JSON-LD `sameAs`. */
  sameAs: string[];
}

/** Slugs a page cannot use: they would overwrite files the site already builds. */
export const RESERVED_SLUGS = new Set(["index", "media", "samples", "404"]);

/**
 * Used only when Site settings leave an interface word empty (or do not exist yet). The seeded
 * Site settings hold the same words, and editors change them there.
 */
export const FALLBACK_LABELS: Labels = {
  skip_link: "Skip to content",
  back: "home",
  theme_dark: "Dark mode",
  theme_light: "Light mode",
  credit: "Inspired by",
  llms: "llms.txt",
  rss: "RSS",
  contents: "Contents",
  more_posts: "All writing",
  more_rows: "See all",
  present: "Present",
  post_one: "post",
  post_many: "posts",
  undated: "Undated",
  min_read: "min read",
  counted_by: "counted by",
  related: "Related",
  empty_heading: "Empty",
  empty_text: "",
  replay: "Replay",
  pause: "Pause",
  play: "Play",
  new_note: "A new note at {x}%, {y}%",
};

type RowEntry = EntryOf<"rows">;
type PageEntry = EntryOf<"pages">;
type CategoryEntry = EntryOf<"categories">;
type BlockData = NonNullable<PageEntry["data"]["blocks"]>[number];

/**
 * The entries and site data the model is built from, in the shape the Delivery API returns. Entries
 * of every language may be mixed: each model takes its own language's (by `locale`), and the
 * singletons may be given as one entry or as one per language.
 */
export interface ModelInput {
  sourceKind: Model["sourceKind"];
  profile: SingletonOf<"profile"> | SingletonOf<"profile">[] | null;
  settings: SingletonOf<"settings"> | SingletonOf<"settings">[] | null;
  pages: PageEntry[];
  categories: CategoryEntry[];
  rows: RowEntry[];
  posts: EntryOf<"posts">[];
  site: Site | null;
  /** What the content source knows of OvertCMS Visibility settings; null for Core's defaults. */
  visibility: VisibilitySource | null;
  redirects: Redirect[];
}

export interface ModelOptions {
  /** Address of an uploaded image or file value, or undefined when it is empty or unavailable. */
  mediaUrl: (value: unknown) => string | undefined;
}

/** Every language's model: the default language's (at the root) and each other one's (at `/<locale>`). */
export interface SiteModels {
  default: Model;
  /** The site's languages, the default first. */
  locales: string[];
  byLocale: Map<string, Model>;
}

/** One language's view of the input: its own entries, with the fallbacks already applied. */
type LocaleInput = Omit<ModelInput, "profile" | "settings"> & {
  profile: SingletonOf<"profile"> | null;
  settings: SingletonOf<"settings"> | null;
};

/** A page or post that has an address in a language. */
interface Route {
  id: string;
  href: string;
  title: string;
}

interface LocaleContext {
  i18n: I18n;
  /** Any entry's id → the id of the entry this language uses for its translation group. */
  alias: Map<string, string>;
  /** The default language's page or post for an entry this language has no translation of. */
  fallback: (id: string) => Route | undefined;
  /** Slugs a page cannot use in this language. */
  reserved: Set<string>;
  /** The site's Visibility, the same in every language. */
  visibility: Visibility;
}

const clean = (value: string | undefined) => value?.trim() || undefined;

function byOrder(a: { data: { order?: number } }, b: { data: { order?: number } }): number {
  return (a.data.order ?? Number.MAX_SAFE_INTEGER) - (b.data.order ?? Number.MAX_SAFE_INTEGER);
}

function rowCompare(a: RowEntry, b: RowEntry): number {
  const order = byOrder(a, b);
  if (order !== 0) return order;
  return (parseDate(b.data.start_date)?.getTime() ?? 0) - (parseDate(a.data.start_date)?.getTime() ?? 0);
}

/** Turns a label into an id fragment: "Side projects" → "side-projects". */
function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-");
}

/**
 * Shapes the content of one language for rendering: the default language when `locale` is left out
 * (or is not one of the site's). With one language this is the model the site has always had.
 */
export async function buildModel(input: ModelInput, options: ModelOptions, locale?: string): Promise<Model> {
  const models = await buildModels(input, options);
  return (locale !== undefined ? models.byLocale.get(locale) : undefined) ?? models.default;
}

/**
 * Shapes the content of every language of the site, and links the languages: each model knows
 * where each of its pages lives in the others (`model.i18n`).
 */
export async function buildModels(input: ModelInput, options: ModelOptions): Promise<SiteModels> {
  const defaultLocale = input.visibility?.public?.site.defaultLocale || input.site?.defaultLocale || siteConfig.locale;
  const locales = siteLocales(defaultLocale, input.site?.locales ?? input.visibility?.public?.site.locales);
  const multilingual = locales.length > 1;
  // Every page and post as Core addresses them (hidden ones too): Core's files are matched against them.
  const visibility = resolveVisibility(
    input.visibility,
    [...input.pages, ...input.posts].map((e) => ({ postType: e.postType, publicUrl: e.publicUrl })),
    (assetId) => options.mediaUrl({ assetId }),
  );
  const t = new Translations(defaultLocale, locales);
  const settingsAll = singletons(input.settings);
  const profileAll = singletons(input.profile);
  const all = [settingsAll, profileAll, input.pages, input.categories, input.rows, input.posts];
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
      // Rows and categories fall back to the default language, entry by entry.
      categories: t.merged(input.categories, locale),
      rows: t.merged(input.rows, locale),
    };
    const views = [singletons(view.settings), singletons(view.profile), view.pages, view.categories, view.rows, view.posts];
    const fallbacks = locale === defaultLocale ? undefined : new Map(built.get(defaultLocale)!.routes.map((r) => [groupById.get(r.id) ?? r.id, r]));
    built.set(
      locale,
      await buildLocale(view, options, {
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
      if (model.home) homes[locale] = model.home.href;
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
async function buildLocale(input: LocaleInput, options: ModelOptions, ctx: LocaleContext): Promise<{ model: Model; routes: Route[] }> {
  const { i18n, alias, fallback } = ctx;
  const prefix = i18n.prefix;
  /** A reference's id, moved to this language's entry (the target's translation, or its fallback). */
  const refOf = (value: unknown): string | undefined => {
    const id = refId(value);
    return id === undefined ? undefined : (alias.get(id) ?? id);
  };
  const refsOf = (value: unknown): string[] => refIds(value).map((id) => alias.get(id) ?? id);
  /** The language dates are written in: undefined (the template's own style) for the default language. */
  const dateLang = dateLocale(i18n);
  const { mediaUrl } = options;
  const { profile: profileEntry, settings: settingsEntry, site, redirects } = input;
  const { visibility } = ctx;
  const { pages: pageEntries, categories: categoryEntries, rows: rowEntries, posts: postEntries } = input;

  function picture(media: MediaComponent | undefined): Picture | undefined {
    if (!media) return undefined;
    const src = mediaUrl(media.image) || clean(media.image_url);
    if (!src) return undefined;
    return { src, alt: media.image?.alt?.trim() || clean(media.alt) || "", caption: clean(media.caption) };
  }

  function seoOf(seo: SeoComponent | undefined): Seo {
    return {
      title: clean(seo?.title),
      description: clean(seo?.description),
      image: mediaUrl(seo?.share_image) || clean(seo?.share_image_url),
      noindex: Boolean(seo?.noindex),
    };
  }

  const s: Partial<SingletonOf<"settings">["data"]> = settingsEntry?.data ?? {};
  const labels = { ...FALLBACK_LABELS };
  for (const [key, value] of Object.entries(s.labels ?? {})) {
    if (typeof value === "string" && value.trim() && key in labels) labels[key as keyof Labels] = value.trim();
  }
  const theme: ThemePreference =
    s.theme_default === "light" || s.theme_default === "dark" || s.theme_default === "system" ? s.theme_default : siteConfig.theme.default;

  /* ------------------------------------------------------------------ categories */

  const categoryById = new Map<string, CategoryEntry>(categoryEntries.map((c) => [c.id, c]));
  const shownCategory = (id: string | undefined) => Boolean(id && categoryById.get(id) && !categoryById.get(id)!.data.hidden);
  /** A block's category filter: null shows everything; an empty list (all picked are hidden or gone) shows nothing. */
  const filterOf = (value: unknown): string[] | null => {
    const ids = refsOf(value);
    return ids.length ? ids.filter(shownCategory) : null;
  };

  /* ------------------------------------------------------------------ pages (addresses first: rows and posts link to them) */

  const homeId = refOf(s.home_page);
  const pageById = new Map<string, PageEntry>();
  const pageHref = new Map<string, string>();
  for (const entry of pageEntries) {
    if (entry.data.hidden || !entry.data.title) continue;
    const slug = clean(entry.data.slug) ?? entry.slug;
    const home = entry.id === homeId;
    if (!home && (!slug || ctx.reserved.has(slug))) continue;
    pageById.set(entry.id, entry);
    pageHref.set(entry.id, home ? prefix || "/" : `${prefix}/${slug}`);
  }

  /* ------------------------------------------------------------------ posts */

  const postHref = (slug: string) => `${prefix}/writing/${slug}`;
  const shownPosts = postEntries.filter((p) => !p.data.hidden && p.data.title && p.slug);
  const shownPostIds = new Set(shownPosts.map((p) => p.id));
  const posts: Post[] = shownPosts
    .map((entry): Post => {
      const d = entry.data;
      const date = d.published_on ?? entry.publishedAt?.slice(0, 10) ?? "";
      return {
        id: entry.id,
        slug: entry.slug,
        title: d.title!,
        summary: clean(d.summary),
        date,
        dateLabel: formatPostDate(date, dateLang),
        hideDate: Boolean(d.hide_date),
        href: postHref(entry.slug),
        markdown: d.body_markdown ?? "",
        categoryIds: refsOf(d.categories),
        cover: picture(d.cover),
        related: [],
        seo: seoOf(d.seo),
        corePath: entry.publicUrl || undefined,
        publishedAt: entry.publishedAt,
        updatedAt: entry.updatedAt,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
  const postById = new Map(posts.map((p) => [p.id, p]));

  // Related posts show on both sides of the link (Core refuses reference cycles, so it is set once).
  const relatedIds = new Map<string, string[]>(posts.map((p) => [p.id, []]));
  for (const entry of shownPosts) {
    for (const other of refsOf(entry.data.related)) {
      if (other === entry.id || !shownPostIds.has(other)) continue;
      relatedIds.get(entry.id)!.push(other);
      relatedIds.get(other)!.push(entry.id);
    }
  }
  for (const post of posts) {
    post.related = [...new Set(relatedIds.get(post.id))].map((id) => {
      const other = postById.get(id)!;
      return { id: other.id, title: other.title, href: other.href, external: false, children: [] };
    });
  }

  /* ------------------------------------------------------------------ rows */

  const rowEntryById = new Map<string, RowEntry>(rowEntries.map((r) => [r.id, r]));
  const parentOf = (row: RowEntry) => {
    const id = refOf(row.data.parent);
    return id && id !== row.id ? rowEntryById.get(id) : undefined;
  };
  const categoryOf = (row: RowEntry): string | undefined => refOf(row.data.category) ?? (parentOf(row) ? refOf(parentOf(row)!.data.category) : undefined);
  // Hidden rows, rows under a hidden row and rows in a hidden category are left out.
  const rowShown = (row: RowEntry): boolean => {
    if (row.data.hidden || !row.data.title) return false;
    const parent = parentOf(row);
    if (parent && (parent.data.hidden || !parent.data.title)) return false;
    const category = categoryOf(row);
    return !category || !categoryById.has(category) || shownCategory(category);
  };
  const shownRows = rowEntries.filter(rowShown).sort(rowCompare);
  /** A sub-row hangs under a shown parent that is not itself a sub-row; anything else stands alone. */
  const nestedUnder = (row: RowEntry) => {
    const parent = parentOf(row);
    return parent && rowShown(parent) && !parentOf(parent) ? parent : undefined;
  };

  /** The row's post or page in this language, else the default language's, else its web address. */
  const rowHref = (row: RowEntry): string | undefined => {
    const postId = refOf(row.data.post) ?? "";
    const post = postById.get(postId)?.href ?? fallback(postId)?.href;
    if (post) return post;
    const pageId = refOf(row.data.page) ?? "";
    const page = pageHref.get(pageId) ?? fallback(pageId)?.href;
    if (page) return page;
    return clean(row.data.url);
  };

  const metaFor = (style: string, row: RowEntry): Pick<Row, "meta" | "metaLabel" | "metaDate" | "tally"> => {
    const d = row.data;
    switch (style) {
      case "range":
        return { meta: formatRange(d.start_date, d.end_date, d.is_current, labels.present) || undefined };
      case "metric": {
        const m = formatMetric(d.metric);
        if (!m) return {};
        const what = d.metric_label?.trim();
        const asOf = formatDayMonth(row.updatedAt, dateLang);
        return {
          meta: m.short,
          metaLabel: [m.long, what].filter(Boolean).join(" "),
          tally: {
            brief: m.short,
            label: ["About", m.short, what].filter(Boolean).join(" "),
            title: `${[m.long, what].filter(Boolean).join(" ")}${asOf ? `, ${labels.counted_by} ${asOf}` : ""}.`,
          },
        };
      }
      case "date":
        return { meta: formatMonthYear(d.start_date, dateLang) || undefined, metaDate: d.start_date };
      case "text":
        return { meta: d.meta_text || undefined };
      default:
        return {};
    }
  };

  const shownInBlocks = new Set<string>();
  const toRow = (entry: RowEntry, style: string, children: RowEntry[]): Row => {
    shownInBlocks.add(entry.id);
    const href = rowHref(entry);
    return {
      id: entry.id,
      title: entry.data.title!,
      note: clean(entry.data.note),
      href,
      external: isExternal(href),
      ...metaFor(style, entry),
      children: children.map((child) => toRow(child, style, [])),
    };
  };
  const childrenOf = (parent: RowEntry) => shownRows.filter((r) => nestedUnder(r)?.id === parent.id);

  /** Rows of a Rows block: picked one by one, or every top-level row in its categories. */
  const rowsOf = (block: Extract<BlockData, { type: "rows" }>): RowEntry[] => {
    const picked = refsOf(block.rows);
    if (picked.length) {
      return [...new Set(picked)].flatMap((id) => {
        const row = rowEntryById.get(id);
        return row && rowShown(row) ? [row] : [];
      });
    }
    const filter = filterOf(block.categories);
    const rank = (row: RowEntry) => {
      const category = categoryById.get(categoryOf(row) ?? "");
      return category ? (category.data.order ?? Number.MAX_SAFE_INTEGER - 1) : Number.MAX_SAFE_INTEGER;
    };
    return shownRows
      .filter((row) => !nestedUnder(row) && (filter === null || filter.includes(categoryOf(row) ?? "")))
      .sort((a, b) => rank(a) - rank(b) || rowCompare(a, b));
  };

  /* ------------------------------------------------------------------ blocks */

  const postsIn = (categories: unknown) => {
    const filter = filterOf(categories);
    return filter === null ? posts : posts.filter((p) => p.categoryIds.some((c) => filter.includes(c)));
  };
  const postRow = (post: Post, style: DateStyle, long = false): Row => {
    const meta = post.hideDate ? "" : formatListDate(post.date, style, dateLang);
    return {
      id: post.id,
      title: post.title,
      href: post.href,
      external: false,
      meta: meta || undefined,
      metaDate: meta ? post.date : undefined,
      ...(long && meta ? { metaLabel: formatPostDate(post.date, dateLang) } : {}),
      children: [],
    };
  };
  const dateStyle = (value: string | undefined, fallback: DateStyle): DateStyle =>
    value === "month_year" || value === "day_month" || value === "long" || value === "year" || value === "none" ? value : fallback;
  const moreTo = (page: unknown, label: string | undefined, fallback: string, count: number): More | undefined => {
    const target = refOf(page) ?? "";
    const href = pageHref.get(target) ?? ctx.fallback(target)?.href;
    return href ? { href, label: clean(label) ?? fallback, count } : undefined;
  };

  async function blocksOf(entry: PageEntry): Promise<{ blocks: Block[]; meta?: string; listsPosts: boolean }> {
    const used = new Set<string>();
    const unique = (base: string) => {
      let id = base || "block";
      for (let n = 2; used.has(id); n++) id = `${base || "block"}-${n}`;
      used.add(id);
      return id;
    };
    const blocks: Block[] = [];
    let meta: string | undefined;
    let listsPosts = false;
    for (const [at, block] of (entry.data.blocks ?? []).entries()) {
      if (block.hidden) continue;
      const label = clean(block.type === "archive" ? undefined : block.heading);
      const anchor = clean(block.anchor);
      const id = unique(anchor ?? slugify(label ?? block.type));
      switch (block.type) {
        case "text": {
          const markdown = block.body?.trim() ?? "";
          if (markdown) blocks.push({ kind: "text", at, id, label, anchor, markdown, html: await renderInline(markdown) });
          break;
        }
        case "rows": {
          const style = block.meta_style ?? "range";
          const top = rowsOf(block);
          const limit = block.limit && block.limit > 0 ? block.limit : top.length;
          const rows = top.slice(0, limit).map((row) => toRow(row, style, childrenOf(row)));
          if (!rows.length) break;
          const more = top.length > limit ? moreTo(block.more_page, block.more_label, labels.more_rows, top.length) : undefined;
          const categories = refsOf(block.rows).length ? [] : (filterOf(block.categories) ?? []);
          const description = categories.length === 1 ? clean(categoryById.get(categories[0]!)?.data.description) : undefined;
          blocks.push({ kind: "list", at, source: "rows", group: { id, label, rows, more, anchor }, description });
          break;
        }
        case "posts": {
          listsPosts = true;
          const list = postsIn(block.categories);
          const limit = block.limit && block.limit > 0 ? block.limit : list.length;
          const rows = list.slice(0, limit).map((post) => postRow(post, dateStyle(block.date_style, "month_year")));
          if (!rows.length) break;
          const more = list.length > limit ? moreTo(block.more_page, block.more_label, labels.more_posts, list.length) : undefined;
          blocks.push({ kind: "list", at, source: "posts", group: { id, label, rows, more, bare: true, anchor } });
          break;
        }
        case "archive": {
          listsPosts = true;
          const list = postsIn(block.categories);
          const style = dateStyle(block.date_style, "day_month");
          const groups: Group[] = [];
          if (block.group_by === "none") {
            const heading = clean(block.heading);
            if (list.length) groups.push({ id: unique(anchor ?? slugify(heading ?? "archive")), label: heading, rows: list.map((p) => postRow(p, style, true)), bare: true });
          } else {
            const years = new Map<string, Row[]>();
            for (const post of list) {
              const date = parseDate(post.date);
              const year = date ? String(date.getUTCFullYear()) : labels.undated;
              years.set(year, [...(years.get(year) ?? []), postRow(post, style, true)]);
            }
            for (const [year, rows] of years) groups.push({ id: unique(slugify(year)), label: year, rows, bare: true });
          }
          if (groups[0]) groups[0].anchor = anchor;
          const showCount = block.show_count !== false;
          if (showCount && meta === undefined) meta = `${list.length} ${list.length === 1 ? labels.post_one : labels.post_many}`;
          blocks.push({ kind: "archive", at, groups, count: list.length, showCount, anchor });
          break;
        }
        case "links": {
          const rows: Row[] = (block.links ?? []).flatMap((link, n) => {
            const title = clean(link.label);
            const href = clean(link.url);
            return title ? [{ id: `${id}-${n}`, title, note: clean(link.note), href, external: isExternal(href), children: [] }] : [];
          });
          if (rows.length) blocks.push({ kind: "list", at, source: "links", group: { id, label, rows, anchor } });
          break;
        }
        case "image": {
          const pic = picture(block.image);
          if (pic) blocks.push({ kind: "image", at, id, label, anchor, picture: pic });
          break;
        }
      }
    }
    return { blocks, meta, listsPosts };
  }

  const pages: Page[] = [];
  let home: Page | undefined;
  for (const entry of pageById.values()) {
    const { blocks, meta, listsPosts } = await blocksOf(entry);
    const page: Page = {
      id: entry.id,
      slug: clean(entry.data.slug) ?? entry.slug,
      title: entry.data.title!,
      href: pageHref.get(entry.id)!,
      home: entry.id === homeId,
      blocks,
      meta,
      seo: seoOf(entry.data.seo),
      corePath: entry.publicUrl || undefined,
      updatedAt: entry.updatedAt,
      listsPosts,
    };
    if (page.home) home = page;
    else pages.push(page);
  }
  pages.sort((a, b) => a.slug.localeCompare(b.slug));
  const archive = pages.find((p) => p.blocks.some((b) => b.kind === "archive")) ?? (home?.blocks.some((b) => b.kind === "archive") ? home : undefined);

  // JSON-LD `sameAs`: every external row the site shows, in row order.
  const sameAs = shownRows.flatMap((row) => {
    const href = rowHref(row);
    return shownInBlocks.has(row.id) && isExternal(href) ? [href!] : [];
  });

  /* ------------------------------------------------------------------ profile, navigation, not-found page */

  const p = profileEntry?.data;
  const name = p?.name?.trim() || siteConfig.name;
  const avatarSrc = mediaUrl(p?.avatar) || clean(p?.avatar_url);
  const profile: Profile = {
    name,
    headline: clean(p?.headline),
    email: clean(p?.email),
    description: visibility.description || siteConfig.description,
    avatar: avatarSrc ? { src: avatarSrc, alt: p?.avatar?.alt || name } : undefined,
  };

  const nav: NavLink[] = (s.navigation ?? []).flatMap((item, at): NavLink[] => {
    if (item.type === "page") {
      // The page in this language, else the default language's.
      const id = refOf(item.page) ?? "";
      const href = pageHref.get(id) ?? fallback(id)?.href;
      const label = clean(item.label) ?? pageById.get(id)?.data.title ?? fallback(id)?.title;
      return href && label ? [{ label, href, external: false, at }] : [];
    }
    const label = clean(item.label);
    const href = clean(item.url);
    return label && href ? [{ label, href, external: isExternal(href), at }] : [];
  });

  const nf = s.not_found;
  const notFound: NotFound = {
    title: clean(nf?.title) ?? "404",
    text: clean(nf?.text),
    label: clean(nf?.label),
    rows: (nf?.links ?? []).flatMap((link, n) => {
      const title = clean(link.label);
      const href = clean(link.url);
      return title ? [{ id: `not-found-${n}`, title, note: clean(link.note), href, external: isExternal(href), children: [] }] : [];
    }),
  };

  const shareImage = visibility.ogImage || siteConfig.ogImage || profile.avatar?.src || undefined;

  const model: Model = {
    sourceKind: input.sourceKind,
    i18n,
    profile,
    settings: {
      theme,
      showThemeToggle: s.show_theme_toggle !== false,
      showDuck: s.show_duck !== false,
      showDate: s.show_date !== false,
      dateFormat: s.date_format ?? "day_month",
      ...(dateLang ? { dateLocale: dateLang } : {}),
      showContents: s.show_contents !== false,
      nav,
    },
    labels,
    home,
    pages,
    archive,
    notFound,
    shareImage,
    posts,
    site,
    visibility,
    redirects,
    sameAs: [...new Set(sameAs)],
  };
  const routes: Route[] = [
    ...(home ? [{ id: home.id, href: home.href, title: home.title }] : []),
    ...pages.map((p) => ({ id: p.id, href: p.href, title: p.title })),
    ...posts.map((p) => ({ id: p.id, href: p.href, title: p.title })),
  ];
  return { model, routes };
}
