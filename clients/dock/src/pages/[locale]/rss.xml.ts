import type { APIRoute, GetStaticPaths } from "astro";
import { rssFeed } from "../../lib/feed";
import { localeModels, models, siteOrigin } from "../../lib/site";

/** RSS 2.0 feed of each other language's posts, at /<locale>/rss.xml (src/lib/feed.ts). */
export const getStaticPaths = (async () => (await localeModels()).map((m) => ({ params: { locale: m.i18n.locale } }))) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ params, site }) => rssFeed((await models()).byLocale.get(params.locale!)!, siteOrigin(site));
