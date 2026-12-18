/**
 * The language switch: a dock button with the languages glyph that opens a small list of the site's
 * languages above it, in the dock's own surface (background, hairline border, shadow, hover fill).
 * The tooltip names the current language. Each entry links to this page in that language, else to
 * that language's home page (`languageLinks()` in src/lib/i18n.ts).
 *
 * It only exists on a site with more than one language. It is plain HTML with the Popover API (light
 * dismiss and Escape come with it, no script), and its CSS is written into the page only then, so a
 * single-language site ships exactly the markup, styles and scripts it always has.
 */
import type { LanguageLink } from "../lib/i18n";
import { attr, esc } from "./html";

/** Lucide "languages" and "check" (ISC, see NOTICE), on the same 24px grid as the other dock icons. */
const GLYPH =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
  '<path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/></svg>';
const CHECK =
  '<svg class="dock-menu-check" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M20 6 9 17l-5-5"/></svg>';

/** The dock item, or "" when there is nothing to switch to. */
export function renderLanguageItem(links: LanguageLink[]): string {
  if (links.length < 2) return "";
  const current = links.find((l) => l.current) ?? links[0]!;
  const items = links
    .map(
      (l) =>
        `<li><a${attr("href", l.href)}${attr("hreflang", l.locale)}${attr("lang", l.locale)}${attr("aria-current", l.current ? "true" : undefined)}>` +
        `<span>${esc(l.label)}</span>${l.current ? CHECK : ""}</a></li>`,
    )
    .join("");
  return (
    `<div class="dock-item" data-dock-item><button type="button" class="dock-btn dock-lang" popovertarget="dock-languages"${attr("aria-label", `Language: ${current.label}`)}>${GLYPH}</button>` +
    `<span class="tip" aria-hidden="true"${attr("lang", current.locale)}>${esc(current.label)}</span>` +
    `<ul id="dock-languages" class="dock-menu" popover aria-label="Language">${items}</ul></div>`
  );
}

/**
 * Styles of the switch, written into `<head>` only when the site has several languages. They use
 * Dock's tokens from global.css, so they follow the theme. The list sits 10px above the button,
 * like the tooltip, and stays on screen near an edge; browsers without anchor positioning centre
 * it above the dock. On a phone the dock's buttons close up a little (40px to 36px at most) when
 * the extra button would push the dock past the screen's edge.
 */
export const languageCss = `
.dock{max-width:calc(100vw - 1rem)}
.dock > .dock-item{flex-shrink:1;min-width:2.25rem}
.dock-lang{anchor-name:--dock-languages}
.dock-menu{position:fixed;inset:auto;left:50%;bottom:calc(5rem + env(safe-area-inset-bottom));translate:-50% 0;z-index:60;width:max-content;min-width:9rem;margin:0;padding:.25rem;overflow:visible;border:1px solid var(--dock-border);border-radius:.75rem;background:var(--bg);color:var(--fg);box-shadow:var(--dock-shadow);font-size:.875rem;line-height:1.25rem;list-style:none}
@supports (anchor-name:--a){.dock-menu{position-anchor:--dock-languages;left:auto;bottom:auto;translate:none;margin:0 .5rem 10px;position-area:top;position-try-fallbacks:top span-left,top span-right}}
.dock-menu a{display:flex;align-items:center;justify-content:space-between;gap:1rem;padding:.375rem .75rem;border-radius:.5rem;color:var(--muted-fg);outline:none;text-decoration:none;transition:background-color .15s var(--ease-in-out),color .15s var(--ease-in-out)}
.dock-menu a:hover,.dock-menu a:focus-visible{background:var(--dock-hover);color:var(--fg)}
.dock-menu a:focus-visible{box-shadow:0 0 0 3px var(--ring-soft)}
.dock-menu a[aria-current]{color:var(--fg);font-weight:500}
.dock-menu-check{flex:none;width:.875rem;height:.875rem}
.dock-item:has(.dock-menu:popover-open) .tip{display:none}
@media (prefers-reduced-motion:reduce){.dock-menu a{transition:none}}
`.trim();
