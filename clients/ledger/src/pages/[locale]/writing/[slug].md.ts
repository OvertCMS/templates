import type { APIRoute, GetStaticPaths } from "astro";
import { localeModels, models } from "../../../lib/site";
import { postTwin } from "../../../lib/twins";

/** The Markdown twin of every translated post, at /<locale>/writing/<slug>.md (src/lib/twins.ts). */
export const getStaticPaths = (async () =>
  (await localeModels()).flatMap((m) => m.posts.map((post) => ({ params: { locale: m.i18n.locale, slug: post.slug } })))) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ params }) => postTwin((await models()).byLocale.get(params.locale!)!, params.slug);
