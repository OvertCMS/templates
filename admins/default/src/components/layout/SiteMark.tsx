import { useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Where sites publish their icon, most common first. A browser can't read a third-party
 * site's HTML (no CORS), so `<link rel="icon">` can't be parsed from here. Instead every icon
 * is loaded directly from the site's own origin (no proxy), covering the classic favicon, the
 * files frameworks generate (Next.js `app/icon.svg` → `/icon.svg`, `apple-icon.png`),
 * realfavicongenerator / PWA sets, and common asset folders.
 */
const ICON_PATHS = [
  "/favicon.ico",
  "/favicon.svg",
  "/icon.svg",
  "/favicon.png",
  "/icon.png",
  "/apple-touch-icon.png",
  "/apple-touch-icon-precomposed.png",
  "/apple-icon.png",
  "/favicon-32x32.png",
  "/favicon-16x16.png",
  "/favicon-96x96.png",
  "/android-chrome-192x192.png",
  "/android-chrome-512x512.png",
  "/icon-192.png",
  "/icons/icon-192x192.png",
  "/icons/favicon.ico",
  "/favicon/favicon.ico",
  "/favicons/favicon.ico",
  "/static/favicon.ico",
  "/assets/favicon.ico",
  "/images/favicon.ico",
  "/img/favicon.ico",
  "/logo.svg",
  "/logo.png",
];

const CACHE_PREFIX = "overtcms_site_icon:";
/** When nothing loaded, look again after this long (the site may have been down, or added one). */
const MISS_TTL_MS = 60 * 60 * 1000;

interface CachedIcon {
  src: string | null;
  at: number;
}

function parseBase(baseUrl?: string): URL | null {
  if (!baseUrl?.trim()) return null;
  try {
    const url = new URL(baseUrl.trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

function readCache(origin: string): CachedIcon | null {
  try {
    const raw = window.localStorage.getItem(CACHE_PREFIX + origin);
    if (!raw) return null;
    const parsed = (raw.startsWith("{") ? JSON.parse(raw) : { src: raw, at: Date.now() }) as CachedIcon;
    if (parsed.src && !parsed.src.startsWith(origin + "/")) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(origin: string, src: string | null) {
  try {
    window.localStorage.setItem(CACHE_PREFIX + origin, JSON.stringify({ src, at: Date.now() } satisfies CachedIcon));
  } catch {
    // Storage unavailable (private mode, blocked): the chain simply runs again next time.
  }
}

function clearCache(origin: string) {
  try {
    window.localStorage.removeItem(CACHE_PREFIX + origin);
  } catch {
    // ignore
  }
}

/**
 * Icon URLs to try for a site, all on its own origin. A site served from a sub-path
 * (`https://example.com/docs/`) is also checked there. The icon that worked last time in this
 * browser goes first; after a recent miss, nothing is tried until the miss expires.
 */
export function siteIconCandidates(baseUrl?: string, now = Date.now()): string[] {
  const base = parseBase(baseUrl);
  if (!base) return [];
  const origin = base.origin;
  const urls = ICON_PATHS.map((p) => origin + p);
  const subPath = base.pathname.replace(/\/+$/, "");
  if (subPath) {
    for (const p of ["/favicon.ico", "/favicon.svg", "/icon.svg", "/favicon.png", "/apple-touch-icon.png"]) {
      urls.push(origin + subPath + p);
    }
  }
  const cached = readCache(origin);
  if (cached?.src) return [cached.src, ...urls.filter((u) => u !== cached.src)];
  if (cached && cached.src === null && now - cached.at < MISS_TTL_MS) return [];
  return urls;
}

/**
 * Site icon: the public site's favicon, wherever it lives, otherwise the initial monogram.
 * Candidates load one at a time and stay invisible until they render, so a missing icon never
 * flashes a broken image; the monogram shows only when none of them loads.
 */
export function SiteMark({ name, baseUrl, className }: { name?: string; baseUrl?: string; className?: string }) {
  const letter = (name || "O").trim().charAt(0).toUpperCase() || "O";
  const origin = parseBase(baseUrl)?.origin ?? null;
  const key = `${origin}|${baseUrl ?? ""}`;
  const [state, setState] = useState(() => ({ key, candidates: siteIconCandidates(baseUrl), index: 0, loaded: false }));
  if (state.key !== key) {
    // baseUrl changed: start over (render-phase reset avoids showing the previous site's icon).
    setState({ key, candidates: siteIconCandidates(baseUrl), index: 0, loaded: false });
  }

  const src = state.candidates[state.index];
  const showIcon = Boolean(src) && state.loaded;

  const fail = () => {
    if (!origin || !src) return;
    const isLast = state.index >= state.candidates.length - 1;
    if (state.index === 0 && readCache(origin)?.src === src) clearCache(origin); // cached icon went away
    if (isLast) writeCache(origin, null); // nothing loads: remember the miss for a while
    setState((s) => ({ ...s, index: s.index + 1, loaded: false }));
  };

  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-md text-xs font-semibold shadow-xs",
        showIcon
          ? "bg-card ring-1 ring-inset ring-border dark:bg-foreground"
          : cn("bg-primary text-primary-foreground", className),
      )}
    >
      {showIcon ? null : letter}
      {src ? (
        <img
          key={src}
          src={src}
          alt=""
          decoding="async"
          referrerPolicy="no-referrer"
          className={cn("absolute inset-0 m-auto h-4 w-4 object-contain", !showIcon && "invisible")}
          onLoad={(e) => {
            // SVGs without width/height can report naturalWidth 0 even though they render.
            const ok = e.currentTarget.naturalWidth > 0 || /\.svg(?:[?#]|$)/i.test(src);
            if (!ok) return fail();
            if (origin) writeCache(origin, src);
            setState((s) => ({ ...s, loaded: true }));
          }}
          onError={fail}
        />
      ) : null}
    </span>
  );
}
