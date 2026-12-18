/**
 * Brand and site settings for the Ledger template.
 *
 * This is the only file to edit to rebrand the site. Every value can also be overridden at build
 * time with a `SITE_*` environment variable (see `.env.example`). Everything editors see lives in
 * OvertCMS: who you are (`profile`), the pages and their blocks (`pages`), rows, posts and
 * categories, and the switches, theme and interface words (`settings`). Search and AI visibility
 * (title template, default description and share image, indexing, sitemap, RSS, llms.txt) comes
 * from OvertCMS Visibility settings.
 */

export type ThemePreference = "system" | "light" | "dark";

export interface SiteConfig {
  /** Fallback name when the CMS profile is empty. Your real name lives in the `profile` entry. */
  name: string;
  /** Fallback meta description when neither the profile nor Visibility settings define one. */
  description: string;
  /** Canonical origin of the deployed site, without a trailing slash. */
  url: string;
  /** Fallback `<html lang>` when the CMS site has no default locale. */
  locale: string;
  /** Favicon path under `public/` or an absolute URL. */
  favicon: string;
  /**
   * Social share image (1200x630) when OvertCMS Visibility has no default share image. A page's own
   * share image always comes first; when this is empty too, the profile portrait is used.
   */
  ogImage: string;
  theme: {
    /**
     * Fallback only: the theme comes from Site settings in OvertCMS (`theme_default`). This applies
     * when that entry does not exist yet. `system` follows the device, `light` or `dark` pins it.
     */
    default: ThemePreference;
    /** Colour of keyboard focus rings on rows and controls. Ledger is otherwise monochrome. */
    accent: string;
  };
  /** X/Twitter handle including the @, used for `twitter:site` when the CMS does not set one. */
  xHandle: string;
  /** Credit to the site that inspired this template: the footer reads "Inspired by <label>". */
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
  description: str("SITE_DESCRIPTION", "A personal site: work, software, writing and where to find me."),
  url: str("SITE_URL", "https://example.com").replace(/\/+$/, ""),
  locale: str("SITE_LOCALE", "en"),
  favicon: str("SITE_FAVICON", "/favicon.svg"),
  ogImage: str("SITE_OG_IMAGE", "/samples/share.jpg"),
  theme: {
    default: theme("SITE_THEME", "system"),
    accent: str("SITE_ACCENT", "#1668ff"),
  },
  xHandle: str("SITE_X_HANDLE", ""),
  credit: { label: "Benji Taylor", url: "https://benji.org" },
};

const COLOR = /^#[0-9a-f]{3,8}$|^(?:rgb|hsl|oklch)a?\([\d\s.,%/a-z-]+\)$/i;

/** CSS custom properties that apply the configured focus colour on top of `global.css`. */
export function themeCss(config: SiteConfig = siteConfig): string {
  const accent = COLOR.test(config.theme.accent) ? config.theme.accent : "#1668ff";
  return `html:root{--focus:${accent};}`;
}
