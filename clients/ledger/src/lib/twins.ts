import type { Model } from "./model";

/**
 * The raw Markdown twin of a post, for readers, agents and llms.txt: `/writing/<slug>.md` in the
 * default language, `/<locale>/writing/<slug>.md` for each translation (src/pages/[locale]/writing/).
 */
export function postTwin(model: Model, slug: string | undefined): Response {
  const { posts, profile } = model;
  const post = posts.find((p) => p.slug === slug);
  if (!post) return new Response("Not found", { status: 404 });
  const head = [`# ${post.title}`, "", post.hideDate ? profile.name : `${profile.name} · ${post.date}`, ""];
  if (post.summary) head.push(`> ${post.summary}`, "");
  return new Response(`${head.join("\n")}\n${post.markdown.trim()}\n`, {
    headers: { "content-type": "text/markdown; charset=utf-8" },
  });
}
