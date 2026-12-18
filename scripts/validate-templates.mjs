#!/usr/bin/env node
/**
 * Validates every template against OvertCMS Template Standard v1 (TEMPLATE_SPEC.md).
 * Zero dependencies; needs Node 22+.
 *
 *   node scripts/validate-templates.mjs
 *
 * Checks:
 *   1. overtcms.template.json validates against schemas/template.manifest.schema.json
 *      (built-in JSON Schema Draft 2020-12 validator for the keywords that schema uses).
 *   2. Folder, slug and kind agree; required files exist; licenses match; optional files the
 *      manifest names (preview image, screenshots, types, site config, Dockerfile) exist.
 *   3. Client templates: schema/schema.json and schema/seed.ndjson are well-formed and
 *      consistent with each other; .env.example documents every manifest env var.
 *   4. registry.json and the README.md catalog are in sync with the manifests.
 *   5. No secrets, private keys, internal hostnames or stale brand lock-in anywhere.
 */
import { execFileSync } from "node:child_process";
import { closeSync, existsSync, fstatSync, openSync, readdirSync, readFileSync, readSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { buildRegistry, discoverTemplates, renderReadme, renderRegistry, ROOT } from "./generate-registry.mjs";

const errors = [];
const warnings = [];
const fail = (where, message) => errors.push(`${where}: ${message}`);
const warn = (where, message) => warnings.push(`${where}: ${message}`);

// ---------------------------------------------------------------------------
// 1. Minimal JSON Schema Draft 2020-12 validator
// ---------------------------------------------------------------------------

const SUPPORTED = new Set([
  "$schema", "$id", "$defs", "$ref", "title", "description", "default", "examples",
  "type", "enum", "const", "required", "properties", "additionalProperties",
  "items", "minItems", "maxItems", "uniqueItems", "contains",
  "minLength", "maxLength", "pattern", "minimum", "maximum",
  "allOf", "anyOf", "oneOf", "not", "if", "then", "else",
]);

/** Fails loudly if the schema uses a keyword this validator would silently ignore. */
function assertSupported(schema, path = "#") {
  if (typeof schema === "boolean" || schema === null || typeof schema !== "object") return;
  for (const [key, value] of Object.entries(schema)) {
    if (!SUPPORTED.has(key)) fail("schemas/template.manifest.schema.json", `unsupported keyword "${key}" at ${path}`);
    if (key === "properties" || key === "$defs") {
      for (const [name, sub] of Object.entries(value)) assertSupported(sub, `${path}/${key}/${name}`);
    } else if (["allOf", "anyOf", "oneOf"].includes(key)) {
      value.forEach((sub, i) => assertSupported(sub, `${path}/${key}/${i}`));
    } else if (["items", "contains", "not", "if", "then", "else", "additionalProperties"].includes(key)) {
      assertSupported(value, `${path}/${key}`);
    }
  }
}

function typeOf(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "number";
  return typeof value;
}

function typeMatches(value, type) {
  const actual = typeOf(value);
  return type === actual || (type === "number" && actual === "integer");
}

function deepEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function resolveRef(root, ref) {
  if (!ref.startsWith("#/")) throw new Error(`only local $ref is supported: ${ref}`);
  return ref
    .slice(2)
    .split("/")
    .reduce((node, part) => node?.[part.replace(/~1/g, "/").replace(/~0/g, "~")], root);
}

/** Returns a list of "path: message" strings; empty means valid. */
function validate(schema, value, root = schema, path = "$") {
  if (schema === true) return [];
  if (schema === false) return [`${path}: is not allowed`];
  const out = [];
  if (schema.$ref) out.push(...validate(resolveRef(root, schema.$ref), value, root, path));
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => typeMatches(value, t))) {
      out.push(`${path}: expected ${types.join(" or ")}, got ${typeOf(value)}`);
      return out;
    }
  }
  if (schema.enum && !schema.enum.some((v) => deepEqual(v, value))) {
    out.push(`${path}: must be one of ${schema.enum.map((v) => JSON.stringify(v)).join(", ")}`);
  }
  if ("const" in schema && !deepEqual(schema.const, value)) out.push(`${path}: must be ${JSON.stringify(schema.const)}`);

  if (typeof value === "string") {
    if (schema.minLength !== undefined && [...value].length < schema.minLength) out.push(`${path}: shorter than ${schema.minLength}`);
    if (schema.maxLength !== undefined && [...value].length > schema.maxLength) out.push(`${path}: longer than ${schema.maxLength}`);
    if (schema.pattern !== undefined && !new RegExp(schema.pattern, "u").test(value)) out.push(`${path}: does not match ${schema.pattern}`);
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) out.push(`${path}: below minimum ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) out.push(`${path}: above maximum ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) out.push(`${path}: needs at least ${schema.minItems} item(s)`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) out.push(`${path}: allows at most ${schema.maxItems} item(s)`);
    if (schema.uniqueItems && new Set(value.map((v) => JSON.stringify(v))).size !== value.length) out.push(`${path}: items must be unique`);
    if (schema.items !== undefined) value.forEach((item, i) => out.push(...validate(schema.items, item, root, `${path}[${i}]`)));
    if (schema.contains !== undefined && !value.some((item) => validate(schema.contains, item, root).length === 0)) {
      out.push(`${path}: must contain an item matching ${JSON.stringify(schema.contains)}`);
    }
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const key of schema.required ?? []) if (!(key in value)) out.push(`${path}: missing required property "${key}"`);
    const props = schema.properties ?? {};
    for (const [key, sub] of Object.entries(props)) if (key in value) out.push(...validate(sub, value[key], root, `${path}.${key}`));
    if (schema.additionalProperties !== undefined) {
      for (const key of Object.keys(value)) {
        if (!(key in props)) out.push(...validate(schema.additionalProperties, value[key], root, `${path}.${key}`).map((m) => m.replace(/is not allowed$/, "unknown property")));
      }
    }
  }
  for (const sub of schema.allOf ?? []) out.push(...validate(sub, value, root, path));
  if (schema.anyOf && !schema.anyOf.some((sub) => validate(sub, value, root, path).length === 0)) out.push(`${path}: matches none of anyOf`);
  if (schema.oneOf && schema.oneOf.filter((sub) => validate(sub, value, root, path).length === 0).length !== 1) out.push(`${path}: must match exactly one of oneOf`);
  if (schema.not !== undefined && validate(schema.not, value, root, path).length === 0) out.push(`${path}: must not match "not" schema`);
  if (schema.if !== undefined) {
    const branch = validate(schema.if, value, root, path).length === 0 ? schema.then : schema.else;
    if (branch !== undefined) out.push(...validate(branch, value, root, path));
  }
  return out;
}

// ---------------------------------------------------------------------------
// 2-3. Per-template checks
// ---------------------------------------------------------------------------

const schemaPath = join(ROOT, "schemas", "template.manifest.schema.json");
const manifestSchema = JSON.parse(readFileSync(schemaPath, "utf8"));
if (manifestSchema.$schema !== "https://json-schema.org/draft/2020-12/schema") {
  fail("schemas/template.manifest.schema.json", "must declare JSON Schema Draft 2020-12");
}
assertSupported(manifestSchema);

const COMMON_FILES = ["overtcms.template.json", "README.md", ".env.example", "LICENSE", "NOTICE"];
const CLIENT_FILES = ["schema/schema.json", "schema/seed.ndjson"];
const LICENSE_MARKERS = { "Apache-2.0": /Apache License\s+Version 2\.0/, MIT: /Permission is hereby granted, free of charge/ };

function readJson(file, where) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    fail(where, `invalid JSON: ${error instanceof Error ? error.message : error}`);
    return null;
  }
}

function checkSchemaAndSeed(template) {
  const where = template.relPath;
  const schemaFile = join(template.path, "schema", "schema.json");
  const seedFile = join(template.path, "schema", "seed.ndjson");
  if (!existsSync(schemaFile) || !existsSync(seedFile)) return;

  const schema = readJson(schemaFile, `${where}/schema/schema.json`);
  if (!schema) return;
  if (schema.format !== "overtcms-schema" || schema.formatVersion !== 1) {
    fail(`${where}/schema/schema.json`, 'must have "format": "overtcms-schema" and "formatVersion": 1');
  }
  if (!Array.isArray(schema.postTypes) || schema.postTypes.length === 0) fail(`${where}/schema/schema.json`, "must define at least one post type");
  if (!Array.isArray(schema.components)) fail(`${where}/schema/schema.json`, '"components" must be an array (use [] when empty)');
  if ("site" in schema) fail(`${where}/schema/schema.json`, 'must not contain a "site" block: applying a template must not rename or reconfigure the site');
  const postTypes = new Map((schema.postTypes ?? []).map((pt) => [pt.slug, pt]));
  for (const pt of schema.postTypes ?? []) {
    if (!/^[a-z][a-z0-9_]*$/.test(pt.slug ?? "")) fail(`${where}/schema/schema.json`, `post type slug "${pt.slug}" must be lowercase snake_case`);
    for (const field of pt.fields ?? []) {
      if (field.type === "reference") {
        for (const target of field.constraints?.targets ?? []) {
          if (!postTypes.has(target)) fail(`${where}/schema/schema.json`, `${pt.slug}.${field.key} references unknown post type "${target}"`);
        }
      }
    }
  }

  const lines = readFileSync(seedFile, "utf8").split("\n").filter((line) => line.trim() !== "");
  const ids = new Set();
  let entries = 0;
  lines.forEach((line, i) => {
    let rec;
    try {
      rec = JSON.parse(line);
    } catch {
      fail(`${where}/schema/seed.ndjson`, `line ${i + 1} is not valid JSON`);
      return;
    }
    if (i === 0 && (rec.type !== "header" || rec.data?.format !== "overtcms-ndjson" || rec.data?.formatVersion !== 1)) {
      fail(`${where}/schema/seed.ndjson`, 'first record must be a header with "format": "overtcms-ndjson" and "formatVersion": 1');
    }
    if (["post_type", "component", "media"].includes(rec.type)) {
      fail(`${where}/schema/seed.ndjson`, `line ${i + 1}: ${rec.type} records belong in schema/schema.json, not the seed`);
    }
    if (rec.type === "entry") {
      entries++;
      const slug = rec.data?.postTypeSlug;
      if (!postTypes.has(slug)) fail(`${where}/schema/seed.ndjson`, `line ${i + 1}: entry uses post type "${slug}" that schema/schema.json does not define`);
      if (rec.data?.id) ids.add(rec.data.id);
    }
  });
  if (entries === 0) fail(`${where}/schema/seed.ndjson`, "must contain at least one entry");
  // References inside the seed must point at entries in the seed.
  for (const line of lines) {
    const rec = JSON.parse(line);
    if (rec.type !== "entry") continue;
    const pt = postTypes.get(rec.data?.postTypeSlug);
    for (const field of pt?.fields ?? []) {
      if (field.type !== "reference") continue;
      const value = rec.data?.draftData?.[field.key];
      for (const ref of Array.isArray(value) ? value : value ? [value] : []) {
        if (typeof ref === "string" && !ids.has(ref)) fail(`${where}/schema/seed.ndjson`, `entry ${rec.data.id} ${field.key} -> ${ref} is not in the seed`);
      }
    }
  }
}

function checkRasterImage(templatePath, relFile, where, label) {
  const full = join(templatePath, relFile);
  let fd;
  try {
    fd = openSync(full, "r");
  } catch {
    fail(where, `${label} ${relFile} does not exist`);
    return;
  }
  try {
    const { size } = fstatSync(fd);
    if (size === 0) {
      fail(where, `${label} ${relFile} is empty`);
      return;
    }
    if (size > 2_000_000) {
      fail(where, `${label} ${relFile} exceeds 2 MiB (${size} bytes)`);
      return;
    }
    const header = Buffer.alloc(12);
    const bytesRead = readSync(fd, header, 0, 12, 0);
    const isPng =
      bytesRead >= 8 &&
      header[0] === 0x89 &&
      header[1] === 0x50 &&
      header[2] === 0x4e &&
      header[3] === 0x47 &&
      header[4] === 0x0d &&
      header[5] === 0x0a &&
      header[6] === 0x1a &&
      header[7] === 0x0a;
    const isWebp =
      bytesRead >= 12 &&
      header.subarray(0, 4).toString("ascii") === "RIFF" &&
      header.subarray(8, 12).toString("ascii") === "WEBP";
    if (!isPng && !isWebp) {
      fail(where, `${label} ${relFile} must be a valid PNG or WebP screenshot`);
    }
  } finally {
    closeSync(fd);
  }
}

function checkTemplate(template) {
  const where = template.relPath;
  if (!template.manifest) {
    fail(where, template.parseError ? `invalid overtcms.template.json: ${template.parseError}` : "missing overtcms.template.json");
    return;
  }
  const m = template.manifest;
  for (const issue of validate(manifestSchema, m)) fail(`${where}/overtcms.template.json`, issue);
  if (m.slug !== template.slug) fail(where, `manifest slug "${m.slug}" must equal the folder name "${template.slug}"`);
  if (m.kind !== template.kind) fail(where, `manifest kind "${m.kind}" must be "${template.kind}" for templates under ${template.dir}/`);

  const required = [...COMMON_FILES, ...(template.kind === "client" ? CLIENT_FILES : [])];
  for (const file of required) if (!existsSync(join(template.path, file))) fail(where, `missing required file ${file}`);
  // Optional files: only checked when the manifest names them.
  for (const key of ["types", "siteConfig"]) {
    if (typeof m[key] === "string" && !existsSync(join(template.path, m[key]))) fail(where, `${key} ${m[key]} does not exist`);
  }
  if (m.previewImage) checkRasterImage(template.path, m.previewImage, where, "previewImage");
  for (const shot of m.screenshots ?? []) {
    if (shot && typeof shot.path === "string") {
      checkRasterImage(template.path, shot.path, where, "screenshot");
    }
  }

  const licensePath = join(template.path, "LICENSE");
  if (existsSync(licensePath) && LICENSE_MARKERS[m.license] && !LICENSE_MARKERS[m.license].test(readFileSync(licensePath, "utf8"))) {
    fail(where, `LICENSE text does not match manifest license ${m.license}`);
  }
  const pkgPath = join(template.path, "package.json");
  if (existsSync(pkgPath)) {
    const pkg = readJson(pkgPath, `${where}/package.json`);
    if (pkg && pkg.license !== m.license) fail(`${where}/package.json`, `license "${pkg.license}" must equal manifest license "${m.license}"`);
    if (pkg && !existsSync(join(template.path, "package-lock.json"))) fail(where, "package-lock.json is required so `npm ci` is reproducible");
  }

  const envExample = existsSync(join(template.path, ".env.example")) ? readFileSync(join(template.path, ".env.example"), "utf8") : "";
  for (const v of m.env ?? []) {
    if (!new RegExp(`^#?\\s*${v.name}=`, "m").test(envExample)) fail(`${where}/.env.example`, `does not document ${v.name}`);
  }

  // Docker is optional. A template that ships a Dockerfile keeps it usable by compose/stack.compose.yml.
  const dockerfilePath = join(template.path, "Dockerfile");
  if (existsSync(dockerfilePath)) {
    const stages = [...readFileSync(dockerfilePath, "utf8").matchAll(/^FROM\s+\S+\s+AS\s+([A-Za-z0-9_.-]+)\s*$/gim)].map((x) => x[1].toLowerCase());
    // compose/stack.compose.yml builds clients with `target: live` (Core is not reachable at image build time).
    if (template.kind === "client" && !stages.includes("live")) fail(`${where}/Dockerfile`, 'a client Dockerfile needs a "live" stage that builds against OVERTCMS_URL at container start and serves on $PORT');
    const target = m.runtime?.composeTarget;
    if (target && !stages.includes(target.toLowerCase())) fail(`${where}/Dockerfile`, `runtime.composeTarget "${target}" is not a stage in the Dockerfile`);
  } else if (m.runtime?.dockerfile || m.runtime?.composeTarget) {
    fail(where, "runtime.dockerfile or runtime.composeTarget is set but the template has no Dockerfile");
  }

  if (template.kind === "client") checkSchemaAndSeed(template);
}

// ---------------------------------------------------------------------------
// 5. Secret, private URL and brand lock-in scan
// ---------------------------------------------------------------------------

const SKIP_DIRS = new Set([".git", "node_modules", "dist", ".astro", ".wrangler", "coverage", ".turbo", ".next", ".svelte-kit"]);
const SKIP_FILES = new Set(["package-lock.json", "pnpm-lock.yaml", "yarn.lock"]);
const TEXT_EXT = new Set([".ts", ".tsx", ".js", ".mjs", ".cjs", ".astro", ".json", ".ndjson", ".md", ".mdx", ".yml", ".yaml", ".css", ".html", ".svg", ".conf", ".sh", ".txt", ".example", ".toml", ""]);

const SECRET_PATTERNS = [
  { name: "private key", re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/ },
  { name: "GitHub token", re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{60,}\b/ },
  { name: "AWS access key", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { name: "Slack token", re: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/ },
  { name: "OpenAI/Anthropic key", re: /\bsk-(?:ant-)?[A-Za-z0-9_-]{24,}\b/ },
  { name: "OvertCMS API key", re: /\bocms_[a-z]+_[A-Za-z0-9_-]{16,}\b/ },
  { name: "JWT", re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  { name: "hard-coded secret value", re: /\b(?:OVERTCMS_SECRET_KEY|OVERTCMS_SETUP_TOKEN|POSTGRES_PASSWORD)\s*[=:]\s*["']?(?![$<{]|change-me|replace-with)[A-Za-z0-9+/_-]{24,}/ },
];
const PRIVATE_PATTERNS = [
  { name: "internal hostname", re: /\bhttps?:\/\/(?!host\.docker\.internal\b)[a-z0-9.-]+\.(?:internal|corp|lan|intranet)\b/i },
  { name: "legacy organisation name", re: /we{2}lkit/i },
  { name: "private network URL", re: /https?:\/\/(?:10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)\b/ },
];
// The official OvertCMS docs domain must not be baked into client template source.
const CLIENT_SRC_FORBIDDEN_HOSTS = new Set(["docs.overtcms.com"]);

function hasForbiddenHost(text) {
  for (const token of text.toLowerCase().split(/[^a-z0-9.-]+/)) {
    if (CLIENT_SRC_FORBIDDEN_HOSTS.has(token)) return true;
  }
  return false;
}

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) yield* walk(join(dir, entry.name));
    } else if (entry.isFile()) {
      yield join(dir, entry.name);
    }
  }
}

/** Files git would commit (tracked plus untracked, minus .gitignore); falls back to a directory walk. */
let inGit = false;
function repositoryFiles() {
  try {
    const out = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 64 * 1024 * 1024,
    });
    inGit = true;
    return out
      .split("\0")
      .filter(Boolean)
      .map((rel) => join(ROOT, rel))
      .filter((file) => existsSync(file));
  } catch {
    return [...walk(ROOT)];
  }
}

function scanRepository() {
  for (const file of repositoryFiles()) {
    const rel = relative(ROOT, file).split("\\").join("/");
    if (rel.split("/").some((part) => SKIP_DIRS.has(part))) continue;
    const base = rel.split("/").pop();
    if (SKIP_FILES.has(base)) continue;
    if (/^\.env(?:\..+)?$/.test(base) && base !== ".env.example") {
      // Inside git, repositoryFiles() already dropped gitignored files, so this one would be committed.
      if (inGit) fail(rel, "environment files must not be committed (only .env.example)");
      continue;
    }
    if (rel === "scripts/validate-templates.mjs") continue;
    const ext = extname(base) || (base.startsWith(".") ? "" : extname(base));
    if (!TEXT_EXT.has(ext)) continue;
    let text;
    const fd = openSync(file, "r");
    try {
      if (fstatSync(fd).size > 2_000_000) continue;
      text = readFileSync(fd, "utf8");
    } finally {
      closeSync(fd);
    }
    for (const { name, re } of SECRET_PATTERNS) if (re.test(text)) fail(rel, `possible ${name}`);
    for (const { name, re } of PRIVATE_PATTERNS) if (re.test(text)) fail(rel, `contains ${name}`);
    if (/^clients\/[^/]+\/src\//.test(rel) && hasForbiddenHost(text)) {
      fail(rel, "client template source must not hard-code docs.overtcms.com");
    }
  }
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

const templates = discoverTemplates();
if (templates.length === 0) fail("repository", "no templates found under admins/ or clients/");
for (const template of templates) checkTemplate(template);

const slugs = new Map();
for (const t of templates) {
  const key = `${t.kind}:${t.slug}`;
  if (slugs.has(key)) fail(t.relPath, `duplicate ${t.kind} slug "${t.slug}"`);
  slugs.set(key, t);
}
for (const t of templates.filter((x) => x.manifest)) {
  const compat = t.kind === "client" ? t.manifest.compatibleAdmins : t.manifest.compatibleClients;
  const otherKind = t.kind === "client" ? "admin" : "client";
  for (const slug of compat ?? []) {
    if (slug !== "*" && !slugs.has(`${otherKind}:${slug}`)) warn(t.relPath, `compatible ${otherKind} "${slug}" does not exist in this repository`);
  }
}

const registry = buildRegistry(templates);
const registryPath = join(ROOT, "registry.json");
if (!existsSync(registryPath) || readFileSync(registryPath, "utf8") !== renderRegistry(registry)) {
  fail("registry.json", "out of date. Run: node scripts/generate-registry.mjs");
}
try {
  const readme = readFileSync(join(ROOT, "README.md"), "utf8");
  if (renderReadme(readme, registry) !== readme) fail("README.md", "template catalog is out of date. Run: node scripts/generate-registry.mjs");
} catch (error) {
  fail("README.md", error instanceof Error ? error.message : String(error));
}

scanRepository();

for (const w of warnings) console.warn(`warning  ${w}`);
for (const e of errors) console.error(`error    ${e}`);
const summary = `${templates.length} template(s) checked: ${errors.length} error(s), ${warnings.length} warning(s).`;
if (errors.length) {
  console.error(summary);
  process.exit(1);
}
console.log(summary);
