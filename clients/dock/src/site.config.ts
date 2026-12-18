/**
 * Brand and site settings for the Dock template.
 *
 * This is the only file to edit to rebrand the site. Every value can also be overridden at build
 * time with a `SITE_*` environment variable (see `.env.example`). Who you are, your pages and
 * their blocks, the dock, the theme, every interface word, your photos, experience, projects,
 * milestones, posts and social links live in OvertCMS; search and AI visibility (title template,
 * default description and share image, indexing, sitemap, RSS, llms.txt) comes from OvertCMS
 * Visibility settings.
 */

export type ThemePreference = "system" | "light" | "dark";

export interface SiteConfig {
  /** Fallback name when the CMS profile is empty. Your real name lives in the `profile` entry. */
  name: string;
  /** Fallback meta description when Visibility settings define none and the profile has no headline. */
  description: string;
  /** Canonical origin of the deployed site, without a trailing slash. */
  url: string;
  /** Fallback `<html lang>` when the CMS site has no default locale. */
  locale: string;
  /** Favicon path under `public/` or an absolute URL. */
  favicon: string;
  /**
   * Social share image (1200x630) when OvertCMS Visibility has no default share image. A page's own
   * share image always comes first; when this is empty too, the profile avatar is used.
   */
  ogImage: string;
  theme: {
    /**
     * Theme on the first visit when Site settings in OvertCMS do not pick one. Visitors can switch
     * from the dock, and their choice is remembered. "system" follows the device.
     */
    default: ThemePreference;
    /** Colour of the links in the Contact paragraph (the reference's one blue). */
    accent: string;
  };
  /** X/Twitter handle including the @, used for `twitter:site` when the CMS does not set one. */
  xHandle: string;
  /** Credit to the site that inspired this template, shown in the footer. */
  credit: { label: string; url: string };
}

type Env = Record<string, string | undefined>;

function readEnv(): Env {
  const proc = (globalThis as { process?: { env?: Env } }).process;
  let fromVite: Env = {};
  try {
    fromVite = (import.meta.env ?? {}) as Env;
  } catch {
    // import.meta.env is unavailable outside Vite.
  }
  return { ...fromVite, ...(proc?.env ?? {}) };
}

const env = readEnv();

/** Tailwind blue-500 darkened just enough to reach 4.5:1 on white; dark mode uses blue-500 itself. */
const DEFAULT_ACCENT = "#116dff";

function str(key: string, fallback: string): string {
  const value = env[key];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : fallback;
}

function theme(key: string, fallback: ThemePreference): ThemePreference {
  const value = str(key, fallback);
  return value === "light" || value === "dark" || value === "system" ? value : fallback;
}

export const siteConfig: SiteConfig = {
  name: str("SITE_NAME", "Acme"),
  description: str("SITE_DESCRIPTION", "A personal portfolio: experience, projects, milestones and writing."),
  url: str("SITE_URL", "https://example.com").replace(/\/+$/, ""),
  locale: str("SITE_LOCALE", "en"),
  favicon: str("SITE_FAVICON", "/favicon.svg"),
  ogImage: str("SITE_OG_IMAGE", ""),
  theme: {
    default: theme("SITE_THEME", "light"),
    accent: str("SITE_ACCENT", DEFAULT_ACCENT),
  },
  xHandle: str("SITE_X_HANDLE", ""),
  credit: { label: "Dillion Verma", url: "https://dillion.io" },
};

const COLOR = /^#[0-9a-f]{3,8}$|^(?:rgb|hsl|oklch)a?\([\d\s.,%/a-z-]+\)$/i;

/** CSS custom properties that apply the configured link colour on top of `global.css`. */
export function themeCss(config: SiteConfig = siteConfig): string {
  const accent = COLOR.test(config.theme.accent) ? config.theme.accent : DEFAULT_ACCENT;
  if (accent === DEFAULT_ACCENT) return `:root{--link:${accent}}:root[data-theme="dark"]{--link:#3080ff}`;
  return `:root{--link:${accent}}`;
}
