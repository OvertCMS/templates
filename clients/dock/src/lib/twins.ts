import type { Model } from "./model";

/**
 * Raw Markdown twins of posts and case studies, for readers, agents and llms.txt: `/blog/<slug>.md`
 * and `/projects/<slug>.md` in the default language, `/<locale>/blog/<slug>.md` and
 * `/<locale>/projects/<slug>.md` for each translation (src/pages/[locale]/).
 */
const markdown = (body: string) => new Response(body, { headers: { "content-type": "text/markdown; charset=utf-8" } });

/** The twin of the post at `slug` in this model's language. */
export function postTwin(model: Model, slug: string | undefined): Response {
  const { posts, profile } = model;
  const post = posts.find((p) => p.slug === slug);
  if (!post) return new Response("Not found", { status: 404 });
  const head = [`# ${post.title}`, "", [profile.name, post.hideDate ? "" : post.date].filter(Boolean).join(" · "), ""];
  if (post.summary) head.push(`> ${post.summary}`, "");
  return markdown(`${head.join("\n")}\n${post.markdown.trim()}\n`);
}

/** The twin of the case study at `slug` written in this model's language. */
export function projectTwin(model: Model, slug: string | undefined): Response {
  const { projects, profile } = model;
  const project = projects.find((p) => p.slug === slug && p.hasPage && p.local);
  if (!project) return new Response("Not found", { status: 404 });
  const head = [`# ${project.title}`, "", [profile.name, project.dates].filter(Boolean).join(" · "), "", `> ${project.summary}`, ""];
  if (project.stack.length) head.push(`Stack: ${project.stack.join(", ")}`, "");
  return markdown(`${head.join("\n")}\n${(project.markdown ?? "").trim()}\n`);
}
