import type { APIRoute } from "astro";
import { model, siteOrigin } from "../lib/site";

/**
 * robots.txt from OvertCMS Visibility: Core's own (indexing, disallowed paths, AI crawler policy,
 * custom rules), or the seed's settings written the same way, with the Sitemap line pointed at this
 * site. Core leaves the line out when the sitemap or its directive is turned off.
 */
export const GET: APIRoute = async ({ site }) => {
  const { visibility: vis } = await model();
  const origin = siteOrigin(site);
  const body = vis.robotsTxt.replace(/^Sitemap:[ \t]*\S*[ \t]*$/gim, `Sitemap: ${origin}/sitemap.xml`);
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8" } });
};
