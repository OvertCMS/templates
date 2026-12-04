/**
 * Brand and site settings for this documentation template.
 *
 * This is the only file you need to edit to rebrand the site. Every value below can also be
 * overridden at build time with a `SITE_*` environment variable (see `.env.example`), so the same
 * source can be built for several brands. Content (pages, sections, API specs, redirects) and SEO
 * switches (indexing, sitemap, RSS, llms.txt) come from OvertCMS, not from this file.
 */

export interface NavLink {
  label: string;
  href: string;
}

export interface SiteConfig {
  /** Brand name used in titles, feeds, the header logo alt text and JSON-LD. */
  name: string;
  /** Short label shown next to the logo, for example "Docs". Empty hides it. */
  label: string;
  /** Default meta description, home page subtitle and llms.txt summary fallback. */
  description: string;
  /** Canonical origin of the deployed site, without a trailing slash. */
  url: string;
  /** Fallback `<html lang>` when the CMS site has no default locale. */
  locale: string;
  logo: {
    /** Logo for light mode (path under `public/` or absolute URL). Empty renders the name as text. */
    light: string;
    /** Logo for dark mode. Falls back to the light logo. */
    dark: string;
    width: number;
    height: number;
  };
  /** Favicon path under `public/` or absolute URL. */
  favicon: string;
  /** Default social share image (PNG or JPG, 1200x630). Empty omits og:image unless the CMS sets one. */
  ogImage: string;
  theme: {
    /** Accent for the primary button, active sidebar rail and focus marks. */
    accent: string;
    /** Darker accent used on hover. */
    accentHover: string;
    /** Link colour in light mode. */
    link: string;
    /** Link colour in dark mode. */
    linkDark: string;
  };
  home: {
    title: string;
    subtitle: string;
    /** Label of the primary call to action, which opens the quickstart page. */
    primaryCta: string;
  };
  /** Extra links shown in the header, for example a status page or product site. */
  headerLinks: NavLink[];
  /** Links shown in the footer next to the llms.txt link. */
  footerLinks: NavLink[];
  /** Footer copyright or attribution text. */
  footerText: string;
  social: {
    /** Repository URL shown as a GitHub icon in the header. Empty hides it. */
    github: string;
    /** Profile URL on X, used in the footer and JSON-LD `sameAs`. */
    x: string;
    /** X handle including the @, used for `twitter:site` when the CMS does not set one. */
    xHandle: string;
  };
  /** Organization emitted as JSON-LD on every page. */
  organization: {
    name: string;
    url: string;
    /** Absolute logo URL for JSON-LD. Empty omits it. */
    logo: string;
  };
}

type Env = Record<string, string | undefined>;

function readEnv(): Env {
  const proc = (globalThis as { process?: { env?: Env } }).process;
  const fromProcess = proc?.env ?? {};
  let fromVite: Env = {};
  try {
    fromVite = (import.meta.env ?? {}) as Env;
  } catch {
    // import.meta.env is unavailable outside Vite (for example in plain Node scripts).
  }
  return { ...fromVite, ...fromProcess };
}

const env = readEnv();

function str(key: string, fallback: string): string {
  const value = env[key];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : fallback;
}

function int(key: string, fallback: number): number {
  const value = Number(env[key]);
  return Number.isFinite(value) && value > 0 ? Math.round(value) : fallback;
}

/** Parses `Label|https://url, Other|/path` into links. */
function links(key: string, fallback: NavLink[]): NavLink[] {
  const raw = env[key];
  if (typeof raw !== "string" || raw.trim() === "") return fallback;
  return raw
    .split(",")
    .map((part) => part.split("|").map((s) => s.trim()))
    .filter((pair): pair is [string, string] => pair.length === 2 && Boolean(pair[0]) && Boolean(pair[1]))
    .map(([label, href]) => ({ label, href }));
}

const name = str("SITE_NAME", "Acme Docs");
const url = str("SITE_URL", "https://docs.example.com").replace(/\/+$/, "");

export const siteConfig: SiteConfig = {
  name,
  label: str("SITE_LABEL", "Docs"),
  description: str(
    "SITE_DESCRIPTION",
    "Guides, references and examples for Acme. Learn how to install it, configure it and call its API.",
  ),
  url,
  locale: str("SITE_LOCALE", "en"),
  logo: {
    light: str("SITE_LOGO_LIGHT", "/logo-light.svg"),
    dark: str("SITE_LOGO_DARK", str("SITE_LOGO_LIGHT", "/logo-dark.svg")),
    width: int("SITE_LOGO_WIDTH", 96),
    height: int("SITE_LOGO_HEIGHT", 22),
  },
  favicon: str("SITE_FAVICON", "/favicon.svg"),
  ogImage: str("SITE_OG_IMAGE", ""),
  theme: {
    accent: str("SITE_ACCENT", "#4f46e5"),
    accentHover: str("SITE_ACCENT_HOVER", "#4338ca"),
    link: str("SITE_LINK", "#4f46e5"),
    linkDark: str("SITE_LINK_DARK", "#a5b4fc"),
  },
  home: {
    title: str("SITE_HOME_TITLE", `Build with ${name.replace(/\s+Docs$/i, "")}`),
    subtitle: str(
      "SITE_HOME_SUBTITLE",
      "Everything you need to install, configure and integrate. Start with the quickstart or search the docs.",
    ),
    primaryCta: str("SITE_HOME_CTA", "Read the quickstart"),
  },
  headerLinks: links("SITE_HEADER_LINKS", []),
  footerLinks: links("SITE_FOOTER_LINKS", [{ label: "Home", href: "https://example.com" }]),
  footerText: str("SITE_FOOTER_TEXT", `© ${new Date().getFullYear()} ${name}`),
  social: {
    github: str("SITE_GITHUB_URL", ""),
    x: str("SITE_X_URL", ""),
    xHandle: str("SITE_X_HANDLE", ""),
  },
  organization: {
    name: str("SITE_ORG_NAME", name.replace(/\s+Docs$/i, "")),
    url: str("SITE_ORG_URL", "https://example.com"),
    logo: str("SITE_ORG_LOGO", ""),
  },
};

const COLOR = /^#[0-9a-f]{3,8}$|^(?:rgb|hsl|oklch)a?\([\d\s.,%/a-z-]+\)$/i;

function color(value: string, fallback: string): string {
  return COLOR.test(value) ? value : fallback;
}

/** CSS that applies the configured theme colours on top of `global.css`. */
export function themeCss(config: SiteConfig = siteConfig): string {
  const accent = color(config.theme.accent, "#4f46e5");
  const accentHover = color(config.theme.accentHover, accent);
  const link = color(config.theme.link, accent);
  const linkDark = color(config.theme.linkDark, link);
  return [
    `:root{--signal:${accent};--signal-deep:${accentHover};--link:${link};}`,
    `@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--link:${linkDark};}}`,
    `:root[data-theme="dark"]{--link:${linkDark};}`,
  ].join("");
}

/** Organization and WebSite JSON-LD built from this file. */
export function siteJsonLd(config: SiteConfig = siteConfig): Record<string, unknown>[] {
  const sameAs = [config.social.github, config.social.x].filter(Boolean);
  return [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: config.organization.name,
      url: config.organization.url,
      ...(config.organization.logo ? { logo: config.organization.logo } : {}),
      ...(sameAs.length ? { sameAs } : {}),
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: config.name,
      url: config.url,
      ...(config.description ? { description: config.description } : {}),
    },
  ];
}
