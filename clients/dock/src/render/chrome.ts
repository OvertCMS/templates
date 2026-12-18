/**
 * The page chrome every page shares: the footer line, the floating dock and the 404 screen.
 * One source of truth for this markup, shared by src/layouts/Base.astro and src/pages/404.astro.
 */
import { languageLinks } from "../lib/i18n";
import type { Model, Settings } from "../lib/model";
import { siteConfig } from "../site.config";
import { attr, esc } from "./html";
import { icon } from "./icons";
import { renderLanguageItem } from "./language";

/**
 * One quiet line in the reference's muted text style: the credit, llms.txt and the feed. The credit
 * lives in src/site.config.ts; the words come from Site settings › Interface words. The feed is the
 * page's language's (`/fr/rss.xml`); llms.txt is the default language's, which lists the others.
 */
export function renderFooter(model: Model): string {
  // Each link shows only while OvertCMS Visibility has its file turned on.
  const vis = model.visibility;
  const words = model.settings.labels;
  const rss = vis.rss.enabled && words.footer_rss;
  const llms = vis.aeo.llmsTxt && words.footer_llms;
  return (
    `<footer class="footer"><p>${esc(words.footer_credit)} <a${attr("href", siteConfig.credit.url)} target="_blank" rel="noopener">${esc(siteConfig.credit.label)}</a>` +
    (llms ? `<span aria-hidden="true">·</span> <a href="/llms.txt">${esc(words.footer_llms)}</a>` : "") +
    (rss ? `<span aria-hidden="true">·</span> <a${attr("href", `${model.i18n.prefix}/rss.xml`)}>${esc(words.footer_rss)}</a>` : "") +
    `</p></footer>`
  );
}

/**
 * The floating dock: the items listed in Site settings › Dock, in their order (page buttons, link
 * buttons, social links, dividers and the theme switch), over a blurred fade at the bottom of the
 * window. Icons magnify towards the pointer with a spring (src/scripts/dock.ts); without
 * JavaScript, on touch screens and for visitors who prefer reduced motion they stay at rest.
 * Tooltips are plain CSS and also show on keyboard focus.
 *
 * On a site with several languages the dock also holds the language switch (src/render/language.ts),
 * just before the theme switch, or last; it is there even when Site settings leave the dock empty.
 * `path` is the page's own path, language prefix included (`/fr/blog/bonjour`).
 */
export function renderDock(model: Model, path: string): string {
  const items = model.dock;
  const language = renderLanguageItem(languageLinks(model.i18n, path));
  if (items.length === 0 && !language) return "";
  const prefix = model.i18n.prefix;
  const rest = prefix && (path === prefix || path.startsWith(`${prefix}/`)) ? path.slice(prefix.length) || "/" : path;
  const section = rest === "/" ? prefix || "/" : `${prefix}/${rest.split("/")[1] ?? ""}`;
  const rendered = items
    .map((item) => {
      if (item.kind === "divider") return `<div class="dock-sep" role="separator" aria-hidden="true"></div>`;
      if (item.kind === "theme") {
        return `<div class="dock-item" data-dock-item><button type="button" class="dock-btn dock-theme" data-theme-toggle aria-label="Switch theme">${icon("sun", 16, "i-sun")}${icon("moon", 16, "i-moon")}</button></div>`;
      }
      return (
        `<div class="dock-item" data-dock-item><a class="dock-btn"${attr("href", item.href)}${attr("aria-label", item.label)}${attr("aria-current", !item.external && section === item.href ? "page" : undefined)}${item.external ? ' target="_blank" rel="me noopener"' : ""}>${icon(item.icon)}</a>` +
        `<span class="tip" aria-hidden="true">${esc(item.label)}</span></div>`
      );
    });
  if (language) {
    const theme = items.findIndex((item) => item.kind === "theme");
    if (theme >= 0) rendered.splice(theme, 0, language);
    else rendered.push(...(items.length > 0 && items.at(-1)!.kind !== "divider" ? ['<div class="dock-sep" role="separator" aria-hidden="true"></div>'] : []), language);
  }
  const buttons = rendered.join("");
  return `<div class="dock-fade" aria-hidden="true"></div><div class="dock-wrap"><nav class="dock" aria-label="Dock" data-dock>${buttons}</nav></div>`;
}

/**
 * The framework's default not-found screen, as on the reference: a big heading and one sentence
 * (both from Site settings) centred in a full-height box.
 */
export function renderNotFound(settings: Settings): string {
  const { title, text } = settings.notFound;
  return (
    `<section class="notfound"><div><h1>${esc(title)}</h1>` +
    (text ? `<div class="notfound-msg"><h2>${esc(text)}</h2></div>` : "") +
    `</div></section>`
  );
}

/** The skip link at the top of every page, when Site settings › Interface words has its text. */
export function renderSkipLink(model: Model): string {
  const skip = model.settings.labels.skip_to_content;
  return skip ? `<a class="skip" href="#content">${esc(skip)}</a>` : "";
}
