import type { APIRoute, GetStaticPaths } from "astro";
import { models } from "../lib/site";

/**
 * Redirects managed in OvertCMS, written next to the pages at build time:
 *   /_redirects                 Cloudflare Pages and Netlify format
 *   /_overtcms-redirects.conf   nginx rules, for an `include` in a self-hosted nginx server block
 * A redirect never shadows a page that exists, in any language.
 */
const FILES = ["_redirects", "_overtcms-redirects.conf"] as const;

export const getStaticPaths = (() => FILES.map((file) => ({ params: { file } }))) satisfies GetStaticPaths;

const safePath = (p: string) => /^\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]*$/.test(p);
const safeTarget = (p: string) => safePath(p) || /^https?:\/\/[^\s"'`\\]+$/.test(p);

export const GET: APIRoute = async ({ params }) => {
  const all = await models();
  const { redirects } = all.default;
  const live = new Set(
    [...all.byLocale.values()].flatMap(({ pages, posts, projects }) => [
      ...pages.map((p) => p.path),
      ...posts.map((p) => p.href),
      ...projects.filter((p) => p.hasPage && p.local).map((p) => p.path!),
    ]),
  );
  const rules = redirects.filter((r) => safePath(r.fromPath) && safeTarget(r.toPath) && !live.has(r.fromPath.replace(/\/+$/, "") || "/"));

  if (params.file === "_redirects") {
    const body = rules.map((r) => `${r.fromPath} ${r.toPath} ${r.statusCode}`).join("\n");
    return new Response(body ? `${body}\n` : "", { headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  const nginx = rules.map((r) => `location = ${r.fromPath} { return ${r.statusCode} ${r.toPath}; }`);
  return new Response(`# Redirects from OvertCMS\n${nginx.join("\n")}\n`, {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
};
