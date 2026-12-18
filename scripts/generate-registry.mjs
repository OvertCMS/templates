#!/usr/bin/env node
/**
 * Builds registry.json and the template catalog table in README.md from every
 * admins/<slug>/overtcms.template.json and clients/<slug>/overtcms.template.json.
 *
 *   node scripts/generate-registry.mjs          write registry.json and update README.md
 *   node scripts/generate-registry.mjs --check  exit 1 if either file is out of date (CI)
 *
 * Output is deterministic: templates are sorted by kind (admins first) then slug, keys are
 * written in a fixed order, and no timestamps are recorded. A template folder that git ignores
 * (for example a local work in progress listed in .git/info/exclude) is not part of the catalog.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const KIND_DIRS = [
  { kind: "admin", dir: "admins" },
  { kind: "client", dir: "clients" },
];
export const MANIFEST = "overtcms.template.json";
export const CATALOG_START = "<!-- TEMPLATE_CATALOG:START -->";
export const CATALOG_END = "<!-- TEMPLATE_CATALOG:END -->";
const REPO = "OvertCMS/templates";

/** The folders (relative paths) that git ignores; none when git is unavailable. */
function ignoredByGit(root, relPaths) {
  if (relPaths.length === 0) return new Set();
  try {
    const out = execFileSync("git", ["check-ignore", "--stdin"], {
      cwd: root,
      input: relPaths.join("\n"),
      encoding: "utf8",
      stdio: ["pipe", "pipe", "ignore"],
    });
    return new Set(out.split("\n").filter(Boolean));
  } catch (error) {
    // Exit status 1 means "nothing is ignored"; anything else (no git, not a repository) too.
    return new Set(typeof error?.stdout === "string" ? error.stdout.split("\n").filter(Boolean) : []);
  }
}

/** Every template folder that contains a manifest, as { kind, dir, slug, path, manifest }. */
export function discoverTemplates(root = ROOT) {
  const found = [];
  for (const { kind, dir } of KIND_DIRS) {
    const base = join(root, dir);
    if (!existsSync(base)) continue;
    for (const entry of readdirSync(base, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
      const path = join(base, entry.name);
      const manifestPath = join(path, MANIFEST);
      let manifest = null;
      let parseError = null;
      if (existsSync(manifestPath)) {
        try {
          manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
        } catch (error) {
          parseError = error instanceof Error ? error.message : String(error);
        }
      }
      found.push({ kind, dir, slug: entry.name, path, relPath: relative(root, path), manifestPath, manifest, parseError });
    }
  }
  const ignored = ignoredByGit(root, found.map((t) => t.relPath.split("\\").join("/")));
  const order = { admin: 0, client: 1 };
  return found
    .filter((t) => !ignored.has(t.relPath.split("\\").join("/")))
    .sort((a, b) => order[a.kind] - order[b.kind] || a.slug.localeCompare(b.slug));
}

function pick(manifest, relPath) {
  const entry = {
    kind: manifest.kind,
    slug: manifest.slug,
    name: manifest.name,
    summary: manifest.summary,
    category: manifest.category,
    tags: [...(manifest.tags ?? [])],
    framework: manifest.framework,
    coreVersion: manifest.coreVersion,
    license: manifest.license,
    author: manifest.author,
    ...(manifest.inspiredBy?.length ? { inspiredBy: manifest.inspiredBy.map((c) => ({ name: c.name, url: c.url })) } : {}),
    path: relPath,
    // Optional pictures: the live demo (links.demo) is every template's preview.
    ...(manifest.previewImage ? { previewImage: `${relPath}/${manifest.previewImage}` } : {}),
    ...(manifest.screenshots?.length
      ? { screenshots: manifest.screenshots.map((s) => ({ path: `${relPath}/${s.path}`, caption: s.caption })) }
      : {}),
    planes: [...(manifest.planes ?? [])],
    runtime: manifest.runtime?.type ?? "static",
    links: manifest.links ? { ...manifest.links } : undefined,
  };
  if (manifest.kind === "client") {
    entry.schema = `${relPath}/${manifest.schema}`;
    entry.seed = `${relPath}/${manifest.seed}`;
    entry.compatibleAdmins = [...(manifest.compatibleAdmins ?? ["*"])];
  } else {
    entry.compatibleClients = [...(manifest.compatibleClients ?? [])];
  }
  entry.degit = `npx degit ${REPO}/${relPath} ${manifest.kind === "admin" ? "my-admin" : `my-${manifest.slug}`}`;
  return entry;
}

/** The registry object for all templates with a parseable manifest. */
export function buildRegistry(templates = discoverTemplates()) {
  return {
    specVersion: 1,
    repository: `https://github.com/${REPO}`,
    generatedBy: "scripts/generate-registry.mjs",
    templates: templates.filter((t) => t.manifest).map((t) => pick(t.manifest, t.relPath.split("\\").join("/"))),
  };
}

export function renderRegistry(registry = buildRegistry()) {
  return `${JSON.stringify(registry, null, 2)}\n`;
}

function cell(value) {
  return String(value ?? "").replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

/** Markdown catalog table + preview cards that live between the README markers. */
export function renderCatalog(registry = buildRegistry()) {
  const rows = [
    "| Template | Kind | Category | Framework | Live Demo | Description | Start from it |",
    "| :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
    ...registry.templates.map((t) => {
      const demo = t.links?.demo ? `[Live Demo](${t.links.demo})` : "—";
      const credit = t.inspiredBy?.length
        ? ` Inspired by ${t.inspiredBy.map((c) => `[${cell(c.name)}](${c.url})`).join(" and ")}.`
        : "";
      return `| [${cell(t.name)}](./${t.path}) | ${t.kind} | ${cell(t.category)} | ${cell(t.framework)} | ${demo} | ${cell(t.summary)}${credit} | \`${cell(t.degit)}\` |`;
    }),
  ];
  const previews = [
    "",
    "### Previews",
    "",
    "| " + registry.templates.map((t) => `[${cell(t.name)}](./${t.path}) (${t.kind})`).join(" | ") + " |",
    "| " + registry.templates.map(() => ":---:").join(" | ") + " |",
    "| " +
      registry.templates
        .map((t) => {
          const demo = t.links?.demo ? ` · [Live Demo](${t.links.demo})` : "";
          const picture = t.previewImage ? `[![${cell(t.name)} preview](./${t.previewImage})](./${t.path})<br/>` : "";
          return `${picture}[Template README](./${t.path})${demo}`;
        })
        .join(" | ") +
      " |",
  ];
  return [
    CATALOG_START,
    "<!-- Generated by scripts/generate-registry.mjs. Do not edit by hand. -->",
    "",
    ...rows,
    ...previews,
    "",
    CATALOG_END,
  ].join("\n");
}

/** README.md with the catalog section replaced. Throws when the markers are missing. */
export function renderReadme(current, registry = buildRegistry()) {
  const start = current.indexOf(CATALOG_START);
  const end = current.indexOf(CATALOG_END);
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`README.md must contain ${CATALOG_START} and ${CATALOG_END} markers`);
  }
  return current.slice(0, start) + renderCatalog(registry) + current.slice(end + CATALOG_END.length);
}

function main() {
  const check = process.argv.includes("--check");
  const templates = discoverTemplates();
  const broken = templates.filter((t) => !t.manifest);
  for (const t of broken) {
    console.error(`${t.relPath}: ${t.parseError ? `invalid ${MANIFEST}: ${t.parseError}` : `missing ${MANIFEST}`}`);
  }
  const registry = buildRegistry(templates);
  const registryPath = join(ROOT, "registry.json");
  const readmePath = join(ROOT, "README.md");
  const nextRegistry = renderRegistry(registry);
  const currentReadme = readFileSync(readmePath, "utf8");
  const nextReadme = renderReadme(currentReadme, registry);

  if (check) {
    const drift = [];
    if (!existsSync(registryPath) || readFileSync(registryPath, "utf8") !== nextRegistry) drift.push("registry.json");
    if (currentReadme !== nextReadme) drift.push("README.md catalog");
    if (drift.length || broken.length) {
      if (drift.length) console.error(`Out of date: ${drift.join(", ")}. Run: node scripts/generate-registry.mjs`);
      process.exit(1);
    }
    console.log(`registry.json and README.md catalog are up to date (${registry.templates.length} templates).`);
    return;
  }

  writeFileSync(registryPath, nextRegistry);
  writeFileSync(readmePath, nextReadme);
  console.log(`Wrote registry.json and README.md catalog (${registry.templates.length} templates).`);
  if (broken.length) process.exit(1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
