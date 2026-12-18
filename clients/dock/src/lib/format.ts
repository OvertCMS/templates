/** Escapes text for HTML and XML. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Parses a `YYYY-MM-DD` date or an ISO timestamp as a UTC date. */
export function parseDate(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

const monthYear = new Intl.DateTimeFormat("en", { month: "short", year: "numeric", timeZone: "UTC" });
const usLongDate = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

const localized = new Map<string, Intl.DateTimeFormat>();

/**
 * The date format to use: the template's own (`fallback`) when `locale` is left out, which is how
 * the default language writes dates, else the same parts written the way `locale` writes them
 * ("janv. 2026", "25 décembre 2025"). A language tag Intl does not know keeps the template's own.
 */
function dateFormat(fallback: Intl.DateTimeFormat, locale: string | undefined, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  if (!locale) return fallback;
  const key = `${locale} ${JSON.stringify(options)}`;
  let format = localized.get(key);
  if (!format) {
    try {
      format = new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" });
    } catch {
      format = fallback;
    }
    localized.set(key, format);
  }
  return format;
}

/** "Jan 2026"; in another language, that language's own ("janv. 2026"). */
export function formatMonthYear(value: string | undefined, locale?: string): string {
  const date = parseDate(value);
  return date ? dateFormat(monthYear, locale, { month: "short", year: "numeric" }).format(date) : "";
}

/** "December 25, 2025"; in another language, that language's own ("25 décembre 2025"). */
export function formatLongDate(value: string | undefined, locale?: string): string {
  const date = parseDate(value);
  return date ? dateFormat(usLongDate, locale, { day: "numeric", month: "long", year: "numeric" }).format(date) : "";
}

export function isExternal(href: string | undefined): boolean {
  return Boolean(href && /^(?:https?:)?\/\//i.test(href));
}

/**
 * "Jan 2023 - Present", "Jun 2020 - Dec 2022", "Mar 2021" (the reference uses a spaced hyphen).
 * `present` is the CMS word for an ongoing range; `locale` writes the months in another language.
 */
export function formatMonthRange(start: string | undefined, end: string | undefined, current: boolean | undefined, present: string, locale?: string): string {
  const from = formatMonthYear(start, locale);
  const to = current ? present : formatMonthYear(end, locale);
  if (from && to && from !== to) return `${from} - ${to}`;
  return from || to || "";
}

/** A stable 0–359 hue for any string, so generated covers and monograms never change between builds. */
export function hueOf(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash) % 360;
}

/** "Acme & Co." → "AC", "Example Institute of Technology" → "EI", "Notes" → "NO". */
export function monogram(value: string): string {
  const words = value
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w && !/^(of|the|and|for|de|la|&)$/i.test(w));
  if (words.length >= 2) return (words[0]![0]! + words[1]![0]!).toUpperCase();
  const word = words[0] ?? value;
  return word.slice(0, 2).toUpperCase();
}

/** Lowercase, dash-separated token for ids. */
export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** The CMS words around a relative date; `{n}` stands for the number. Empty words leave that part out. */
export interface AgoWords {
  today: string;
  days: string;
  weeks: string;
  months: string;
  years: string;
}

/** "8mo ago", relative to the build, or "" when the matching word is empty. */
export function formatAgo(value: string | undefined, words: AgoWords, now: Date = new Date()): string {
  const date = parseDate(value);
  if (!date) return "";
  const days = Math.floor((now.getTime() - date.getTime()) / 86_400_000);
  const fill = (word: string, n: number) => word.replaceAll("{n}", String(n));
  if (days < 1) return words.today;
  if (days < 7) return fill(words.days, days);
  if (days < 30) return fill(words.weeks, Math.floor(days / 7));
  if (days < 365) return fill(words.months, Math.floor(days / 30));
  return fill(words.years, Math.floor(days / 365));
}

export type PostDateStyle = "relative" | "long" | "iso" | "hidden";

/**
 * A post date in the chosen style: "December 25, 2025 (8mo ago)", "December 25, 2025", "2025-12-25"
 * or "". `locale` writes the long date in another language; the relative words are the CMS's.
 */
export function formatPostDate(value: string | undefined, style: PostDateStyle, words: AgoWords, locale?: string): string {
  if (!value || style === "hidden") return "";
  if (style === "iso") return value.slice(0, 10);
  const long = formatLongDate(value, locale);
  if (style === "long") return long;
  const ago = formatAgo(value, words);
  return ago ? `${long} (${ago})` : long;
}

const LINK_BRANDS: [string, RegExp][] = [
  ["github", /(^|\.)github\./],
  ["gitlab", /(^|\.)gitlab\./],
  ["youtube", /(^|\.)(youtube\.|youtu\.be$)/],
];

/** Icon for a link pill: a brand glyph for code and video hosts, a globe for other sites, a page for paths. */
export function linkIcon(href: string): string {
  try {
    const host = new URL(href).hostname.replace(/^www\./, "");
    for (const [icon, pattern] of LINK_BRANDS) if (pattern.test(host)) return icon;
    return "website";
  } catch {
    return "file";
  }
}
