# OvertCMS Templates — Engineering Instructions (`AGENTS.md`)

`OvertCMS/templates` is the open-source monorepo of admin and client templates for [OvertCMS Core](https://github.com/OvertCMS/overt-cms-core). Every template follows the [OvertCMS Template Standard v1](./TEMPLATE_SPEC.md). Read it before changing or adding a template.

## Layout

```text
admins/<slug>/            Admin templates: Admin plane (/admin-api/v1) UIs, runtime OVERTCMS_API_URL
clients/<slug>/           Client templates: Delivery plane (/delivery/v1) sites, built from content
compose/                  stack.compose.yml (pins the Core release; Core + ADMIN + CLIENT on SQLite) and the bootstrap image
schemas/                  template.manifest.schema.json (JSON Schema Draft 2020-12)
scripts/                  generate-registry.mjs, validate-templates.mjs, build-pages.mjs (gallery + demos), ci-matrix.mjs, stack-env.mjs
registry.json             Generated. Never edit by hand
README.md                 The catalog between TEMPLATE_CATALOG markers is generated. Never edit it by hand
```

## Non-negotiable rules

1. **Templates are independent.** Each template folder builds on its own after `npx degit`. No imports across template folders, no root `package.json` workspaces, no shared code outside the template.
2. **Planes stay separate.** Clients read only `/delivery/v1`. Admins use `/admin-api/v1` with relative URLs and never assume a content model.
3. **Runtime configuration.** Core addresses come from `OVERTCMS_URL` (clients) and `OVERTCMS_API_URL` (admins). Never hard-code a deployment URL. Every variable is listed in the manifest `env` and in `.env.example`.
4. **One brand file.** Client branding lives only in `src/site.config.ts` with neutral defaults ("Acme", `example.com`). Never add OvertCMS branding, the official docs domain, or organisation-specific names to template source.
5. **Generated files.** `src/lib/cms.d.ts` comes from `overtcms codegen`; `registry.json` and the README catalog come from `scripts/generate-registry.mjs`. Regenerate, never hand-edit.
6. **Schema and seed move together.** Changing `schema/schema.json` means updating `schema/seed.ndjson`, regenerating `src/lib/cms.d.ts` and the code that reads the changed fields.
7. **No secrets.** No keys, tokens or real `.env` files. `.env.example` uses empty values or safe local defaults.
8. **Zero-dependency scripts.** Files in `scripts/` use only Node.js built-ins (Node 22+).
9. **Live demos, not screenshots.** Every template builds into `https://overtcms.github.io/templates/demos/` with no workflow edits. Do not commit screenshots or preview images. Browser scripts that build URLs use `import.meta.env.BASE_URL`.

## Verification gate (run before opening or merging a PR)

```bash
# Repository checks (0 errors)
node scripts/generate-registry.mjs --check
node scripts/validate-templates.mjs

# Gallery and every live demo (needs the overtcms CLI on PATH or OVERTCMS_BIN)
node scripts/build-pages.mjs

# Admin templates
(cd admins/<slug> && npm ci && npm test && npm run build)

# Client templates, against a real Core built from OvertCMS/overt-cms-core
DB=/tmp/overtcms-template.db
overtcms schema apply --db-driver=sqlite --db-dsn=$DB --file clients/<slug>/schema/schema.json
overtcms import --db-driver=sqlite --db-dsn=$DB --in clients/<slug>/schema/seed.ndjson
overtcms codegen --lang ts --from-file clients/<slug>/schema/schema.json --out clients/<slug>/src/lib/cms.d.ts --check
OVERTCMS_DB_DRIVER=sqlite OVERTCMS_DB_DSN=$DB OVERTCMS_BIND=127.0.0.1:8080 overtcms serve &
(cd clients/<slug> && npm ci && OVERTCMS_URL=http://127.0.0.1:8080 npm run build)
```

CI (`.github/workflows/ci.yml`) runs the same steps for every template against the Core release pinned in `compose/stack.compose.yml`, then smoke-tests that stack. `.github/workflows/pages.yml` builds the gallery and demos on every pull request and deploys them from `main`. All third-party actions are pinned to full commit SHAs.

## Commits

Sign off every commit for the DCO (`git commit -s`). Keep one template or one concern per pull request.
