import type { APIRoute, GetStaticPaths } from "astro";
import { model } from "../../lib/site";
import { projectTwin } from "../../lib/twins";

/** A raw Markdown twin of every project case study (`/projects/<slug>.md`), for readers and agents (src/lib/twins.ts). */
export const getStaticPaths = (async () => {
  const { projects } = await model();
  return projects.filter((p) => p.hasPage).map((p) => ({ params: { slug: p.slug } }));
}) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ params }) => projectTwin(await model(), params.slug);
