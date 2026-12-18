/**
 * The pieces blocks and pages are made of, as HTML strings: avatars, project covers and cards,
 * experience rows, the timeline, post lists, section heads, the photo grid, link lists and the
 * contents list. One source of truth for this markup.
 */
import type { Heading } from "../lib/markdown";
import { formatLongDate, linkIcon } from "../lib/format";
import type { Experience, Milestone, Photo, Picture, Post, Project } from "../lib/model";
import { attr, classList, esc, externalAttrs } from "./html";
import { icon } from "./icons";

const isHttp = (href: string) => /^https?:\/\//i.test(href);

/**
 * A round avatar: the picture when there is one, otherwise a muted disc with initials (the
 * reference's avatar-fallback idiom). The circle keeps its 1px border either way.
 */
export function avatar(o: { picture?: Picture; text: string; size: number; className?: string; eager?: boolean; fit?: "contain" | "cover" }): string {
  const inner = o.picture
    ? `<img${classList("avatar-img", { "avatar-contain": o.fit === "contain" })}${attr("src", o.picture.src)}${attr("alt", o.picture.alt)}${attr("width", o.size)}${attr("height", o.size)}${attr("loading", o.eager ? "eager" : "lazy")} decoding="async">`
    : `<span class="avatar-fallback" aria-hidden="true">${esc(o.text)}</span>`;
  return `<span${classList("avatar", o.className)}${attr("style", `--size:${o.size}px`)}>${inner}</span>`;
}

function address(p: Project): string {
  const external = p.links.find((l) => l.external);
  if (external) {
    try {
      return new URL(external.href).host.replace(/^www\./, "");
    } catch {
      // Fall through to the project path.
    }
  }
  return p.hasPage ? (p.path ?? `/projects/${p.slug}`) : p.slug;
}

/**
 * The project's cover image, or a generated one: a small browser window whose colours come from a
 * stable hash of the title, with the name set large. Nothing is fetched or rendered at runtime.
 */
export function cover(project: Project, o: { eager?: boolean; large?: boolean } = {}): string {
  if (project.cover) {
    return `<img${classList("cover", "cover-img", { "cover-lg": o.large })}${attr("src", project.cover.src)}${attr("alt", project.cover.alt)} width="1200" height="750"${attr("loading", o.eager ? "eager" : "lazy")} decoding="async">`;
  }
  const stack = project.stack.length > 0 ? `<span class="cover-stack">${esc(project.stack.slice(0, 3).join(" · "))}</span>` : "";
  return (
    `<div${classList("cover", "cover-gen", { "cover-lg": o.large })}${attr("style", `--h:${project.hue}`)} aria-hidden="true">` +
    `<div class="cover-bar"><span class="cover-dots"><i></i><i></i><i></i></span><span class="cover-url">${esc(address(project))}</span></div>` +
    `<div class="cover-stage"><span class="cover-title">${esc(project.title)}</span>${stack}</div></div>`
  );
}

function videoTag(project: Project, className: string, hidden: boolean): string {
  const v = project.video!;
  return `<video class="${className}" autoplay loop muted playsinline preload="metadata"${attr("poster", project.cover?.src)}${hidden ? ' aria-hidden="true"' : ""}><source${attr("src", v.src)}${attr("type", v.type)}></video>`;
}

/** Dark link pills under a card or timeline entry; GitHub and YouTube links get their brand icon. */
function pills(links: Project["links"], className = "pills"): string {
  return `<ul class="${className}">${links
    .map((l) => `<li><a class="pill-link"${attr("href", l.href)}${attr("title", l.note)}${externalAttrs(l.external)}>${icon(linkIcon(l.href), 12)}${esc(l.label)}</a></li>`)
    .join("")}</ul>`;
}

/**
 * A project card in the reference's anatomy: a 160px media strip (a muted, looping video, the
 * cover image or a generated cover), the title, dates and summary, tiny stack badges, then dark
 * link pills.
 */
export function projectCard(project: Project, o: { delay?: number; headingLevel?: 2 | 3 } = {}): string {
  const H = o.headingLevel === 2 ? "h2" : "h3";
  const external = project.href ? isHttp(project.href) : false;
  const target = externalAttrs(external);
  const media = project.href
    ? `<a class="card-media"${attr("href", project.href)} tabindex="-1" aria-hidden="true"${target}>${project.video ? videoTag(project, "cover card-video", false) : cover(project)}</a>`
    : `<div class="card-media">${project.video ? videoTag(project, "cover card-video", true) : cover(project)}</div>`;
  const title = project.href ? `<a${attr("href", project.href)}${target}>${esc(project.title)}</a>` : esc(project.title);
  return (
    `<div class="bf card-wrap"${attr("style", `--d:${o.delay ?? 0}ms`)}><article class="card">${media}` +
    `<div class="card-head"><${H} class="card-title">${title}</${H}>` +
    (project.dates ? `<p class="card-dates"><span>${esc(project.dates)}</span></p>` : "") +
    (project.summary ? `<p class="card-summary">${esc(project.summary)}</p>` : "") +
    `</div><div class="card-content">` +
    (project.stack.length > 0 ? `<ul class="tags" aria-label="Stack">${project.stack.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>` : "") +
    `</div><div class="card-foot">${project.links.length > 0 ? pills(project.links) : ""}</div></article></div>`
  );
}

/**
 * One job or school as a bordered card. Rows with a summary are a native <details>: clicking the
 * card opens it, the chevron turns, and the text eases open (`::details-content` + `interpolate-size`
 * where supported). Rows with only a link open that link; rows with neither are static.
 */
export function experienceRow(item: Experience, delay = 0): string {
  const expandable = Boolean(item.summaryHtml || item.location);
  const initial = item.organization.trim().charAt(0).toUpperCase();
  const target = externalAttrs(item.external);
  const logo = avatar({ picture: item.logo, text: initial, size: 48, fit: "contain", className: "exp-logo" });
  const facts = (item.dates ? `<span class="exp-dates">${esc(item.dates)}</span>` : "") + (item.role ? `<span class="exp-role">${esc(item.role)}</span>` : "");
  let inner: string;
  if (expandable) {
    inner =
      `<details class="exp"><summary>${logo}<h3 class="exp-org">${esc(item.organization)}${icon("chevron", 16, "exp-chev")}</h3>${facts}</summary>` +
      `<div class="exp-body">` +
      (item.location ? `<p class="exp-where">${esc(item.location)}</p>` : "") +
      (item.summaryHtml ? `<div class="exp-text">${item.summaryHtml}</div>` : "") +
      (item.href ? `<p class="exp-visit"><a${attr("href", item.href)}${target}>${esc(item.organization)}${icon("arrow-up-right", 12)}</a></p>` : "") +
      `</div></details>`;
  } else if (item.href) {
    inner = `<a class="exp exp-link"${attr("href", item.href)}${target}>${logo}<span class="exp-org">${esc(item.organization)}${icon("chevron", 16, "exp-chev")}</span>${facts}</a>`;
  } else {
    inner = `<div class="exp">${logo}<span class="exp-org">${esc(item.organization)}</span>${facts}</div>`;
  }
  return `<div class="bf"${attr("style", `--d:${delay}ms`)}>${inner}</div>`;
}

/**
 * The reference's hackathon timeline: a left rule, a round logo per entry sitting on the rule,
 * the date, title, place and description, then small dark link pills. Without a logo the badge
 * shows the icon of the milestone's category on a muted disc.
 */
export function timeline(items: Milestone[], o: { delay?: number; headingLevel?: 2 | 3 } = {}): string {
  const delay = o.delay ?? 0;
  const H = o.headingLevel === 2 ? "h2" : "h3";
  const rows = items
    .map((m, n) => {
      const badge = m.logo
        ? avatar({ picture: m.logo, text: "", size: 48, fit: "contain", className: "tl-logo" })
        : `<span class="avatar" style="--size:48px" aria-hidden="true"><span class="avatar-fallback">${icon(m.icon, 18)}</span></span>`;
      return (
        `<li class="bf"${attr("style", `--d:${delay + n * 50}ms`)}><div class="tl-item"><span class="tl-badge">${badge}</span><div class="tl-body">` +
        (m.dateLabel ? `<p class="tl-date"><time${attr("datetime", m.date)}>${esc(m.dateLabel)}</time></p>` : "") +
        `<${H} class="tl-title">${esc(m.title)}</${H}>` +
        (m.location ? `<p class="tl-where">${esc(m.location)}</p>` : "") +
        (m.description ? `<p class="tl-desc">${esc(m.description)}</p>` : "") +
        `</div>${m.links.length > 0 ? pills(m.links, "tl-links pills") : ""}</div></li>`
      );
    })
    .join("");
  return `<div class="bf"${attr("style", `--d:${delay}ms`)}><ul class="timeline">${rows}</ul></div>`;
}

/**
 * Blog rows in the reference's idiom: a tight title over a small date (ISO by default). `locale`
 * writes long dates in the page's language (left out for the default language).
 */
export function postList(
  posts: Post[],
  o: { delay?: number; headingLevel?: 2 | 3; dateStyle?: "iso" | "long" | "hidden"; locale?: string } = {},
): string {
  const delay = o.delay ?? 0;
  const H = o.headingLevel === 2 ? "h2" : "h3";
  const style = o.dateStyle ?? "iso";
  const dateOf = (post: Post) => (style === "hidden" || post.hideDate ? "" : style === "long" ? formatLongDate(post.date, o.locale) : post.date);
  return `<ul class="posts">${posts
    .map((post, n) => {
      const date = dateOf(post);
      return (
        `<li class="bf"${attr("style", `--d:${delay + n * 50}ms`)}><a${attr("href", post.href)}><${H} class="post-title">${esc(post.title)}</${H}>` +
        (date ? `<time class="post-date"${attr("datetime", post.date)}>${esc(date)}</time>` : "") +
        `</a></li>`
      );
    })
    .join("")}</ul>`;
}

/**
 * The reference's centred section header: a dark pill, a large tight title and a muted intro.
 * Every part comes from the block in OvertCMS and is left out when empty.
 */
export function sectionHead(o: { id: string; pill?: string; title?: string; introHtml?: string; delay?: number; level?: 1 | 2 }): string {
  if (!(o.pill || o.title || o.introHtml)) return "";
  const H = o.level === 1 ? "h1" : "h2";
  return (
    `<div class="bf"${attr("style", `--d:${o.delay ?? 0}ms`)}><header class="section-head">` +
    (o.pill ? `<p class="pill">${esc(o.pill)}</p>` : "") +
    (o.title ? `<${H}${attr("id", o.id)} class="section-title">${esc(o.title)}</${H}>` : "") +
    (o.introHtml ? `<p class="section-intro">${o.introHtml}</p>` : "") +
    `</header></div>`
  );
}

/**
 * The photo grid under About: two columns on phones, three from 640px, 16px gaps, 10px corners,
 * each photo in its own shape. Every photo blurs in when it scrolls into view, 50ms after the
 * one before it (src/scripts/inview.ts); without JavaScript they are simply shown.
 */
export function photos(list: Photo[], label: string): string {
  return `<div class="photos" role="list"${attr("aria-label", label)}>${list
    .map(
      (p, i) =>
        `<div class="bf-iv" role="listitem"${attr("style", `--d:${250 + i * 50}ms`)} data-inview><img class="photo"${attr("src", p.src)}${attr("alt", p.alt)} loading="lazy" decoding="async"${attr("style", p.ratio ? `aspect-ratio:${p.ratio}` : undefined)}></div>`,
    )
    .join("")}</div>`;
}

/**
 * A short list of other entries under a ruled heading, at the end of a post or case study: related
 * posts, or the other projects. Rows use the blog list's title-over-small-line idiom.
 */
export function postLinks(id: string, heading: string, items: { href: string; title: string; meta?: string }[]): string {
  if (items.length === 0) return "";
  return (
    `<nav class="more-projects"${attr("aria-labelledby", heading ? id : undefined)}>` +
    (heading ? `<h2${attr("id", id)} class="block-title block-title-gap">${esc(heading)}</h2>` : "") +
    `<ul class="posts">${items
      .map(
        (item) =>
          `<li><a${attr("href", item.href)}${externalAttrs(isHttp(item.href))}><span class="post-title">${esc(item.title)}</span>${item.meta ? `<span class="post-date">${esc(item.meta)}</span>` : ""}</a></li>`,
      )
      .join("")}</ul></nav>`
  );
}

/** "On this page": the post's headings, fixed beside the column on wide screens (hidden below 1280px). */
export function toc(headings: Heading[], title: string): string {
  if (headings.length <= 1) return "";
  return (
    `<aside class="toc"${attr("aria-labelledby", title ? "toc-title" : undefined)}><nav>` +
    (title ? `<p id="toc-title" class="toc-title">${esc(title)}</p>` : "") +
    `<ul>${headings.map((h) => `<li${attr("style", `padding-left:${(h.depth - 2) * 12}px`)}><a${attr("href", `#${h.id}`)}>${esc(h.text)}</a></li>`).join("")}</ul></nav></aside>`
  );
}
