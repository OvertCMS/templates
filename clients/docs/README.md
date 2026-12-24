# Docs

A documentation site with tabbed navigation, search and an OpenAPI reference. Static Astro, built from the [OvertCMS](https://github.com/OvertCMS/overt-cms-core) Delivery API (`/delivery/v1`).

**[Live demo →](https://overtcms.github.io/templates/demos/docs/)**

**Features:** client-side search, Shiki code highlighting, Mermaid diagrams, callouts, an OpenAPI 3 reference with one page per operation, a Markdown twin of every page (`/<path>.md`), `llms.txt`, `robots.txt`, `sitemap.xml`, `rss.xml`, CMS redirects, JSON-LD, light and dark themes.

## Quickstart

```bash
npx degit OvertCMS/templates/clients/docs my-docs
cd my-docs
cp .env.example .env
npm ci
```

Load the content model and sample content into OvertCMS Core (the `overtcms` binary on your `PATH`), then start the site in another terminal:

```bash
overtcms schema apply --file schema/schema.json
overtcms import --in schema/seed.ndjson
overtcms serve          # Core on http://127.0.0.1:8080
```

```bash
npm run dev             # http://localhost:4321
npm run build           # astro check + static build into dist/
```

## Environment

All read at build time; nothing reaches the browser except the built HTML.

| Variable | Default | |
| :--- | :--- | :--- |
| `OVERTCMS_URL` | `http://127.0.0.1:8080` | Core origin. Content is read from `<OVERTCMS_URL>/delivery/v1`. |
| `OVERTCMS_DELIVERY_URL` | | Full Delivery base when it runs on its own host. Overrides `OVERTCMS_URL`. |
| `OVERTCMS_DELIVERY_API_KEY` | | Only when Core sets `OVERTCMS_DELIVERY_REQUIRE_API_KEY=true`. A read-only key; keep it out of git. |
| `SITE_URL`, `SITE_*` | `https://docs.example.com` | Canonical origin and brand settings, listed in [`.env.example`](./.env.example). |

**Rebrand** in [`src/site.config.ts`](./src/site.config.ts) (name, logos, colours, home page copy, links) or with the matching `SITE_*` variables, and replace the logos and favicon in `public/`. SEO, `llms.txt`, feeds and redirects are managed in OvertCMS.

## Content model

| Post type | Holds | Key fields |
| :--- | :--- | :--- |
| `doc_sections` | Sidebar groups and top-level tabs | `title`, `order`, `tab`, `tab_label`, `tab_order` |
| `doc_pages` | Pages written in Markdown | `title`, `path` (the URL), `section`, `order`, `badge`, `featured`, `body_markdown` |
| `api_specs` | OpenAPI 3 documents | `title`, `path`, `tab`, `order`, `spec_json` |

Pages use GitHub-flavoured Markdown, fenced code with titles (`` ```ts title="app.ts" ``), ` ```mermaid ` diagrams and components such as `<Note>`, `<Steps>`, `<Card>`, `<Tabs>`, `<Accordion>` and `<CodeGroup>`; the sample "Components" page shows the common ones. Every field carries an `instruction` for AI agents connected through MCP.

After changing [`schema/schema.json`](./schema/schema.json), run `npm run codegen`, update the code that reads the changed fields (`src/lib/docs.ts`) and keep `schema/seed.ndjson` in step.

## Deploy

`dist/` is plain static files: Cloudflare Pages, Netlify, Vercel or any static host (build `npm run build`, output `dist`, Node 22+, set `OVERTCMS_URL` and `SITE_URL`). CMS redirects are written to `dist/_redirects` (Cloudflare Pages, Netlify) and `dist/_overtcms-redirects.conf` (nginx, see [`docker/nginx.conf`](./docker/nginx.conf)); on Vercel, copy them into `vercel.json`.

With Docker, build the site into an nginx image:

```bash
docker build --build-arg OVERTCMS_URL=https://cms.example.com --build-arg SITE_URL=https://docs.example.com -t my-docs .
docker run -p 8080:80 my-docs
```

Pass more settings with `--secret id=env,src=.env`. The `live` target builds at container start instead, for when Core is not reachable during the image build: `docker build --target live -t my-docs-live .`, then `docker run -e OVERTCMS_URL=http://core:8080 -p 4321:4321 my-docs-live`.

To rebuild on publish, add your host's deploy hook as an OvertCMS webhook subscribed to `*` (or to `entry.published`, `entry.unpublished`, `entry.archived`, `entry.trashed`, `entry.purged`, `redirect.updated`, `redirect.deleted`, `site.updated` and `site.visibility.updated`).

## License

[Apache License 2.0](./LICENSE). See [NOTICE](./NOTICE), which also lists the bundled fonts (SIL Open Font License). The OvertCMS™ name and logo are trademarks, see [TRADEMARK.md](https://github.com/OvertCMS/templates/blob/main/TRADEMARK.md). The "Acme" name and logos are placeholders for your own brand.
