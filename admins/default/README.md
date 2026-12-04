# Default Admin

The official admin template for [OvertCMS Core](https://github.com/OvertCMS/overt-cms-core). It is a standalone single-page app that talks only to the Admin plane (`/admin-api/v1`), so it works with every client template and with any content model.

**[Try the Interactive Live Demo →](https://overtcms.github.io/templates/demos/admin-default/)**

Built with Vite, React 19, TypeScript, Tailwind CSS, shadcn/ui (New York / Zinc), TanStack Query and React Router.

**What you get:** schema-driven entry editing, rich text with `<cms-block>` components, live collaboration over WebSocket, drafts, versions and previews, media library, Schema Studio, users and roles (RBAC), passkeys and 2FA, API keys for agents, SEO and AEO visibility settings, and an operations page.

## Screenshots

![Default Admin Dashboard](./preview.png)

| Content list | Entry editor |
| :---: | :---: |
| ![Content list](./screenshots/content-list.png) | ![Entry editor](./screenshots/entry-editor.png) |

| Schema Studio | SEO & AEO Visibility |
| :---: | :---: |
| ![Schema Studio](./screenshots/schema-studio.png) | ![Visibility](./screenshots/visibility.png) |

| Dark mode |
| :---: |
| ![Dark mode](./screenshots/dark-mode.png) |

## Start from this template

```bash
npx degit OvertCMS/templates/admins/default my-admin
cd my-admin
cp .env.example .env
npm ci
npm run dev
```

Start OvertCMS Core first (default `http://127.0.0.1:8080`), then open http://localhost:5173. On a fresh Core, the first screen asks for the setup token you configured with `OVERTCMS_SETUP_TOKEN` and creates the owner account.

## Configuration

| Variable | Default | Used by | Description |
| :--- | :--- | :--- | :--- |
| `OVERTCMS_API_URL` | `http://127.0.0.1:8080` | `npm run dev`, Docker | Origin of OvertCMS Core. Read at runtime: changing it never needs a rebuild. |

In development the Vite server proxies `/admin-api` (with WebSocket upgrades for `/collab`), `/agent`, `/delivery`, `/mcp`, `/.well-known`, `/llms.txt`, `/robots.txt`, `/sitemap.xml`, `/rss.xml`, `/healthz` and `/readyz` to `OVERTCMS_API_URL`. The proxy keeps the browser's `Host` and `Origin` headers (`changeOrigin: false`) so Core's CSRF origin check passes.

## Scripts

| Command | What it does |
| :--- | :--- |
| `npm run dev` | Dev server with the API proxy |
| `npm run typecheck` | Strict TypeScript check (`tsc --noEmit`) |
| `npm test` | Unit tests (Vitest and Testing Library) |
| `npm run build` | Type check, then the production bundle in `dist/` |

## Deploy with Docker

The image serves the built app with nginx and reverse-proxies the Core planes. nginx renders `OVERTCMS_API_URL` into its config when the container starts.

```bash
docker build -t my-admin .
docker run -p 3000:80 -e OVERTCMS_API_URL=http://host.docker.internal:8080 my-admin
```

Serve the admin and Core under one origin as shown, or put both behind your own reverse proxy. Behind TLS, keep Core's `OVERTCMS_COOKIE_SECURE=true` and set `OVERTCMS_WEBAUTHN_RP_ID` and `OVERTCMS_WEBAUTHN_RP_ORIGIN` to the admin's public host so passkeys work.

To run it next to Core and a client template in one command, use the stack in the repository root:

```bash
ADMIN=default CLIENT=docs docker compose -f compose/stack.compose.yml up --build
```

## Customizing

- Design tokens and component rules are in [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) and `src/index.css`.
- The site name and logo shown in the sidebar come from the Core site settings, not from code.
- Keep the Admin plane contract: call `/admin-api/v1` with relative URLs, and let the proxy decide where Core lives.

## License

[Apache License 2.0](./LICENSE). See [NOTICE](./NOTICE). The OvertCMS™ name and logo are trademarks, see [TRADEMARK.md](https://github.com/OvertCMS/templates/blob/main/TRADEMARK.md). If you publish a modified admin, give it your own name.
