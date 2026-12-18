import type { APIRoute, GetStaticPaths } from "astro";
import { allAssets } from "../../lib/media";
import { model } from "../../lib/site";

/**
 * Static copies of every media asset the content references (`/media/<assetId>.<ext>`), fetched
 * from OvertCMS at build time so visitors never need to reach Core.
 */
export const getStaticPaths = (async () => {
  await model();
  return allAssets().map((asset) => ({ params: { file: asset.file } }));
}) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ params }) => {
  await model();
  const asset = allAssets().find((a) => a.file === params.file);
  if (!asset) return new Response("Not found", { status: 404 });
  return new Response(asset.bytes, {
    headers: { "content-type": asset.contentType, "cache-control": "public, max-age=31536000, immutable" },
  });
};
