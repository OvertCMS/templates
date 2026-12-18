import type { APIRoute, GetStaticPaths } from "astro";
import { localeModels, models } from "../../../lib/site";
import { projectTwin } from "../../../lib/twins";

/** The Markdown twin of every translated case study, at /<locale>/projects/<slug>.md (src/lib/twins.ts). */
export const getStaticPaths = (async () =>
  (await localeModels()).flatMap((m) =>
    m.projects.filter((p) => p.hasPage && p.local).map((p) => ({ params: { locale: m.i18n.locale, slug: p.slug } })),
  )) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ params }) => projectTwin((await models()).byLocale.get(params.locale!)!, params.slug);
