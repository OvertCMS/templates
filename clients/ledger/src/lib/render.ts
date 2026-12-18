import { escapeHtml, formatPostDate, readingMinutes } from "./format";
import type { LanguageLink } from "./i18n";
import type { Heading, Rendered } from "./markdown";
import type { Block, Labels, Model, More, NotFound, Page, Post, Profile, Row, Settings } from "./model";
import { siteConfig } from "../site.config";

/**
 * The markup of every block and of the page chrome around them, as plain HTML strings.
 *
 * This is the one source of truth for that markup: the Astro components render these functions
 * with `set:html`. Styles are class-based and live in `styles/global.css`. The output matches what
 * the components wrote before they used these functions, byte for byte.
 */

/** Text content, escaped as Astro escapes `{expressions}`. */
const e = escapeHtml;

/** An attribute value, escaped as Astro escapes attributes (only `&` and `"`). */
const q = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

/** One attribute as Astro writes it: nothing for undefined or null, a bare name for "". */
function attr(name: string, value: string | number | undefined | null): string {
  if (value === undefined || value === null) return "";
  if (value === "") return ` ${name}`;
  return ` ${name}="${q(String(value))}"`;
}

/* ------------------------------------------------------------------------------------ rows */

/** One row: "Name, note" with its figure on the right, and its sub-rows on hairline branches. */
export function rowHtml(row: Row): string {
  const tag = row.href ? "a" : "span";
  const link = row.href ? attr("href", row.href) + (row.external ? attr("target", "_blank") + attr("rel", "noopener noreferrer") : "") : "";
  // Handles and addresses keep their case when the note drops to its own line on phones.
  const handle = Boolean(row.note && /^@|@|^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(row.note));
  const note = row.note
    ? `<span class="comma">, </span><span class="note"${attr("data-handle", handle ? "" : undefined)}>${e(row.note)}</span>`
    : "";
  const external = row.external ? `<span class="sr-only"> (opens in a new tab)</span>` : "";
  let figure = "";
  if (row.tally) {
    figure =
      `<span class="when tally" role="img"${attr("aria-label", row.tally.label)}${attr("title", row.tally.title)}>` +
      `<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M5 1.5v6.5M2.4 5.6 5 8.2l2.6-2.6"></path></svg>` +
      `<span>${e(row.tally.brief)}</span></span>`;
  } else if (row.meta) {
    figure = row.metaDate
      ? `<time class="when"${attr("datetime", row.metaDate)}>${e(row.meta)}</time>`
      : `<span class="when"${attr("title", row.metaLabel)}><span${attr("aria-hidden", row.metaLabel ? "true" : undefined)}>${e(row.meta)}</span>` +
        `${row.metaLabel ? `<span class="sr-only">${e(row.metaLabel)}</span>` : ""}</span>`;
  }
  const children = row.children.length > 0 ? `<ul class="made">${row.children.map((child) => rowHtml(child)).join("")}</ul>` : "";
  return (
    `<li><div class="line">` +
    `<${tag}${link} class="${row.more ? "row more" : "row"}"><span class="name">${e(row.title)}</span>${note}${external}</${tag}>` +
    `${figure}</div>${children}</li>`
  );
}

export interface SectionProps {
  id: string;
  /** The left-column label; without one the rows keep their place in the right column. */
  label?: string;
  rows: Row[];
  more?: More;
  /** Hide the notes, as the reference does for its Writing list. */
  bare?: boolean;
  /** Entrance index on the home page; omit elsewhere. */
  index?: number;
  /** `id` of the section, from the block's Anchor. */
  anchor?: string;
}

/** A labelled list of rows: the label in the left column, the rows and the "more" row on the right. */
export function sectionHtml(props: SectionProps): string {
  const { id, label, rows, more, bare = false, index, anchor } = props;
  const headingId = label ? `section-${id}` : undefined;
  const all: Row[] = more
    ? [...rows, { id: `${id}-more`, title: more.label, href: more.href, external: false, meta: String(more.count), more: true, children: [] }]
    : rows;
  return (
    `<section class="group"${attr("id", anchor)}${attr("aria-labelledby", headingId)}${attr("data-bare", bare ? "" : undefined)}` +
    `${attr("data-in", index !== undefined ? "" : undefined)}${attr("style", index !== undefined ? `--i:${index}` : undefined)}>` +
    `${label ? `<h2${attr("id", headingId)}>${e(label)}</h2>` : `<span aria-hidden="true"></span>`}` +
    `<ul>${all.map((row) => rowHtml(row)).join("")}</ul></section>`
  );
}

/* ------------------------------------------------------------------------------------ blocks */

export interface BlocksOptions {
  /** Home page entrance: the header takes the first steps, then each block two steps after the last. */
  entrance?: (n: number) => number;
}

const paragraph = (html: string) => (html.includes("<p>") ? html : `<p>${html}</p>`);

/** One block of a page; `n` is its position among the blocks that render. */
export function blockHtml(block: Block, n: number, options: BlocksOptions = {}): string {
  const { entrance } = options;
  const motion = entrance ? `${attr("data-in", "")}${attr("style", `--i:${entrance(n)}`)}` : "";
  const heading = (id: string, label: string | undefined) =>
    label ? `<h2${attr("id", `section-${id}`)}>${e(label)}</h2>` : `<span aria-hidden="true"></span>`;
  if (block.kind === "text") {
    return (
      `<section class="group about"${attr("id", block.anchor)}${attr("aria-labelledby", block.label ? `section-${block.id}` : undefined)}${motion}>` +
      `${heading(block.id, block.label)}<div>${paragraph(block.html)}</div></section>`
    );
  }
  if (block.kind === "image") {
    const { picture } = block;
    return (
      `<section class="group pic"${attr("id", block.anchor)}${attr("aria-labelledby", block.label ? `section-${block.id}` : undefined)}${motion}>` +
      `${heading(block.id, block.label)}<figure><img${attr("src", picture.src)}${attr("alt", picture.alt)} loading="lazy" decoding="async">` +
      `${picture.caption ? `<figcaption>${e(picture.caption)}</figcaption>` : ""}</figure></section>`
    );
  }
  const index = entrance?.(n);
  if (block.kind === "archive") {
    return block.groups
      .map((group) => sectionHtml({ id: group.id, label: group.label, rows: group.rows, bare: true, anchor: group.anchor, index }))
      .join("");
  }
  const { group } = block;
  return sectionHtml({ id: group.id, label: group.label, rows: group.rows, more: group.more, bare: group.bare, anchor: group.anchor, index });
}

/** A page's blocks, in order. */
export function blocksHtml(blocks: Block[], options: BlocksOptions = {}): string {
  return blocks.map((block, n) => blockHtml(block, n, options)).join("");
}

/* ------------------------------------------------------------------------------------ page chrome */

/*
 * An original line drawing of a duck that lives on the hairline (src/scripts/duck.ts animates it).
 * Coordinates are CSS pixels with y = 0 on the hairline and x = 0 at the right end of the rule
 * (the nested <svg x="100%">), so every pose stays anchored to the end of the line at any width.
 * Each silhouette part is drawn twice: an ink stroke underneath, then a paper fill on top, which
 * leaves a fine outline around the union of the parts and hides the lines where they overlap.
 */
const BODY =
  "M-14 -17.5C-12.6 -15.6 -11.6 -12.9 -10.6 -10.4C-9.2 -6.6 -4.6 -5 1 -5C6.8 -5 11.6 -7.2 11.6 -11.6C11.6 -15.2 10.8 -18 10.2 -20.6L4.4 -21.6C3.4 -17.6 -2.4 -15.6 -8 -15.6C-10.6 -15.6 -12.6 -16.3 -14 -17.5Z";
const HEAD = "M2.3 -25A5.3 5.3 0 1 1 12.9 -25A5.3 5.3 0 1 1 2.3 -25Z";
const BILL = "M12.1 -26.7C14.9 -27.2 18 -26.7 18.5 -25C18.9 -23.7 15.8 -22.9 12.5 -23.5Z";
const WING = "M-7.5 -14.2C-2.5 -15 3.6 -13.8 5 -10.8C2.6 -8.6 -3.2 -8.4 -8.6 -11C-10.2 -11.8 -9.8 -13.6 -7.5 -14.2Z";
const WING_EDGE = "M5 -10.8C2.6 -8.6 -3.2 -8.4 -8.6 -11C-10 -11.7 -10 -13.1 -8.6 -13.8";
const LEG = "M0 0L0 5.6";
const FOOT = "M-0.9 5.6L3.6 5.7L0.9 4.4Z";

const leg = (side: "far" | "near", transform: string) =>
  `<g data-leg="${side}" transform="${transform}"><path class="leg" d="${LEG}"></path><path class="foot" d="${FOOT}"></path></g>`;
const silhouette = (cls: "o" | "f") =>
  `<g class="${cls}"><path d="${BODY}"></path><g data-wing><path d="${WING}"></path></g><g data-head><path d="${HEAD}"></path><path d="${BILL}"></path></g></g>`;

/** The duck in its resting pose without JavaScript: seated on the end of the rule. */
const DUCK =
  `<i role="img" aria-label="A small drawing of a duck, sitting on the line beside the date and swinging its feet">` +
  `<svg class="duck" aria-hidden="true" focusable="false"><clipPath id="duck-above"><rect x="-4000" y="-90" width="8000" height="90"></rect></clipPath>` +
  `<g transform="translate(0 72)"><svg x="100%" overflow="visible"><g data-clip><g data-duck transform="translate(-5 0)">` +
  leg("far", "translate(1.2 -1) rotate(-30)") +
  leg("near", "translate(3.6 -1) rotate(-12)") +
  `<g data-body transform="translate(0 4.6)">${silhouette("o")}${silhouette("f")}` +
  `<g class="d"><g data-wing><path d="${WING_EDGE}"></path></g><g data-head>` +
  `<path class="seam" d="M13.7 -25.1C15.1 -25.2 16.4 -25.1 17.5 -24.8"></path><path class="eye" data-eye d="M9.6 -26.4l0.01 0"></path></g></g>` +
  `</g></g></g></svg></g></svg></i>`;

/**
 * The home page header: your name over the hairline, with the duck and today's date (both are
 * switches in Site settings). `src/scripts/duck.ts` brings it to life.
 */
export function mastheadHtml(profile: Profile, settings: Settings): string {
  const { showDuck, showDate, dateFormat, dateLocale } = settings;
  const walk =
    showDuck || showDate
      ? `<span class="walk" data-walk${attr("data-format", dateFormat)}${attr("data-locale", dateLocale)}>${showDuck ? DUCK : ""}` +
        `${showDate ? `<span class="slot" data-slot><time class="date" data-date>&nbsp;</time></span>` : ""}</span>`
      : "";
  return (
    `<header class="head" data-in style="--i:0"><span class="rule" aria-hidden="true"></span><h1>${e(profile.name)}</h1>${walk}</header>` +
    `${showDuck ? `<noscript><style>.walk .duck{visibility:visible}</style></noscript>` : ""}`
  );
}

/**
 * Inner pages: the name in the left margin, which folds into a back chevron as the page scrolls
 * (`src/scripts/fold.ts`). The last upright stroke ("l", else "I", "i" or "1") becomes the chevron
 * and the other letters fade. Without one, it appears after the name. `home` is the home page it
 * leads back to: `/`, or another language's (`/fr`).
 */
export function pageNavHtml(name: string, back: string, home = "/"): string {
  let at = -1;
  for (const ch of ["l", "I", "i", "1"]) {
    at = name.lastIndexOf(ch);
    if (at !== -1) break;
  }
  const rest = at === -1 ? name : name.slice(0, at);
  const stroke = at === -1 ? "" : name.charAt(at);
  const tail = at === -1 ? "" : name.slice(at + 1);
  return (
    `<nav class="en" aria-label="Site"><a class="en-home"${attr("href", home)}${attr("aria-label", `${name}, ${back}`)} data-fold>` +
    `<span class="en-rest" aria-hidden="true">${e(rest)}</span><span class="en-l" aria-hidden="true"><span>${e(stroke)}</span>` +
    `<svg width="1.1875" height="10.125" viewBox="0 0 1.1875 10.125"><rect x="-8" y="-5" width="20.1875" height="20.125"></rect>` +
    `<path stroke-width="1.1875" d="M0.59375 5.0625m0 -4.469L0.59375 5.0625l0 4.469"></path></svg></span>` +
    `<span class="en-rest en-tail" aria-hidden="true">${e(tail)}</span></a></nav>`
  );
}

/**
 * The footer line: links from Site settings, then the credit, llms.txt and RSS, and the theme
 * button, which appears once `src/scripts/theme.ts` has run. `index` is the entrance step on the
 * home page, so the line fades in after the last section. The feed is the page's language's
 * (`/fr/rss.xml`); llms.txt is the default language's, which lists the others.
 */
export function colophonHtml(model: Pick<Model, "labels" | "settings" | "visibility"> & Partial<Pick<Model, "i18n">>, index?: number): string {
  const { labels, settings } = model;
  // Each link shows only while OvertCMS Visibility has its file turned on.
  const rss = model.visibility.rss.enabled;
  const llms = model.visibility.aeo.llmsTxt;
  const links = [
    ...settings.nav.map((link) => ({ ...link, credit: false })),
    { href: siteConfig.credit.url, label: siteConfig.credit.label, credit: true, external: true },
    ...(llms ? [{ href: "/llms.txt", label: labels.llms, credit: false, external: false }] : []),
    ...(rss ? [{ href: `${model.i18n?.prefix ?? ""}/rss.xml`, label: labels.rss, credit: false, external: false }] : []),
  ];
  const items = links
    .map((link, i) => {
      const dot = i > 0 ? `<i class="dot" aria-hidden="true"></i>` : "";
      if (link.credit) return `${dot}<span>${e(labels.credit)} <a${attr("href", link.href)} target="_blank" rel="noopener">${e(link.label)}</a></span>`;
      if (link.external) return `${dot}<a${attr("href", link.href)} target="_blank" rel="noopener">${e(link.label)}</a>`;
      return `${dot}<a${attr("href", link.href)}>${e(link.label)}</a>`;
    })
    .join("");
  const toggle = settings.showThemeToggle
    ? `<span class="mode" data-theme-wrap hidden><i class="dot" aria-hidden="true"></i><button type="button" data-theme-toggle` +
      `${attr("data-dark", labels.theme_dark)}${attr("data-light", labels.theme_light)} aria-label="Switch to the dark theme">${e(labels.theme_dark)}</button></span>`
    : "";
  return (
    `<footer class="colophon"${attr("data-in", index !== undefined ? "" : undefined)}${attr("style", index !== undefined ? `--i:${index}` : undefined)}>` +
    `<span class="ends">${items}${toggle}</span></footer>`
  );
}

/* ------------------------------------------------------------------------------------ languages */

/**
 * The language switch, on a site with more than one language: the languages by their own names in
 * the right-hand margin, across from the name on inner pages, the current one in ink and the others
 * muted, as the rows are. Below 900px it is one line at the top right. Each links to this page in
 * that language, else to that language's home page (`languageLinks()` in src/lib/i18n.ts). Empty
 * when there is nothing to switch to. `home` plays the home page's entrance fade.
 */
export function languageHtml(links: LanguageLink[], home = false): string {
  if (links.length < 2) return "";
  const items = links
    .map(
      (l) =>
        `<li><a${attr("href", l.href)}${attr("hreflang", l.locale)}${attr("lang", l.locale)}${attr("aria-current", l.current ? "true" : undefined)}>${e(l.label)}</a></li>`,
    )
    .join("");
  return `<nav class="lang" aria-label="Language"${home ? ` data-in style="--i:1"` : ""}><ul>${items}</ul></nav>`;
}

/**
 * Styles of the switch, written into `<head>` only when the site has several languages, so a
 * single-language site keeps exactly its stylesheet. They use Ledger's tokens from global.css.
 */
export const languageCss = `
.lang{position:fixed;top:5rem;left:calc(50% + var(--col) / 2 + var(--gap));z-index:10;white-space:nowrap}
.lang ul{display:flex;flex-direction:column;margin:0;padding:0;list-style:none}
.lang a{color:var(--dim);transition:color .14s ease}
.lang a[aria-current]{color:var(--ink)}
.lang a:focus-visible{outline:2px solid var(--focus);outline-offset:2px;border-radius:2px}
@media (hover:hover){.lang a:hover{color:var(--ink);transition-duration:70ms}}
@media (max-width:899px){
.frame:has(> .lang){position:relative}
.lang{position:static;padding-bottom:2rem}
.lang ul{flex-direction:row;flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:0 .625rem}
.lang li+li{display:flex;align-items:center;gap:.625rem}
.lang li+li::before{content:"";width:3px;height:3px;border-radius:50%;background:var(--dot)}
.frame:has(> .en) > .lang{position:absolute;top:5rem;right:1rem;left:auto;padding:0}
}
@media screen and (max-width:768px){.frame:has(> .en) > .lang{top:2rem;right:1.5rem}}
`.trim();

/* ------------------------------------------------------------------------------------ pages */

/** The home page's first step and the steps between blocks, as on the reference. */
export const HOME_ENTRANCE = (n: number) => 3 + n * 2;

/** The home page's blocks below the header, or the empty state when it has none. */
export function homeMainHtml(model: Pick<Model, "labels" | "home">): string {
  const list = model.home?.blocks ?? [];
  return `<main id="content" class="work">${blocksHtml(list, { entrance: HOME_ENTRANCE })}${homeEmptyHtml(model.labels, list)}</main>`;
}

/** The home page's empty state, when no block shows. */
export function homeEmptyHtml(labels: Labels, blocks: Block[]): string {
  return blocks.length === 0
    ? `<section class="group about" aria-labelledby="section-empty"><h2 id="section-empty">${e(labels.empty_heading)}</h2>` +
        `<div>${labels.empty_text ? `<p>${e(labels.empty_text)}</p>` : ""}</div></section>`
    : "";
}

/** The skip link at the top of every page. */
export function skipHtml(labels: Labels): string {
  return `<a class="skip" href="#content">${e(labels.skip_link)}</a>`;
}

/** Every other page, at /<slug>: the title (and the post count of an archive), then the blocks. */
export function pageMainHtml(page: Page, labels: Labels): string {
  return (
    `<main id="content"><article class="article"><header><h1>${e(page.title)}</h1>${page.meta ? `<span class="meta">${e(page.meta)}</span>` : ""}</header>` +
    `<div class="work list">${blocksHtml(page.blocks)}${pageEmptyHtml(page, labels)}</div>` +
    `</article></main>`
  );
}

/** The line an inner page shows when none of its blocks has anything to list. */
export function pageEmptyHtml(page: Page, labels: Labels): string {
  const empty = page.blocks.length === 0 || page.blocks.every((b) => b.kind === "archive" && b.count === 0);
  return empty && labels.empty_text ? `<p class="lede">${e(labels.empty_text)}</p>` : "";
}

/** The not-found page: its title, a line of text and a few rows to try. */
export function notFoundMainHtml(notFound: NotFound): string {
  const { title, text, label, rows } = notFound;
  return (
    `<main id="content"><article class="article"><header><h1>${e(title)}</h1><span class="meta">404</span></header>` +
    `${text ? `<p class="lede">${e(text)}</p>` : ""}` +
    `${rows.length > 0 ? `<div class="work list">${sectionHtml({ id: "try", label, rows })}</div>` : ""}` +
    `</article></main>`
  );
}

/** A post at /writing/<slug> (or /<locale>/writing/<slug>): title and date, the cover, the body and the related posts. */
export function postMainHtml(post: Post, rendered: Rendered, labels: Labels): string {
  const date = post.hideDate
    ? ""
    : `<time class="meta"${attr("datetime", post.date)}${attr("title", `${readingMinutes(rendered.words)} ${labels.min_read}`)}>${e(post.dateLabel ?? formatPostDate(post.date))}</time>`;
  const cover = post.cover
    ? `<figure class="cover"><img${attr("src", post.cover.src)}${attr("alt", post.cover.alt)} decoding="async">` +
      `${post.cover.caption ? `<figcaption>${e(post.cover.caption)}</figcaption>` : ""}</figure>`
    : "";
  const related =
    post.related.length > 0 ? `<div class="work list">${sectionHtml({ id: "related", label: labels.related, rows: post.related, bare: true })}</div>` : "";
  return (
    `<main id="content"><article class="article" data-article><header><h1>${e(post.title)}</h1>${date}</header>` +
    `${cover}<div class="prose">${rendered.html}</div>${related}</article></main>`
  );
}

/**
 * The glass contents pill at the bottom of a post (`src/scripts/island.ts`): it names the section
 * you are reading and opens into the list of sections. `label` is "Contents" from the Interface words.
 */
export function islandHtml(title: string, headings: Heading[], label: string): string {
  const sections = headings.filter((h) => h.depth === 2);
  const listed = sections.length > 0;
  const meter = (hidden: boolean) =>
    `<svg viewBox="0 0 16 16" width="16" height="16"${hidden ? ` aria-hidden="true"` : ""} data-meter><circle cx="8" cy="8" r="6"></circle><circle cx="8" cy="8" r="6"></circle></svg>`;
  const list = listed
    ? `<div class="en-island-view" id="en-island-list"><div class="en-island-rows"><span class="en-island-mark" aria-hidden="true"></span>` +
      `<ol>${sections.map((h) => `<li><a${attr("href", `#${h.id}`)} tabindex="-1">${e(h.text)}</a></li>`).join("")}</ol></div></div>`
    : "";
  const foot = listed
    ? `<button type="button" aria-expanded="false" aria-controls="en-island-list"><span class="en-island-line">${meter(true)}` +
      `<span class="en-roll" aria-hidden="true" data-roll>${e(title)}</span><span class="sr-only" data-label>${e(label)}. ${e(title)}</span></span></button>`
    : `<span class="en-island-line" aria-hidden="true">${meter(false)}<span class="en-roll" data-roll>${e(title)}</span><span class="sr-only" data-label></span></span>`;
  return (
    `<div class="en-float" data-float${attr("data-title", title)}${attr("data-contents", label)}>` +
    `<svg class="en-lens" width="0" height="0" aria-hidden="true"><filter id="en-lens" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">` +
    `<feGaussianBlur in="SourceGraphic" stdDeviation="0.5" result="soft"></feGaussianBlur>` +
    `<feImage data-lens-map preserveAspectRatio="none" result="map" x="0" y="0" width="1" height="1"></feImage>` +
    `<feDisplacementMap in="soft" in2="map" scale="26" xChannelSelector="R" yChannelSelector="G"></feDisplacementMap></filter></svg>` +
    `<nav class="en-island en-glass"${attr("aria-label", label)} data-island>${list}<div class="en-island-foot">${foot}</div></nav></div>`
  );
}
