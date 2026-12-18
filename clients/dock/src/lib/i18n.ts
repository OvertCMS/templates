/**
 * Languages. OvertCMS keeps one entry per language: entries carry a `locale`, and the translations
 * of one entry share a translation group (`translationGroupId`, or the source entry's own id). The
 * default language lives at the root of the site; every other language gets a `/<locale>` prefix
 * on the same route shapes (`/fr`, `/fr/blog/<slug>`, `/fr/projects/<slug>`, `/fr/<page>`). A language's home page
 * is `/fr`, without a trailing slash, as the site writes every address.
 *
 * Pure TypeScript with no imports, shared by `model.ts` and `site.ts`.
 */

/** An entry as Delivery returns it. Cores before translation groups leave `translationGroupId` out. */
export interface Translatable {
  id: string;
  locale?: string;
  translationGroupId?: string;
}

/** One language's address of a page: `href` is a site path such as `/fr/blog/bonjour`. */
export interface Alternate {
  locale: string;
  href: string;
}

/** One entry of the language switch. */
export interface LanguageLink {
  locale: string;
  /** The language's own name, for example "Français". */
  label: string;
  href: string;
  current: boolean;
}

/** The languages of one model, and where its pages live in the others. */
export interface I18n {
  /** This model's language: `<html lang>` and the language switch's current entry. */
  locale: string;
  /** The site's default language, served from the root. */
  defaultLocale: string;
  /** Every language of the site, the default first. */
  locales: string[];
  /** "" for the default language, "/fr" for French. */
  prefix: string;
  /** More than one language: the switch, hreflang links and the sitemap's alternates show. */
  multilingual: boolean;
  /** Each language's home page; a language whose home page has no translation is left out. */
  homes: Record<string, string>;
  /** Every page of this model by path: the same page in each language that has it, in site order (itself included). */
  alternates: Record<string, Alternate[]>;
}

/** The group an entry and its translations share. */
export const groupOf = (entry: Translatable): string => entry.translationGroupId || entry.id;

/** Path prefix of a language: "" for the default language, else "/<locale>". */
export const prefixOf = (locale: string, defaultLocale: string): string => (locale === defaultLocale ? "" : `/${locale}`);

/**
 * The language a model's dates are written in: undefined for the default language, which keeps the
 * template's own date style, else the page's language ("fr" writes "16 janvier 2026").
 */
export function dateLocale(i18n: Pick<I18n, "locale" | "defaultLocale">): string | undefined {
  return i18n.locale === i18n.defaultLocale ? undefined : i18n.locale;
}

/** The site's languages: the default first, then the others in the site's order, without repeats. */
export function siteLocales(defaultLocale: string, locales: readonly string[] | undefined): string[] {
  return [...new Set([defaultLocale, ...(locales ?? [])].map((l) => l?.trim()).filter((l): l is string => Boolean(l)))];
}

/** A language's name in that language, for example "Français" for "fr". */
export function languageName(locale: string): string {
  try {
    const name = new Intl.DisplayNames([locale], { type: "language" }).of(locale);
    if (name && name !== locale) return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
  } catch {
    // Not a language tag Intl knows.
  }
  return locale.toUpperCase();
}

/** The page at `path` in every language that has it, in site order (the current language included). */
export function alternatesOf(i18n: I18n, path: string): Alternate[] {
  return i18n.multilingual ? (i18n.alternates[path] ?? []) : [];
}

/**
 * The language switch for the page at `path`: every language of the site, each linking to this
 * page's translation when there is one, else to that language's home page. A language with
 * neither is left out. Empty for a single-language site.
 */
export function languageLinks(i18n: I18n, path: string): LanguageLink[] {
  if (!i18n.multilingual) return [];
  const here = alternatesOf(i18n, path);
  return i18n.locales.flatMap((locale) => {
    const current = locale === i18n.locale;
    const href = current ? path : (here.find((a) => a.locale === locale)?.href ?? i18n.homes[locale]);
    return href ? [{ locale, label: languageName(locale), href, current }] : [];
  });
}

/**
 * Splits languages out of mixed entries. An entry belongs to one of the site's other languages when
 * its `locale` says so; anything else (the default language, an empty or unknown locale) belongs to
 * the default language, exactly as a single-language site has always read it.
 */
export class Translations {
  private readonly others: Set<string>;

  constructor(
    readonly defaultLocale: string,
    readonly locales: string[],
  ) {
    this.others = new Set(locales.filter((l) => l !== defaultLocale));
  }

  localeOf(entry: Translatable): string {
    return entry.locale && this.others.has(entry.locale) ? entry.locale : this.defaultLocale;
  }

  /** The entries written in `locale` only (pages and posts: no translation, no route). */
  own<T extends Translatable>(list: readonly T[], locale: string): T[] {
    return list.filter((e) => this.localeOf(e) === locale);
  }

  /**
   * One entry per translation group: the one in `locale`, else the default language's. Keeps the
   * default language's order; entries written only in `locale` follow.
   */
  merged<T extends Translatable>(list: readonly T[], locale: string): T[] {
    if (locale === this.defaultLocale) return this.own(list, locale);
    const mine = new Map<string, T>();
    for (const e of list) if (this.localeOf(e) === locale && !mine.has(groupOf(e))) mine.set(groupOf(e), e);
    const out: T[] = [];
    const used = new Set<T>();
    for (const e of list) {
      if (this.localeOf(e) !== this.defaultLocale) continue;
      const translation = mine.get(groupOf(e));
      if (translation) used.add(translation);
      out.push(translation ?? e);
    }
    for (const e of mine.values()) if (!used.has(e)) out.push(e);
    return out;
  }

  /** A singleton in `locale`, else the default language's, else whatever there is. */
  single<T extends Translatable>(list: readonly T[], locale: string): T | null {
    return list.find((e) => this.localeOf(e) === locale) ?? list.find((e) => this.localeOf(e) === this.defaultLocale) ?? list[0] ?? null;
  }

  /**
   * Maps the id of any entry to the id of the same entry in a language's view (its translation, or
   * the default-language entry it falls back to). Ids that need no change are left out.
   */
  aliases(lists: readonly (readonly Translatable[])[], views: readonly (readonly Translatable[])[]): Map<string, string> {
    const chosen = new Map<string, string>();
    for (const view of views) for (const e of view) chosen.set(groupOf(e), e.id);
    const alias = new Map<string, string>();
    for (const list of lists) {
      for (const e of list) {
        const id = chosen.get(groupOf(e));
        if (id && id !== e.id) alias.set(e.id, id);
      }
    }
    return alias;
  }
}

/** Normalises a singleton input: one entry, several (one per language) or none. */
export function singletons<T>(value: T | readonly T[] | null | undefined): T[] {
  if (value === null || value === undefined) return [];
  return Array.isArray(value) ? [...(value as readonly T[])] : [value as T];
}
