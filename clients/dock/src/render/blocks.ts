/**
 * Renders a page's blocks in the order of its block list. Every block keeps the reference's markup
 * and blur-fade step whatever its position, so reordering never slows the page.
 *
 * On a page without a hero, the first block is the page's title block: its heading becomes the h1
 * and it takes the reference's page layout (the Projects, Blog and Milestones pages). Every other
 * block renders as a home-page section.
 *
 * The site writes the result with `set:html` (src/pages/index.astro, src/pages/[page].astro).
 */
import { dateLocale } from "../lib/i18n";
import type { Block, Model } from "../lib/model";
import { attr, classList, esc } from "./html";
import { icon } from "./icons";
import { avatar, experienceRow, photos, postList, projectCard, sectionHead, timeline } from "./parts";

// Blur-fade timing measured on the reference: 40ms, plus 40ms per step, plus 50ms per list item.
const at = (step: number, item = 0) => 40 + step * 40 + item * 50;
const STEP: Record<Block["type"], number> = { hero: 1, text: 3, image: 3, photos: 0, experience: 5, skills: 9, projects: 11, timeline: 13, posts: 15, links: 15, contact: 16 };
// Screen-reader names of the availability states; the visible note comes from the CMS.
const STATUS = { open: "Open to work", limited: "Limited availability", booked: "Booked" } as const;

const isHttp = (href: string) => /^https?:\/\//i.test(href);
const d = (ms: number) => attr("style", `--d:${ms}ms`);

/** One rendered block: the block and its `<section>`. */
export interface RenderedBlock {
  block: Block;
  html: string;
}

/** Every block of a page as its own HTML string, in order. */
export function renderBlockList(model: Model, blocks: Block[], pageTitle: string): RenderedBlock[] {
  const { profile } = model;
  const lead = blocks.some((b) => b.type === "hero") ? -1 : 0;
  const seen = new Map<string, number>();
  return blocks.map((b, i) => {
    // A repeated block type moves two steps later each time, like Work then Education on the reference.
    const n = seen.get(b.type) ?? 0;
    seen.set(b.type, n + 1);
    const page = i === lead;
    const step = page ? 1 : Math.min(STEP[b.type] + 2 * n, 17);
    const hid = b.anchor ? `${b.anchor}-title` : `block-${b.index}-title`;
    const H = page ? "h1" : "h2";
    const labelled = b.heading ? hid : undefined;
    const srTitle = page && !b.heading ? `<h1 class="sr-only">${esc(pageTitle)}</h1>` : "";
    const more = (m: { href: string; label: string } | undefined, ms: number, left = false) =>
      m ? `<p${classList("more", { "more-left": left }, "bf")}${d(ms)}><a${attr("href", m.href)}>${esc(m.label)}${icon("chevron")}</a></p>` : "";
    const pageTitleH1 = (heading: string | undefined) =>
      `<div class="bf"${d(at(1))}><h1${attr("id", hid)}${classList("page-title", { "sr-only": !heading })}>${esc(heading || pageTitle)}</h1></div>`;

    let html: string;
    switch (b.type) {
      case "hero": {
        const meta = b.availability
          ? `<p class="hero-meta bf"${d(at(2))}><span${classList("status", `status-${b.availability.state}`)}><span class="status-dot" aria-hidden="true"></span><span class="sr-only">${esc(STATUS[b.availability.state])}: </span>${esc(b.availability.note)}</span>` +
            (b.location ? `<span class="hero-where">${icon("pin", 12)}${esc(b.location)}</span>` : "") +
            `</p>`
          : "";
        html =
          `<section${attr("id", b.anchor)} aria-label="Introduction"><div class="hero"><div class="hero-text">` +
          `<h1 class="hero-title bf bf-lg"${d(at(1))}>${esc(b.heading)}</h1>` +
          (b.text ? `<p class="hero-headline bf bf-lg"${d(at(1))}>${esc(b.text)}</p>` : "") +
          meta +
          `</div><div class="bf"${d(at(1))}>${avatar({ picture: profile.avatar, text: profile.monogram, size: 112, className: "hero-avatar", eager: true })}</div></div></section>`;
        break;
      }
      case "text":
        html = page
          ? `<section${attr("id", b.anchor)}${attr("aria-labelledby", hid)}>${pageTitleH1(b.heading)}<div class="about bf"${d(at(2))}>${b.html}</div></section>`
          : `<section${attr("id", b.anchor)}${attr("aria-labelledby", labelled)}>` +
            (b.heading ? `<div class="bf"${d(at(step))}><h2${attr("id", hid)} class="block-title">${esc(b.heading)}</h2></div>` : "") +
            `<div class="about bf"${d(at(step + 1))}>${b.html}</div></section>`;
        break;
      case "photos":
        html =
          `<section${attr("id", b.anchor)}${attr("aria-labelledby", labelled)}>${srTitle}` +
          (b.heading ? `<${H}${attr("id", hid)} class="block-title block-title-gap">${esc(b.heading)}</${H}>` : "") +
          `${photos(b.photos, b.heading ?? "Photos")}</section>`;
        break;
      case "experience":
      case "skills":
        html =
          `<section${attr("id", b.anchor)}${attr("aria-labelledby", labelled)}>${srTitle}<div class="rows">` +
          (b.heading ? `<div class="bf"${d(at(step))}><${H}${attr("id", hid)} class="block-title">${esc(b.heading)}</${H}></div>` : "") +
          (b.type === "experience"
            ? b.items.map((item, i) => experienceRow(item, at(step + 1, i))).join("")
            : `<ul class="skills">${b.skills.map((skill, i) => `<li class="bf"${d(at(step + 1, i))}><span class="badge">${esc(skill)}</span></li>`).join("")}</ul>`) +
          `</div></section>`;
        break;
      case "projects":
        html = page
          ? `<section${attr("id", b.anchor)} class="projects-page"${attr("aria-label", b.heading ? undefined : pageTitle)}>` +
            sectionHead({ id: hid, level: 1, pill: b.badge, title: b.heading, introHtml: b.introHtml, delay: at(1) }) +
            (!b.heading ? `<h1 class="sr-only">${esc(pageTitle)}</h1>` : "") +
            `<div class="grid">${b.items.map((p, i) => projectCard(p, { delay: at(2, i), headingLevel: 2 })).join("")}</div>` +
            more(b.more, at(2, b.items.length)) +
            `</section>`
          : `<section${attr("id", b.anchor)}${attr("aria-labelledby", labelled)}><div class="showcase">` +
            sectionHead({ id: hid, pill: b.badge, title: b.heading, introHtml: b.introHtml, delay: at(step) }) +
            `<div class="grid">${b.items.map((p, i) => projectCard(p, { delay: at(step + 1, i) })).join("")}</div>` +
            more(b.more, at(step + 1, b.items.length)) +
            `</div></section>`;
        break;
      case "timeline":
        html =
          `<section${attr("id", b.anchor)}${classList({ "timeline-page": page })}${attr("aria-labelledby", labelled)}${attr("aria-label", page && !b.heading ? pageTitle : undefined)}><div class="showcase">` +
          sectionHead({ id: hid, level: page ? 1 : 2, pill: b.badge, title: b.heading, introHtml: b.introHtml, delay: at(step) }) +
          srTitle +
          timeline(b.items, { delay: at(step + 1), headingLevel: page ? 2 : 3 }) +
          more(b.more, at(step + 1, b.items.length)) +
          `</div></section>`;
        break;
      case "posts":
        html = page
          ? `<section${attr("id", b.anchor)} class="blog"${attr("aria-labelledby", hid)}>${pageTitleH1(b.heading)}` +
            (b.introHtml ? `<p class="page-intro bf" style="--d:100ms">${b.introHtml}</p>` : "") +
            postList(b.items, { delay: at(2), headingLevel: 2, dateStyle: b.dateStyle, locale: dateLocale(model.i18n) }) +
            more(b.more, at(2, b.items.length), true) +
            `</section>`
          : `<section${attr("id", b.anchor)}${attr("aria-labelledby", labelled)}>` +
            (b.heading ? `<div class="bf"${d(at(step))}><h2${attr("id", hid)} class="block-title block-title-gap">${esc(b.heading)}</h2></div>` : "") +
            (b.introHtml ? `<p class="block-intro bf"${d(at(step))}>${b.introHtml}</p>` : "") +
            postList(b.items, { delay: at(step + 1), dateStyle: b.dateStyle, locale: dateLocale(model.i18n) }) +
            more(b.more, at(step + 1, b.items.length), true) +
            `</section>`;
        break;
      case "contact":
        html =
          `<section${attr("id", b.anchor)}${attr("aria-labelledby", labelled)}>${srTitle}<div class="contact"><div class="bf"${d(at(step))}><div class="contact-inner">` +
          (b.badge ? `<p class="pill">${esc(b.badge)}</p>` : "") +
          (b.heading ? `<${H}${attr("id", hid)} class="section-title">${esc(b.heading)}</${H}>` : "") +
          `<p class="contact-text">${b.html}</p></div></div></div></section>`;
        break;
      case "links":
        html =
          `<section${attr("id", b.anchor)}${attr("aria-labelledby", page ? hid : labelled)}>` +
          (page
            ? pageTitleH1(b.heading)
            : b.heading
              ? `<div class="bf"${d(at(step))}><h2${attr("id", hid)} class="block-title block-title-gap">${esc(b.heading)}</h2></div>`
              : "") +
          `<ul class="posts">${b.links
            .map(
              (l, n) =>
                `<li class="bf"${d(at(step + 1, n))}><a${attr("href", l.href)}${isHttp(l.href) ? ' target="_blank" rel="noopener"' : ""}><span class="post-title">${esc(l.label)}</span>${l.note ? `<span class="post-date">${esc(l.note)}</span>` : ""}</a></li>`,
            )
            .join("")}</ul></section>`;
        break;
      case "image":
        html =
          `<section${attr("id", b.anchor)}${attr("aria-labelledby", labelled)}>${srTitle}` +
          (b.heading ? `<div class="bf"${d(at(step))}><${H}${attr("id", hid)} class="block-title block-title-gap">${esc(b.heading)}</${H}></div>` : "") +
          `<figure class="figure bf"${d(at(step + 1))}><img class="photo"${attr("src", b.image.src)}${attr("alt", b.image.alt)} loading="lazy" decoding="async">` +
          (b.image.caption ? `<figcaption class="figure-caption">${esc(b.image.caption)}</figcaption>` : "") +
          `</figure></section>`;
        break;
      default:
        html = "";
    }
    return { block: b, html };
  });
}

/** A page's blocks as one HTML string, as the site writes them into `<main>`. */
export function renderBlocks(model: Model, blocks: Block[], pageTitle: string): string {
  return renderBlockList(model, blocks, pageTitle)
    .map((r) => r.html)
    .join("");
}
