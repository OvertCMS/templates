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

const ALLOWED_STATUS_CODES = new Set([301, 302, 303, 307, 308]);
const SAFE_PATH = /^\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]*$/;
const seen = new Set();
const rules = [];

function sanitizeTarget(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/")) {
    const normalized = trimmed.replace(/\/+$/, "") || "/";
    return SAFE_PATH.test(normalized) ? normalized : null;
  }
  try {
    const parsed = new URL(trimmed);
    if ((parsed.protocol === "http:" || parsed.protocol === "https:") && !/[\s;"'{}<>\\]/.test(parsed.href)) {
      return parsed.href;
    }
  } catch {
    return null;
  }
  return null;
}

function sanitizeSource(raw) {
  if (typeof raw !== "string") return null;
  const normalized = raw.trim().replace(/\/+$/, "") || "/";
  return SAFE_PATH.test(normalized) ? normalized : null;
}

for (const r of redirectsRes?.redirects ?? redirectsRes?.items ?? []) {
  if (!r) continue;
  const from = sanitizeSource(r.fromPath);
  const to = sanitizeTarget(r.toPath);
  const status = Number(r.statusCode);
  const code = ALLOWED_STATUS_CODES.has(status) ? status : 301;
  if (!from || !to || from === to || seen.has(from) || livePaths.has(from)) continue;
  seen.add(from);
  rules.push({ from, to, code });
}

for (const rawRule of slugRedirects) {
  const from = sanitizeSource(rawRule.from);
  const to = sanitizeTarget(rawRule.to);
  if (!from || !to || seen.has(from) || livePaths.has(from)) continue;
  seen.add(from);
  rules.push({ from, to, code: 301 });
}

const netlify = rules.length ? `${rules.map((r) => `${r.from} ${r.to} ${r.code}`).join("\n")}\n` : "# No active redirects\n";
const nginx = rules.length
  ? `${rules.map((r) => `location = ${r.from} { return ${r.code} ${r.to}; }`).join("\n")}\n`
  : "# No active redirects\n";

await writeFile(resolve("dist", "_redirects"), netlify, "utf8");
await writeFile(resolve("dist", "_overtcms-redirects.conf"), nginx, "utf8");
console.log(`Generated dist/_redirects and dist/_overtcms-redirects.conf (${rules.length} rules) from ${baseUrl}`);
