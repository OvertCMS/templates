# Ledger

A quiet one-column personal site set at 14/20: labelled rows for work, software and writing, posts with footnotes and a glass contents pill, light and dark themes, RSS and `llms.txt`. Static Astro, built from the [OvertCMS](https://github.com/OvertCMS/overt-cms-core) Delivery API (`/delivery/v1`).

**[Live demo →](https://overtcms.github.io/templates/demos/ledger/)** · Inspired by [Benji Taylor](https://benji.org)

## Quickstart

```bash
npx degit OvertCMS/templates/clients/ledger my-site
cd my-site
npm ci
npm run dev:seed        # http://localhost:4321, sample content from schema/seed.ndjson, no CMS needed
```

With OvertCMS Core (the `overtcms` binary on your `PATH`):

```bash
overtcms schema apply --file schema/schema.json
overtcms import --in schema/seed.ndjson
overtcms serve          # Core on http://127.0.0.1:8080
cp .env.example .env    # in another terminal
npm run dev             # reads Core; falls back to the seed while Core is down
npm run build           # astro check + static build into dist/ (reads Core or fails)
```

`npm run build:seed` builds the sample content without Core, for demos. Runtime dependencies are only `astro` and `marked`.

## Environment

All read at build time; nothing reaches the browser except the built HTML.

| Variable | Default | |
| :--- | :--- | :--- |
| `OVERTCMS_URL` | `http://127.0.0.1:8080` | Core origin. Content is read from `<OVERTCMS_URL>/delivery/v1`. |
| `OVERTCMS_SITE` | | Slug of the site to read when Core holds several. |
| `OVERTCMS_DELIVERY_URL` | | Full Delivery base when it runs on its own host. Overrides `OVERTCMS_URL`. |
| `OVERTCMS_DELIVERY_API_KEY` | | Only when Core sets `OVERTCMS_DELIVERY_REQUIRE_API_KEY=true`. A read-only key; keep it out of git. |
| `OVERTCMS_SEED_PREVIEW` | | `1` reads `schema/seed.ndjson` instead of Core. Previews only. |
| `SITE_URL`, `SITE_*` | `https://example.com` | Canonical origin and other build settings, listed in [`.env.example`](./.env.example) and [`src/site.config.ts`](./src/site.config.ts). |

## Content model

Everything visible is content in OvertCMS; layout, type and motion stay in code.

| Post type | Kind | Holds |
| :--- | :--- | :--- |
| `settings` | singleton | Home page, footer links, theme, the duck and date switches, contents pill, 404 text, interface words |
| `profile` | singleton | Name, headline, email, avatar |
| `pages` | collection | Pages built from blocks at `/<slug>` (home, `/writing`, any page you add) |
| `categories` | collection | Groups for rows and posts |
| `rows` | collection | One line each (a role, project, talk or link) with a link and a figure: year range, metric, date or text |
| `posts` | collection | Essays at `/writing/<slug>`, written in Markdown |

Page blocks: **Text**, **Rows**, **Posts**, **Archive**, **Links** and **Image**. Add, reorder, hide or repeat them; a new category plus a new block is a new section. Every field carries an `instruction` for AI agents connected through MCP. The full model is in [`schema/schema.json`](./schema/schema.json); after changing it, run `npm run codegen` and keep `schema/seed.ndjson` in step.

**Post Markdown** is GitHub-flavoured (tables, task lists, footnotes, highlighted code) plus plain-Markdown blocks: ` ```split `, ` ```demo `, ` ```lang output="Label" `, `> [!aside] note` and `> [!link] url`. The sample posts show each one. Raw HTML is reduced to a safe allowlist.

**Visibility** (titles, descriptions, share images, indexing, `robots.txt`, `sitemap.xml`, `rss.xml`, `llms.txt`, `llms-full.txt`, JSON-LD) follows your OvertCMS Visibility settings from `/delivery/v1/visibility`; in seed preview they come from the seed's `site` record.

## Deploy

`dist/` is plain static files: Cloudflare Pages, Netlify, Vercel, GitHub Pages or any static host (build `npm run build`, output `dist`, Node 22+, set `OVERTCMS_URL` and `SITE_URL`). CMS redirects are written to `dist/_redirects` (and `dist/_overtcms-redirects.conf` for nginx). To rebuild on publish, add your host's deploy hook as an OvertCMS webhook subscribed to `*` (or to `entry.published`, `entry.unpublished`, `entry.archived`, `entry.trashed`, `redirect.updated`, `redirect.deleted`, `site.updated` and `site.visibility.updated`).

## Credits and license

The design is modelled on [Benji Taylor's site](https://benji.org) and rebuilt in original code; the duck and demo animations are original. Fonts load from Google Fonts: Hanken Grotesk (the closest open match to the reference's Regola), Inter and La Belle Aurore, all SIL Open Font License. [Apache License 2.0](./LICENSE), see [NOTICE](./NOTICE). The OvertCMS™ name and logo are trademarks, see [TRADEMARK.md](https://github.com/OvertCMS/templates/blob/main/TRADEMARK.md). The person and companies in the sample content are fictional.
