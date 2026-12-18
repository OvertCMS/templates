import type { APIRoute } from "astro";
import { rssFeed } from "../lib/feed";
import { model, siteOrigin } from "../lib/site";

/** RSS 2.0 feed of the default language's posts with full content (src/lib/feed.ts). */
export const GET: APIRoute = async ({ site }) => rssFeed(await model(), siteOrigin(site));
