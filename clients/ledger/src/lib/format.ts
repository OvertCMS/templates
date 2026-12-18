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
const longDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

const localized = new Map<string, Intl.DateTimeFormat | null>();

/**
 * The same parts of a date written the way `locale` writes them ("janv. 2026", "16 janvier 2026"),
 * for pages in a language other than the default. Undefined when `locale` is left out (the default
 * language keeps the template's own date style) or is a tag Intl does not know.
 */
function localFormat(locale: string | undefined, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat | undefined {
  if (!locale) return undefined;
  const key = `${locale} ${JSON.stringify(options)}`;
  if (!localized.has(key)) {
    try {
      localized.set(key, new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }));
    } catch {
      localized.set(key, null);
    }
  }
  return localized.get(key) ?? undefined;
}

/** "Jan 2026"; in another language, that language's own ("janv. 2026"). */
export function formatMonthYear(value: string | undefined, locale?: string): string {
  const date = parseDate(value);
  return date ? (localFormat(locale, { month: "short", year: "numeric" }) ?? monthYear).format(date) : "";
}

/** "16 January 2026" */
export function formatLongDate(value: string | undefined, locale?: string): string {
  const date = parseDate(value);
  return date ? (localFormat(locale, { day: "numeric", month: "long", year: "numeric" }) ?? longDate).format(date) : "";
}

export function year(value: string | undefined): number | undefined {
  return parseDate(value)?.getUTCFullYear();
}

/** "2019 – 2022", "2025 – Present", "2024". `present` is the word for ongoing ranges (Site settings). */
export function formatRange(start: string | undefined, end: string | undefined, current: boolean | undefined, present: string): string {
  const from = year(start);
  const to = current ? present : year(end);
  if (from && to && String(from) !== String(to)) return `${from} – ${to}`;
  return String(from ?? to ?? "");
}

const full = new Intl.NumberFormat("en");

/** 48600000 → "48.6M", 86400 → "86K", 4200 → "4.2K", with the full number for tooltips. */
export function formatMetric(value: number | undefined): { short: string; long: string } | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const trim = (n: number, digits: number) => n.toFixed(digits).replace(/\.0$/, "");
  const short =
    value >= 1e6 ? `${trim(value / 1e6, 1)}M` : value >= 1e3 ? `${trim(value / 1e3, value < 1e4 ? 1 : 0)}K` : String(Math.round(value));
  return { short, long: full.format(value) };
}

/** "7 December"; in another language, that language's own ("7 décembre"). */
export function formatDayMonth(value: string | undefined, locale?: string): string {
  const date = parseDate(value);
  if (!date) return "";
  const local = localFormat(locale, { day: "numeric", month: "long" });
  return local ? local.format(date) : `${date.getUTCDate()} ${date.toLocaleString("en-GB", { month: "long", timeZone: "UTC" })}`;
}

export function isExternal(href: string | undefined): boolean {
  return Boolean(href && /^(?:https?:)?\/\//i.test(href));
}

export function readingMinutes(words: number): number {
  return Math.max(1, Math.round(words / 230));
}

/** "16 January, 2026", the reference's long date; in another language, that language's own ("16 janvier 2026"). */
export function formatPostDate(value: string | undefined, locale?: string): string {
  const date = parseDate(value);
  if (!date) return "";
  const local = localFormat(locale, { day: "numeric", month: "long", year: "numeric" });
  return local ? local.format(date) : `${date.getUTCDate()} ${date.toLocaleString("en-GB", { month: "long", timeZone: "UTC" })}, ${date.getUTCFullYear()}`;
}

const shortMonth = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" });

/** How a list writes each post's date (the `date_style` of Posts and Archive blocks). */
export type DateStyle = "month_year" | "day_month" | "long" | "year" | "none";

/**
 * "Jan 2026", "14 Jan", "14 January, 2026" or "2026"; empty for "none" or no date. `locale` writes
 * them in another language ("janv. 2026", "14 janv.", "14 janvier 2026").
 */
export function formatListDate(value: string | undefined, style: DateStyle, locale?: string): string {
  const date = parseDate(value);
  if (!date || style === "none") return "";
  if (style === "month_year") return formatMonthYear(value, locale);
  if (style === "day_month") {
    const local = localFormat(locale, { day: "numeric", month: "short" });
    return local ? local.format(date) : `${date.getUTCDate()} ${shortMonth.format(date)}`;
  }
  if (style === "year") return String(date.getUTCFullYear());
  return formatPostDate(value, locale);
}
