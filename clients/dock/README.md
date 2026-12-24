# Dock

A résumé-style portfolio with a floating dock that magnifies under your cursor: a lowercase greeting beside an avatar, a photo grid, experience rows that open in place, project cards with video, a milestones timeline and a blog, in light and dark. Static Astro, built from the [OvertCMS](https://github.com/OvertCMS/overt-cms-core) Delivery API (`/delivery/v1`).

**[Live demo →](https://overtcms.github.io/templates/demos/dock/)** · Inspired by [Dillion Verma](https://dillion.io)

## Quickstart

```bash
npx degit OvertCMS/templates/clients/dock my-site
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

Every page is a list of blocks, and every heading, dock item, interface word, link and image is content in OvertCMS; layout, type and motion stay in code.

| Post type | Kind | Holds |
| :--- | :--- | :--- |
| `settings` | singleton | Home page, dock items, theme, availability, post dates, 404 text, interface words |
| `profile` | singleton | Name, headline, avatar, location, availability, skills, email |
| `pages` | collection | Pages built from blocks at `/<slug>` (home, `/projects`, `/blog`, any page you add) |
| `categories` | collection | Groups for experiences, projects, milestones and posts |
| `social_links` | collection | Profiles and contact links, with brand icons |
| `photos` | collection | Pictures for the photo grid |
| `experiences` | collection | Jobs and schools: rows with a logo that open in place |
| `projects` | collection | Project cards with stack, links, cover or video; a case study at `/projects/<slug>` |
| `milestones` | collection | Hackathons, talks and awards on a timeline |
| `posts` | collection | Blog posts at `/blog/<slug>`, written in Markdown |

Page blocks: **Hero**, **Text**, **Photos**, **Experience**, **Skills**, **Projects**, **Timeline**, **Posts**, **Contact**, **Links** and **Image**. Add, reorder, hide or repeat them. Every field carries an `instruction` for AI agents connected through MCP. The full model is in [`schema/schema.json`](./schema/schema.json); after changing it, run `npm run codegen` and keep `schema/seed.ndjson` in step.

**Markdown** is GitHub-flavoured: tables, task lists, footnotes and highlighted code (Bash, CSS, Diff, Go, HTML, JS/TS/JSX/TSX, JSON, Python, Rust, SQL, Swift, YAML). Raw HTML is reduced to a safe allowlist.

**Visibility** (titles, descriptions, share images, indexing, `robots.txt`, `sitemap.xml`, `rss.xml`, `llms.txt`, `llms-full.txt`, JSON-LD) follows your OvertCMS Visibility settings from `/delivery/v1/visibility`; in seed preview they come from the seed's `site` record.

## Deploy

`dist/` is plain static files: Cloudflare Pages, Netlify, Vercel, GitHub Pages or any static host (build `npm run build`, output `dist`, Node 22+, set `OVERTCMS_URL` and `SITE_URL`). CMS redirects are written to `dist/_redirects` (and `dist/_overtcms-redirects.conf` for nginx). To rebuild on publish, add your host's deploy hook as an OvertCMS webhook subscribed to `*` (or to `entry.published`, `entry.unpublished`, `entry.archived`, `entry.trashed`, `redirect.updated`, `redirect.deleted`, `site.updated` and `site.visibility.updated`).

## Credits and license

The design is modelled on [Dillion Verma's portfolio](https://dillion.io) and rebuilt from scratch; the sample avatar, photos, logos and videos in `public/samples/` are original artwork. Inter loads from Google Fonts (SIL Open Font License). [Apache License 2.0](./LICENSE), see [NOTICE](./NOTICE) for the Lucide-style icons (ISC) and Simple Icons glyphs (CC0). The OvertCMS™ name and logo are trademarks, see [TRADEMARK.md](https://github.com/OvertCMS/templates/blob/main/TRADEMARK.md). The person, companies and events in the sample content are fictional.
