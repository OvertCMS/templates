import type { APIRoute, GetStaticPaths } from "astro";
import { model } from "../../lib/site";
import { postTwin } from "../../lib/twins";

/** A raw Markdown twin of every post (`/writing/<slug>.md`), for readers, agents and llms.txt (src/lib/twins.ts). */
export const getStaticPaths = (async () => {
  const { posts } = await model();
  return posts.map((post) => ({ params: { slug: post.slug } }));
}) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ params }) => postTwin(await model(), params.slug);
