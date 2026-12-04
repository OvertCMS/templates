# Docs

A documentation site for [OvertCMS Core](https://github.com/OvertCMS/overt-cms-core), built with Astro as 100% static HTML from the Delivery API (`/delivery/v1`). Host it anywhere and rebuild it when content is published.

**[View Live Demo →](https://docs.overtcms.com)**

**Features:** tabbed sidebar with sections, client-side search (`/search.json`), Shiki code highlighting, Mermaid diagrams, callouts, an OpenAPI 3 reference with one page per operation, a raw Markdown twin of every page (`/<path>.md`), `llms.txt` and `llms-full.txt`, `robots.txt`, `sitemap.xml`, `rss.xml`, CMS-managed redirects, JSON-LD, light and dark themes.

## Screenshots

![Docs home page](./preview.png)

| Quickstart guide | OpenAPI reference |
| :---: | :---: |
| ![Quickstart guide](./screenshots/quickstart.png) | ![OpenAPI reference](./screenshots/api-reference.png) |

| Dark mode & components |
| :---: |
| ![Dark mode](./screenshots/dark-mode.png) |

## Start from this template

```bash
npx degit OvertCMS/templates/clients/docs my-docs
cd my-docs
cp .env.example .env
npm ci
```

You need a running OvertCMS Core with this template's content model. With the `overtcms` binary on your `PATH` and Core's database on the same machine:

```bash
overtcms schema apply --file schema/schema.json
overtcms import --in schema/seed.ndjson
overtcms serve
```

Then, in another terminal:

```bash
npm run dev        # http://localhost:4321
```

`schema apply` and `import` use the database configured for Core (`OVERTCMS_DB_DRIVER`, `OVERTCMS_DB_DSN`, or `--db-driver` and `--db-dsn`). To try everything at once (Core, an admin and this site), run the stack from the repository root:

```bash
node scripts/stack-env.mjs
ADMIN=default CLIENT=docs docker compose -f compose/stack.compose.yml up --build
```

## Rebrand it

Everything brand-specific lives in [`src/site.config.ts`](./src/site.config.ts): name, label, description, canonical URL, logos, favicon, social image, accent and link colours, home page copy, header and footer links, social profiles and the organization used in JSON-LD. The defaults are a neutral "Acme Docs" placeholder.

Every value can also be set with an environment variable at build time, so one codebase can build several sites:

```bash
SITE_NAME="Nimbus Docs" SITE_URL=https://docs.nimbus.dev SITE_ACCENT="#0f766e" npm run build
```

The full list is in [`.env.example`](./.env.example). Replace `public/logo-light.svg`, `public/logo-dark.svg` and `public/favicon.svg` with your own files.

Content-level settings come from OvertCMS, not from code: the site's locale, SEO title template, default description and social image, indexing, sitemap, RSS and llms.txt switches, AEO text and redirects are all edited in the admin (Visibility and Webhooks & Logs pages).

## Content model

| Post type | What it holds | Key fields |
| :--- | :--- | :--- |
| `doc_sections` | Sidebar groups and top-level tabs | `title`, `order`, `tab`, `tab_label`, `tab_order` |
| `doc_pages` | Pages written in Markdown | `title`, `path` (the URL), `section`, `order`, `badge`, `featured`, `body_markdown` |
| `api_specs` | OpenAPI 3 documents rendered as a reference | `title`, `path`, `tab`, `order`, `spec_json` |

- A page's URL is its `path` field, for example `guides/configuration` becomes `/guides/configuration`. When the slug differs, the build adds a 301 from `/<slug>` to the path.
- `body_markdown` supports GitHub-flavoured Markdown, fenced code with titles (`` ```ts title="app.ts" ``), ` ```mermaid ` diagrams, and components such as `<Note>`, `<Tip>`, `<Info>`, `<Warning>`, `<Check>`, `<Danger>`, `<Steps>`, `<CardGroup>`, `<Card>`, `<Tabs>`, `<Accordion>`, `<CodeGroup>` and `<Frame>`. The seeded "Components" page shows the common ones.
- Every field carries an `instruction`, so AI agents connected through the Agent plane or MCP know how to write content that fits.

### Change the model

1. Edit [`schema/schema.json`](./schema/schema.json).
2. Apply it: `overtcms schema apply --file schema/schema.json` (preview first with `overtcms schema diff --file schema/schema.json`).
3. Regenerate the types: `npm run codegen`. This rewrites [`src/lib/cms.d.ts`](./src/lib/cms.d.ts), which `src/lib/delivery.ts` uses to type every Delivery response. Never edit that file by hand. `npm run codegen:check` fails when it is stale (CI runs it).
4. Update the code that reads the changed fields (`src/lib/docs.ts`), then `npm run build`.

### Refresh the sample content

After editing content in the admin, export it and keep the entries and redirects you want as the new seed:

```bash
overtcms export --out export.ndjson
```

The seed must start with the `overtcms-ndjson` header record, and may only contain `entry` and `redirect` records whose post types exist in `schema/schema.json`. Run `node scripts/validate-templates.mjs` from the repository root to check it.

## Configuration

| Variable | Default | Description |
| :--- | :--- | :--- |
| `OVERTCMS_URL` | `http://127.0.0.1:8080` | Origin of OvertCMS Core. The Delivery API is read from `<OVERTCMS_URL>/delivery/v1`. |
| `OVERTCMS_DELIVERY_URL` | | Full Delivery base URL, when Delivery runs on its own host. Overrides `OVERTCMS_URL`. |
| `OVERTCMS_DELIVERY_API_KEY` | | Only when Core sets `OVERTCMS_DELIVERY_REQUIRE_API_KEY=true`. Use a read-only key and keep it out of git. |
| `SITE_*` | see `src/site.config.ts` | Brand overrides, listed in `.env.example`. |

All of them are read at build time. Nothing is sent to the browser except what ends up in the HTML.

## Scripts

| Command | What it does |
| :--- | :--- |
| `npm run dev` | Dev server. Content is fetched from Core and cached for 60 seconds. |
| `npm run check` | `astro check` (TypeScript and Astro diagnostics) |
| `npm run build` | `astro check`, then `astro build`, then redirect files in `dist/` |
| `npm run build:static` | The build without `astro check` |
| `npm run preview` | Serve `dist/` locally |
| `npm run codegen` / `codegen:check` | Regenerate or verify `src/lib/cms.d.ts` (needs `overtcms` on `PATH`) |

## Deploy

The build output in `dist/` is plain static files. Core only needs to be reachable from the machine that runs the build, never from your readers' browsers.

Redirects from the CMS are written to `dist/_redirects` (Cloudflare Pages and Netlify format) and `dist/_overtcms-redirects.conf` (nginx). Security headers for Cloudflare Pages and Netlify are in `public/_headers`.

### Cloudflare Pages

Build command `npm run build`, output directory `dist`, Node 22 or newer. Set `OVERTCMS_URL` (and `SITE_URL`) as environment variables. `_redirects` and `_headers` work as is.

### Netlify

Build command `npm run build`, publish directory `dist`. Same environment variables. `_redirects` and `_headers` work as is.

### Vercel

Framework preset Astro, build command `npm run build`, output directory `dist`. Vercel ignores `_redirects`, so copy the rules you need into `vercel.json` `redirects`, or manage redirects at your CDN.

### Any static host (S3, GitHub Pages, your own nginx)

Run `npm run build` in CI and upload `dist/`. For nginx, `include` the generated `_overtcms-redirects.conf` inside your `server` block. [`docker/nginx.conf`](./docker/nginx.conf) is a complete example.

### Docker

The default target builds the site when the image is built and serves it with nginx on port 80:

```bash
docker build --build-arg OVERTCMS_URL=https://cms.example.com --build-arg SITE_URL=https://docs.example.com -t my-docs .
docker run -p 8080:80 my-docs
```

To pass more settings without baking them into image layers, mount your `.env` as a build secret: `docker build --secret id=env,src=.env -t my-docs .`

The `live` target builds when the container starts instead (the compose stack uses it, because Core is not reachable while images build): `docker build --target live -t my-docs-live .` then `docker run -e OVERTCMS_URL=http://core:8080 -p 4321:4321 my-docs-live`. Restart the container to pick up new content.

### Rebuild on publish

Static sites need a rebuild when content changes. Create a deploy hook on your host (Cloudflare Pages deploy hook, Netlify build hook, Vercel deploy hook, or a CI `workflow_dispatch` / `repository_dispatch` endpoint), then in the admin open **Webhooks & Logs**, add a webhook with that URL, and subscribe it to:

- `entry.published`, `entry.unpublished`, `entry.archived`, `entry.trashed`, `entry.purged`
- `redirect.updated`, `redirect.deleted`
- `site.visibility.updated` and `site.updated` (SEO, llms.txt and site name changes)

Or subscribe to `*` for every event.

OvertCMS signs every delivery with the webhook's secret (`X-OvertCMS-Signature: sha256=...`). Deploy hooks ignore the body, so they work without extra code. If you point the webhook at your own endpoint instead, verify the signature before starting a build.

## Project layout

```text
schema/schema.json        Content model (overtcms-schema v1)
schema/seed.ndjson        Sample content (overtcms-ndjson v1)
src/site.config.ts        Brand, theme and navigation settings
src/lib/cms.d.ts          Generated types (overtcms codegen), do not edit
src/lib/delivery.ts       Typed Delivery API client with paging and retries
src/lib/docs.ts           Builds the sidebar, pages and API reference from content
src/lib/markdown/         Markdown pipeline (remark, rehype, Shiki, callouts, Mermaid)
src/pages/                Routes: pages, .md twins, search, feeds, llms.txt, robots, sitemap
scripts/generate-redirects.mjs   Writes _redirects and the nginx redirect include
docker/                   nginx config and the live-target entrypoint
```

## License

[Apache License 2.0](./LICENSE). See [NOTICE](./NOTICE), which also lists the bundled fonts (SIL Open Font License). The OvertCMS™ name and logo are trademarks, see [TRADEMARK.md](https://github.com/OvertCMS/templates/blob/main/TRADEMARK.md). The "Acme" name and logos are placeholders for your own brand.
