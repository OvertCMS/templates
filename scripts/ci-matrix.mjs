#!/usr/bin/env node
/**
 * Prints the CI job matrices as GitHub Actions step outputs:
 *
 *   admins=[{"slug":"default","path":"admins/default",...}]
 *   clients=[{"slug":"docs","path":"clients/docs",...}]
 *
 * Usage in a workflow step: node scripts/ci-matrix.mjs >> "$GITHUB_OUTPUT"
 * Commands come from each manifest's `runtime` block. The workflow passes them to the shell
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
  rows[t.kind].push({
    slug: m.slug,
    path,
    npm: existsSync(join(t.path, "package-lock.json")),
    install: m.runtime?.install ?? "",
    build: m.runtime?.build ?? "",
    test: m.runtime?.test ?? "",
    outputDir: m.runtime?.outputDir ?? "",
    types: m.types ?? "",
  });
}

console.log(`admins=${JSON.stringify(rows.admin)}`);
console.log(`clients=${JSON.stringify(rows.client)}`);
