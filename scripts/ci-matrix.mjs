#!/usr/bin/env node
/**
 * Prints the CI job matrices as GitHub Actions step outputs:
 *
 *   admins=[{"slug":"default","path":"admins/default",...}]
 *   clients=[{"slug":"docs","path":"clients/docs",...}]
 *
 * Usage in a workflow step: node scripts/ci-matrix.mjs >> "$GITHUB_OUTPUT"
 * Commands come from each manifest's optional `runtime` block, with the defaults of the Template
 * Standard (`npm ci`, `npm run build`, output in dist). Generated types are checked when the
 * manifest names them or src/lib/cms.d.ts exists. The workflow passes these values to the shell
 * through environment variables, never through ${{ }} expressions.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { discoverTemplates } from "./generate-registry.mjs";

const rows = { admin: [], client: [] };
for (const t of discoverTemplates()) {
  if (!t.manifest) continue;
  const m = t.manifest;
  const path = t.relPath.split("\\").join("/");
  const npm = existsSync(join(t.path, "package-lock.json"));
  rows[t.kind].push({
    slug: m.slug,
    path,
    npm,
    install: m.runtime?.install ?? (npm ? "npm ci" : "npm install"),
    build: m.runtime?.build ?? "npm run build",
    test: m.runtime?.test ?? "",
    outputDir: m.runtime?.outputDir ?? "dist",
    types: m.types ?? (t.kind === "client" && existsSync(join(t.path, "src/lib/cms.d.ts")) ? "src/lib/cms.d.ts" : ""),
  });
}

console.log(`admins=${JSON.stringify(rows.admin)}`);
console.log(`clients=${JSON.stringify(rows.client)}`);
