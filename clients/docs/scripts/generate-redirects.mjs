#!/usr/bin/env node
/**
 * Writes redirect rules for the static build, after `astro build`:
 *
 *   dist/_redirects                Cloudflare Pages / Netlify format
 *   dist/_overtcms-redirects.conf  nginx `location` rules (used by the Docker image)
 *
 * Rules come from:
 *   1. Active CMS redirects (`GET /delivery/v1/redirects`) with their exact status code,
 *      skipping any rule whose `fromPath` would shadow a live page or API reference.
 *   2. Slug-to-path 301s for pages whose slug differs from their path
 *      (for example `/configuration -> /guides/configuration`).
 */
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { loadEnv } from "vite";

for (const [key, value] of Object.entries(loadEnv("production", process.cwd(), ""))) {
  if (process.env[key] === undefined) process.env[key] = value;
}

const origin = (process.env.OVERTCMS_URL || "http://127.0.0.1:8080").replace(/\/+$/, "");
const baseUrl = (process.env.OVERTCMS_DELIVERY_URL || `${origin}/delivery/v1`).replace(/\/+$/, "");
const apiKey = process.env.OVERTCMS_DELIVERY_API_KEY?.trim();

const headers = { Accept: "application/json" };
if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

async function fetchJson(path) {
  const res = await fetch(`${baseUrl}/${path.replace(/^\/+/, "")}`, { headers });
  if (!res.ok) return null;
  return res.json();
}

async function listAll(postType) {
  const out = [];
  let cursor = "";
  for (let i = 0; i < 50; i++) {
    const qs = cursor ? `?limit=100&cursor=${encodeURIComponent(cursor)}` : "?limit=100";
    const res = await fetchJson(`${postType}${qs}`).catch(() => null);
    if (!res?.items) break;
    out.push(...res.items);
    if (!res.hasMore || !res.nextCursor) break;
    cursor = res.nextCursor;
  }
  return out;
}

const clean = (path) => path.replace(/^\/+|\/+$/g, "").replace(/\/{2,}/g, "/");

const [redirectsRes, pageItems, specItems] = await Promise.all([
  fetchJson("redirects").catch(() => null),
  listAll("doc_pages"),
  listAll("api_specs"),
]);

// Collect all live generated routes so a redirect can never shadow a real published page.
const livePaths = new Set(["/"]);
const slugRedirects = [];

for (const raw of pageItems) {
  const data = raw?.data ?? {};
  const slug = typeof raw?.slug === "string" ? raw.slug.trim() : "";
  const path = clean(typeof data.path === "string" ? data.path.trim() : slug);
  if (!path) continue;
  const target = `/${path}`;
  livePaths.add(target);
  if (slug && `/${slug}` !== target) slugRedirects.push({ from: `/${slug}`, to: target });
}

for (const raw of specItems) {
  const data = raw?.data ?? {};
  const slug = typeof raw?.slug === "string" ? raw.slug.trim() : "";
  const path = clean(typeof data.path === "string" ? data.path.trim() : `api-reference/${slug}`);
  if (path) livePaths.add(`/${path}`);
}

const SAFE_PATH = /^\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]*$/;
const seen = new Set();
const rules = [];

for (const r of redirectsRes?.redirects ?? redirectsRes?.items ?? []) {
  if (!r || typeof r.fromPath !== "string" || typeof r.toPath !== "string") continue;
  const from = r.fromPath.replace(/\/+$/, "") || "/";
  const to = r.toPath.replace(/\/+$/, "") || "/";
  const code = [301, 302, 303, 307, 308].includes(Number(r.statusCode)) ? Number(r.statusCode) : 301;
  if (from === to || seen.has(from) || livePaths.has(from)) continue;
  seen.add(from);
  rules.push({ from, to, code });
}

for (const { from, to } of slugRedirects) {
  if (seen.has(from) || livePaths.has(from)) continue;
  seen.add(from);
  rules.push({ from, to, code: 301 });
}

const isAbsolute = (to) => /^https?:\/\//i.test(to);
const nginxSafe = rules.filter(
  (r) => SAFE_PATH.test(r.from) && (SAFE_PATH.test(r.to) || (isAbsolute(r.to) && !/[\s;"'{}]/.test(r.to))),
);

const netlify = rules.length ? `${rules.map((r) => `${r.from} ${r.to} ${r.code}`).join("\n")}\n` : "# No active redirects\n";
const nginx = nginxSafe.length
  ? `${nginxSafe.map((r) => `location = ${r.from} { return ${r.code} ${r.to}; }`).join("\n")}\n`
  : "# No active redirects\n";

await writeFile(resolve("dist", "_redirects"), netlify, "utf8");
await writeFile(resolve("dist", "_overtcms-redirects.conf"), nginx, "utf8");
console.log(`Generated dist/_redirects and dist/_overtcms-redirects.conf (${rules.length} rules) from ${baseUrl}`);
