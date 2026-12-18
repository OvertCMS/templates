/**
 * The body of a blog post page and of a project case study, shared by
 * src/pages/blog/[slug].astro and src/pages/projects/[slug].astro.
 * `main` goes into `<main>`, `aside` (the "On this page" list) after the footer.
 */
import { formatPostDate } from "../lib/format";
import { dateLocale } from "../lib/i18n";
import type { Rendered } from "../lib/markdown";
import type { Model, Post, Project } from "../lib/model";
import { attr, esc, externalAttrs } from "./html";
import { icon } from "./icons";
import { cover, postLinks, toc } from "./parts";

export interface EntryPage {
  main: string;
  aside: string;
}

/**
 * A blog post: the reference's tight title, a date line written as Site settings › Date on posts
 * says, an optional cover, the body, related posts, older/newer links and an "On this page" list.
 */
export function renderPostPage(model: Model, post: Post, body: Pick<Rendered, "html" | "headings">): EntryPage {
  const { settings } = model;
  const words = settings.labels;
  const index = model.posts.findIndex((p) => p.id === post.id);
  const newer = settings.showPager && index > 0 ? model.posts[index - 1] : undefined;
  const older = settings.showPager && index >= 0 ? model.posts[index + 1] : undefined;
  const date = post.hideDate ? "" : formatPostDate(post.date, settings.postDate, settings.ago, dateLocale(model.i18n));
  const pagerLink = (p: Post, label: string) =>
    `<a${attr("href", p.href)}>${label ? `<span class="pager-label">${esc(label)}</span>` : ""}<span class="pager-title">${esc(p.title)}</span></a>`;
  const main =
    `<section class="post"><h1 class="post-title-lg">${esc(post.title)}</h1>` +
    (date ? `<div class="post-meta"><p><time${attr("datetime", post.date)}>${esc(date)}</time></p></div>` : "") +
    (post.cover
      ? `<figure class="post-cover"><div class="entry-cover"><img class="cover"${attr("src", post.cover.src)}${attr("alt", post.cover.alt)} width="1200" height="750" decoding="async"></div>` +
        (post.cover.caption ? `<figcaption class="figure-caption">${esc(post.cover.caption)}</figcaption>` : "") +
        `</figure>`
      : "") +
    `<article class="prose">${body.html}</article>` +
    postLinks("related-posts", words.related_posts, post.related.map((p) => ({ href: p.href, title: p.title, meta: p.hideDate ? "" : p.date }))) +
    (newer || older ? `<nav class="pager" aria-label="More posts">${older ? pagerLink(older, words.older) : ""}${newer ? pagerLink(newer, words.newer) : ""}</nav>` : "") +
    `</section>`;
  return { main, aside: settings.showContents ? toc(body.headings, words.on_this_page) : "" };
}

/**
 * A project case study. The reference has no project pages, so this one borrows its blog-post
 * layout (tight title, small date line, Tailwind-typography body) and the card's badges and pills.
 */
export function renderProjectPage(model: Model, project: Project, body: Pick<Rendered, "html" | "headings">): EntryPage {
  const { settings } = model;
  const words = settings.labels;
  const path = project.path ?? `/projects/${project.slug}`;
  // The next projects in order; each opens its case study, or its first link when it has none.
  const others = model.projects.filter((p) => p.id !== project.id && p.href).slice(0, 3);
  const links = project.links.filter((l) => l.href !== path);
  const media = project.video
    ? `<video class="cover cover-img cover-lg" autoplay loop muted playsinline preload="metadata"${attr("poster", project.cover?.src)} aria-hidden="true"><source${attr("src", project.video.src)}${attr("type", project.video.type)}></video>`
    : cover(project, { eager: true, large: true });
  const main =
    `<section class="post"><h1 class="post-title-lg">${esc(project.title)}</h1><div class="post-meta"><p>${esc(project.dates)}</p></div>` +
    `<div class="entry-cover">${media}</div>` +
    (project.stack.length > 0 ? `<ul class="tags tags-md" aria-label="Stack">${project.stack.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>` : "") +
    (links.length > 0
      ? `<ul class="pills pills-md">${links
          .map(
            (l) =>
              `<li><a class="pill-link pill-link-md"${attr("href", l.href)}${attr("title", l.note)}${externalAttrs(l.external)}>${icon(l.external ? "website" : "file", 12)}${esc(l.label)}</a></li>`,
          )
          .join("")}</ul>`
      : "") +
    `<article class="prose"><p class="lead">${esc(project.summary)}</p>${body.html}</article>` +
    postLinks("related-posts", words.related_posts, project.related.map((p) => ({ href: p.href, title: p.title, meta: p.hideDate ? "" : p.date }))) +
    postLinks("more-projects", words.more_projects, others.map((p) => ({ href: p.href ?? "", title: p.title, meta: p.dates }))) +
    `</section>`;
  return { main, aside: settings.showContents ? toc(body.headings, words.on_this_page) : "" };
}
