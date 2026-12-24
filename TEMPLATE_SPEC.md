# OvertCMS Template Standard v1

What every template in this repository provides, so any admin works with any client and tools can install, build and host templates without template-specific code.

Rules marked **✓** are checked by `node scripts/validate-templates.mjs` or by CI. MUST, SHOULD and MAY follow [RFC 2119](https://www.rfc-editor.org/rfc/rfc2119).

## Files

| File | Admin | Client | Notes |
| :--- | :---: | :---: | :--- |
| `overtcms.template.json` | ✓ | ✓ | [Manifest](#manifest) |
| `README.md` | ✓ | ✓ | One page: what it is, demo link, quickstart, environment, content model, deploy, license |
| `.env.example` | ✓ | ✓ | Every variable, with empty values or safe local defaults |
| `LICENSE`, `NOTICE` | ✓ | ✓ | Apache-2.0 or MIT; third-party assets listed in `NOTICE` |
| `package-lock.json` | ✓ | ✓ | When the template has a `package.json` |
| `schema/schema.json` | | ✓ | [Content model](#schema-and-seed) |
| `schema/seed.ndjson` | | ✓ | [Sample content](#schema-and-seed) |
| `src/lib/cms.d.ts` | | optional | Types from `overtcms codegen`; MUST be current when present ✓ |
| `src/site.config.ts` | | optional | The one place for brand, theme and navigation |
| `Dockerfile` | optional | optional | A client's needs a `live` stage ✓ |

Admins live in `admins/<slug>/`, clients in `clients/<slug>/`. Each folder MUST build on its own after `npx degit`: no imports from other folders. Do not commit build output or screenshots; the live demo is the preview.

## Manifest

`overtcms.template.json` validates against [`schemas/template.manifest.schema.json`](./schemas/template.manifest.schema.json), which describes every field ✓. A complete client manifest can be this small:

```json
{
  "$schema": "../../schemas/template.manifest.schema.json",
  "specVersion": 1,
  "kind": "client",
  "slug": "my-blog",
  "name": "My Blog",
  "summary": "A one-column blog with tags and RSS, built as static Astro.",
  "category": "blog",
  "tags": ["astro", "blog"],
  "framework": "astro",
  "coreVersion": ">=0.1.0",
  "license": "MIT",
  "author": { "name": "Your Name", "github": "your-handle" },
  "planes": ["delivery"],
  "schema": "schema/schema.json",
  "seed": "schema/seed.ndjson",
  "compatibleAdmins": ["*"]
}
```

- `slug` equals the folder name: lowercase letters, digits and hyphens, up to 40 characters. Client slugs do not start with `admin-` ✓.
- `category` for clients: `documentation`, `blog`, `personal`, `marketing`, `changelog`, `directory`, `ecommerce`, `other`. For admins: `general`, `editorial`, `minimal`, `specialized` ✓.
- Admins use `"planes": ["admin"]` and `"compatibleClients": ["*"]`, without `schema`, `seed` and `compatibleAdmins` ✓.
- `runtime` overrides the defaults: install `npm ci`, build `npm run build`, output `dist`, no test command. CI runs these commands as written ✓.
- `env` documents variables; each one MUST appear in `.env.example` ✓.
- `links.demo` defaults to the demo hosted here. Set it only to link another site.
- `inspiredBy` credits the design's source; repeat the credit in the README and site footer.

`registry.json` and the README catalog are generated from the manifests: run `node scripts/generate-registry.mjs` and commit the result ✓.

## Every template

- **No secrets or private infrastructure:** no keys, tokens, real `.env` files, private addresses or internal hostnames ✓.
- **Neutral branding:** placeholders such as "Acme" and `example.com`. The OvertCMS name and logo are reserved for official templates ([TRADEMARK.md](./TRADEMARK.md)).
- **Runtime configuration:** anything that differs between deployments comes from an environment variable.
- **Privacy and accessibility:** no analytics or tracking. The only third-party requests are public web fonts, named in the README and `NOTICE`, and services the user configures. Aim for WCAG 2.2 AA.
- **Node.js 22 or newer.**

## Clients

- Read published content from the Delivery plane (`<OVERTCMS_URL>/delivery/v1`) only. SHOULD accept `OVERTCMS_DELIVERY_URL` (separate Delivery host) and `OVERTCMS_DELIVERY_API_KEY` (optional read-only key).
- The build MUST succeed against a Core holding only the seed ✓, and SHOULD cope with empty collections.
- Static clients SHOULD support `OVERTCMS_SEED_PREVIEW=1`, which reads `schema/seed.ndjson` without Core, and SHOULD document rebuilding on publish with a webhook.
- Static Astro clients SHOULD keep dependencies few and avoid Node.js built-in modules under `src/`, so they also build in sandboxed builders.
- The Dockerfile's `live` stage waits for `<OVERTCMS_URL>/readyz`, builds or starts the site and listens on `$PORT`. `compose/stack.compose.yml` uses it.

### Schema and seed

- `schema.json` (`overtcms-schema` v1, from `overtcms schema pull`) defines every post type and component the client reads, and has no `site` block ✓. It applies to a fresh database, and applying it again changes nothing ✓. Give each post type and field an `instruction` for AI agents.
- `seed.ndjson` (`overtcms-ndjson` v1) starts with the `header` record, uses only post types from the schema, and references only entries in the seed ✓. No `post_type`, `component` or `media` records ✓.
- Sample content is fictional, shows every feature and is `published`. Put sample images in `public/`.
- Change the schema, seed, generated types and the code that reads them together.

## Admins

- Call `/admin-api/v1` with relative URLs and build every screen from the schema Core returns; never assume a content model.
- Read the Core origin from `OVERTCMS_API_URL` at runtime. The dev server and the production image proxy `/admin-api/` (with WebSocket upgrade for live collaboration), `/agent/`, `/delivery/`, `/mcp` and `/.well-known/` to it, keeping the browser's `Host` and `Origin` headers for Core's CSRF check.
- Support the first-run owner setup with `OVERTCMS_SETUP_TOKEN`.
- SHOULD set `runtime.test`; CI runs it ✓.

## Live demos

`.github/workflows/pages.yml` runs `scripts/build-pages.mjs`, which finds every template and publishes its demo ✓:

| Kind | Address | Built with |
| :--- | :--- | :--- |
| Client | `/templates/demos/<slug>/` | A temporary Core holding the template's schema and seed |
| Admin | `/templates/demos/admin-<slug>/` | `VITE_DEMO_MODE=true`: in-memory sample data, no sign-in |

The build sets `SITE_BASE` (admins also get `VITE_BASE_PATH`) to the demo's path. Pass it to your framework, for example `base: process.env.SITE_BASE || "/"` in `astro.config.mjs`. Links and assets in the built HTML and CSS may stay root-relative (`/about`): the build moves them under the demo's path. Browser scripts that build URLs MUST add the base themselves (`import.meta.env.BASE_URL`).

The output MUST be static files with an `index.html`. A broken local link or missing asset fails the build ✓.

## Versions

`coreVersion` states the Core versions a template supports; CI tests against the release pinned in `compose/stack.compose.yml`. Breaking changes to this standard raise `specVersion`.
