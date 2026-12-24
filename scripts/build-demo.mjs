/**
 * Builds one template's live demo for GitHub Pages (used by scripts/build-pages.mjs).
 *
 * Clients are built against a temporary OvertCMS Core (SQLite) holding only the template's own
 * schema/schema.json and schema/seed.ndjson. Without the `overtcms` CLI on PATH (or OVERTCMS_BIN),
 * templates that declare OVERTCMS_SEED_PREVIEW are built from their seed file instead.
 * Admins are built with VITE_DEMO_MODE=true: in-memory sample data and no sign-in.
 *
 * Demos live under /templates/demos/<name>/, so SITE_BASE (and VITE_BASE_PATH) carry that path.
 * Root-relative links left in the output are then moved under it, and every local link and asset
 * is checked, so templates can keep writing plain `/about` links.
 */
import { execFileSync, execSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { demoName, PAGES_URL } from "./generate-registry.mjs";

const { origin: ORIGIN, pathname: PAGES_PATH } = new URL(PAGES_URL);
const CORE_BIN = process.env.OVERTCMS_BIN || "overtcms";

// ---------------------------------------------------------------------------
// Temporary Core
// ---------------------------------------------------------------------------

function hasCore() {
  try {
    execFileSync(CORE_BIN, ["version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function freePort() {
  return new Promise((done, fail) => {
    const server = createServer();
    server.once("error", fail);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });
}

/** Runs `use(url)` while a Core seeded from the template is serving at `url`. */
async function withSeededCore(template, use) {
  const dir = mkdtempSync(join(tmpdir(), "overtcms-demo-"));
  const port = await freePort();
  const env = {
    ...process.env,
    OVERTCMS_DB_DRIVER: "sqlite",
    OVERTCMS_DB_DSN: join(dir, "core.db"),
    OVERTCMS_MEDIA_LOCAL_DIR: join(dir, "media"),
    OVERTCMS_SECRET_KEY: randomBytes(32).toString("hex"),
    OVERTCMS_DEFAULT_SITE_BASE_URL: ORIGIN,
    OVERTCMS_BIND: `127.0.0.1:${port}`,
    OVERTCMS_PLANES: "delivery",
    OVERTCMS_COOKIE_SECURE: "false",
    OVERTCMS_LOG_LEVEL: "warn",
  };
  let core;
  try {
    const run = (...args) => execFileSync(CORE_BIN, args, { cwd: template.path, env, stdio: ["ignore", "ignore", "inherit"] });
    run("schema", "apply", "--file", "schema/schema.json");
    run("import", "--in", "schema/seed.ndjson");

    core = spawn(CORE_BIN, ["serve"], { cwd: dir, env, stdio: ["ignore", "ignore", "inherit"] });
    const url = `http://127.0.0.1:${port}`;
    const deadline = Date.now() + 60_000;
    while (!(await fetch(`${url}/readyz`).then((r) => r.ok, () => false))) {
      if (core.exitCode !== null || Date.now() > deadline) throw new Error("OvertCMS Core did not start");
      await new Promise((r) => setTimeout(r, 250));
    }
    return await use(url);
  } finally {
    if (core && core.exitCode === null) {
      const exited = new Promise((r) => core.once("exit", r));
      core.kill();
      await exited;
    }
    rmSync(dir, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// Base path
// ---------------------------------------------------------------------------

const URL_ATTRS = new Set(["href", "src", "action", "formaction", "poster", "data"]);
const TAG = /<[a-zA-Z](?:"[^"]*"|'[^']*'|[^>"'])*>/g;
const ATTR = /(\s)([\w:.-]+)=(?:"([^"]*)"|'([^']*)')/g;
const CSS_URL = /url\(\s*(["']?)([^"')]+)\1\s*\)/g;

function files(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name));
}

/** The file GitHub Pages serves for a path inside `root`, or null. */
function servedFile(root, path) {
  let clean;
  try {
    clean = decodeURIComponent(path.split(/[?#]/)[0]);
  } catch {
    return null;
  }
  const target = resolve(root, `.${clean.startsWith("/") ? "" : "/"}${clean}`);
  if (target !== root && !target.startsWith(root + sep)) return null;
  const candidates = clean.endsWith("/") || target === root ? [join(target, "index.html")] : [target, `${target}.html`, join(target, "index.html")];
  return candidates.find((file) => existsSync(file) && statSync(file).isFile()) ?? null;
}

const isRootRelative = (url) => /^\/(?!\/)/.test(url);

/** Splits HTML so tags can be edited without touching script bodies or comments. */
function mapTags(html, edit) {
  const lower = html.toLowerCase();
  const out = [];
  let cursor = 0;

  while (cursor < html.length) {
    const commentIdx = lower.indexOf("<!--", cursor);
    const scriptIdx = lower.indexOf("<script", cursor);
    let next = -1;
    let kind = "";

    if (commentIdx !== -1 && (scriptIdx === -1 || commentIdx < scriptIdx)) {
      next = commentIdx;
      kind = "comment";
    } else if (scriptIdx !== -1) {
      next = scriptIdx;
      kind = "script";
    }

    if (next === -1) {
      out.push(html.slice(cursor).replace(TAG, edit));
      break;
    }

    if (next > cursor) {
      out.push(html.slice(cursor, next).replace(TAG, edit));
    }

    if (kind === "comment") {
      const end = lower.indexOf("-->", next + 4);
      const stop = end === -1 ? html.length : end + 3;
      out.push(html.slice(next, stop));
      cursor = stop;
    } else {
      const afterName = html[next + 7];
      if (afterName && !/[\s/>]/.test(afterName)) {
        out.push(html.slice(next, next + 7));
        cursor = next + 7;
        continue;
      }
      const openEnd = html.indexOf(">", next);
      if (openEnd === -1) {
        out.push(html.slice(next));
        break;
      }
      out.push(html.slice(next, openEnd + 1).replace(TAG, edit));
      const closeStart = lower.indexOf("</script", openEnd + 1);
      if (closeStart === -1) {
        out.push(html.slice(openEnd + 1));
        break;
      }
      const closeEnd = html.indexOf(">", closeStart + 8);
      const stop = closeEnd === -1 ? html.length : closeEnd + 1;
      out.push(html.slice(openEnd + 1, stop));
      cursor = stop;
    }
  }

  return out.join("");
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Moves root-relative URLs, and absolute URLs on the Pages origin, under `base`. */
function rebase(root, base) {
  const prefix = base.replace(/\/$/, "");
  const move = (url) => (isRootRelative(url) && url !== prefix && !url.startsWith(base) ? prefix + url : url);
  const moveCss = (css) => css.replace(CSS_URL, (all, quote, url) => (isRootRelative(url) ? `url(${quote}${move(url)}${quote})` : all));
  const moveAttr = (name, value) => {
    if (name === "srcset" || name === "imagesrcset") return value.replace(/(^|,\s*)(\/[^\s,]*)/g, (_, lead, url) => lead + move(url));
    if (name === "style") return moveCss(value);
    if (!isRootRelative(value)) return value;
    // Other attributes (data-src, data-copy-page, content) hold a URL when it names a built file.
    return URL_ATTRS.has(name) || (value !== "/" && servedFile(root, value)) ? move(value) : value;
  };
  const escapedOrigin = escapeRegExp(ORIGIN);
  const escapedPages = escapeRegExp(PAGES_PATH.replace(/\/$/, ""));
  const absolute = new RegExp(`${escapedOrigin}(?![\\w.:-])(?!${escapedPages}(?![\\w-]))`, "g");

  for (const file of files(root)) {
    const type = extname(file);
    if (![".html", ".css", ".xml", ".txt", ".md", ".json"].includes(type)) continue;
    const before = readFileSync(file, "utf8");
    let text = type === ".css" ? before : before.replace(absolute, ORIGIN + prefix);
    if (type === ".css") text = moveCss(text);
    if (type === ".md" || type === ".txt") text = text.replace(/(\]\()(\/(?!\/)[^)\s]*)/g, (_, lead, url) => lead + move(url));
    if (type === ".html") {
      text = mapTags(text, (tag) =>
        tag.replace(ATTR, (all, space, name, double, single) => {
          const value = double ?? single;
          const next = moveAttr(name.toLowerCase(), value);
          return next === value ? all : `${space}${name}=${double === undefined ? `'${next}'` : `"${next}"`}`;
        }),
      ).replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_, open, css, close) => open + moveCss(css) + close);
    }
    if (text !== before) writeFileSync(file, text);
  }
}

/** Local links and assets in the built HTML and CSS that GitHub Pages would answer with a 404. */
function brokenLinks(root, base) {
  const broken = new Set();
  const check = (file, raw) => {
    const url = raw.replace(/&amp;/g, "&").trim();
    if (!url || url.startsWith("#")) return;
    const page = file.slice(root.length).split(sep).join("/").replace(/^\//, "");
    let target;
    try {
      target = new URL(url, ORIGIN + base + page.replace(/(^|\/)index\.html$/, "$1"));
    } catch {
      broken.add(`${page} -> ${raw} (invalid URL)`);
      return;
    }
    if (target.origin !== ORIGIN) return;
    // A full URL elsewhere on the Pages site (the gallery, another demo) is a deliberate link.
    if (/^https?:/i.test(url) && !target.pathname.startsWith(base)) return;
    const inside = `${target.pathname}/`.startsWith(base);
    if (!inside || !servedFile(root, target.pathname.slice(base.length - 1) || "/")) broken.add(`${page} -> ${raw}`);
  };
  for (const file of files(root)) {
    const type = extname(file);
    if (type !== ".html" && type !== ".css") continue;
    const text = readFileSync(file, "utf8");
    for (const [, , url] of text.matchAll(CSS_URL)) if (!/^(?:data:|#|%23)/.test(url)) check(file, url);
    if (type !== ".html") continue;
    mapTags(text, (tag) => {
      for (const [, , name, double, single] of tag.matchAll(ATTR)) {
        const value = double ?? single;
        if (URL_ATTRS.has(name.toLowerCase()) && !/^<object\b/i.test(tag)) check(file, value);
        if (name.toLowerCase() === "srcset") for (const item of value.split(/,\s+/)) check(file, item.trim().split(/\s+/)[0]);
      }
      return tag;
    });
  }
  return [...broken];
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------

/** Installs, builds and checks one template, then copies its output to `<outDir>/demos/<name>/`. */
export async function buildDemo(template, outDir) {
  const { manifest, path, relPath } = template;
  const name = demoName(manifest);
  const base = `${PAGES_PATH}demos/${name}/`;
  const runtime = manifest.runtime ?? {};
  const run = (command, env = {}) => execSync(command, { cwd: path, env: { ...process.env, ...env }, stdio: "inherit" });

  console.log(`\n--- ${relPath} -> ${base}`);
  if (!existsSync(join(path, "node_modules"))) run(runtime.install ?? "npm ci");

  const dist = join(path, runtime.outputDir ?? "dist");
  rmSync(dist, { recursive: true, force: true });
  const build = (env) => run(runtime.build ?? "npm run build", { SITE_BASE: base, SITE_URL: ORIGIN, ...env });
  if (template.kind === "admin") {
    build({ VITE_DEMO_MODE: "true", VITE_BASE_PATH: base });
  } else if (hasCore()) {
    // Empty values keep a local .env from pointing the demo at another Core.
    await withSeededCore(template, async (url) =>
      build({ OVERTCMS_URL: url, OVERTCMS_DELIVERY_URL: "", OVERTCMS_DELIVERY_API_KEY: "", OVERTCMS_SITE: "", OVERTCMS_SEED_PREVIEW: "" }),
    );
  } else if (manifest.env?.some((v) => v.name === "OVERTCMS_SEED_PREVIEW")) {
    console.log("overtcms CLI not found: building from schema/seed.ndjson (OVERTCMS_SEED_PREVIEW=1)");
    build({ OVERTCMS_SEED_PREVIEW: "1" });
  } else {
    throw new Error(`${relPath} needs the overtcms CLI: put it on PATH or set OVERTCMS_BIN`);
  }

  const target = join(outDir, "demos", name);
  rmSync(target, { recursive: true, force: true });
  cpSync(dist, target, { recursive: true });
  rmSync(dist, { recursive: true, force: true }); // Built for a sub-path: never deploy it as is.
  if (!existsSync(join(target, "index.html"))) throw new Error(`${relPath}: the build has no index.html`);

  rebase(target, base);
  const broken = brokenLinks(target, base);
  if (broken.length) throw new Error(`${relPath}: ${broken.length} broken local link(s) in the demo:\n  ${broken.slice(0, 40).join("\n  ")}`);
  return { name, base, files: files(target).length };
}
