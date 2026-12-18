# Contributing to OvertCMS Templates

Thank you for helping grow the OvertCMS template catalog. New templates, fixes and improvements to existing ones are all welcome.

## Code of Conduct

All contributors and community members are expected to follow our [Code of Conduct](./CODE_OF_CONDUCT.md).

## Proposing a new template

1. **Open an issue first** using the "New template proposal" form. Describe the audience, the content model and the framework. This avoids duplicate work and lets maintainers confirm the category and slug.
2. **Start from the closest existing template** (for a static site, `clients/ledger` or `clients/dock`) and read the [Template Standard](./TEMPLATE_SPEC.md). Every rule there is either checked by `scripts/validate-templates.mjs` or by CI.
3. **Keep it neutral.** Use placeholder branding ("Acme", `example.com`), sample content that shows every feature, and no tracking or third-party services the user did not configure (web fonts from a public font service are fine; name them in the README and `NOTICE`).
4. **Include the kit:** `overtcms.template.json`, a one-page `README.md`, `.env.example`, `LICENSE` and `NOTICE`, and for clients `schema/schema.json` and `schema/seed.ndjson`. Generated types (`src/lib/cms.d.ts`) and a brand file (`src/site.config.ts`) are recommended. A preview image, screenshots and a Dockerfile are optional.
5. **Host a live demo** of your template on Vercel, Cloudflare Pages, Netlify, GitHub Pages, OvertCMS Cloud or any https host (a seed-preview build such as `npm run build:seed` works without a CMS) and put its URL in `links.demo`. The demo is your template's preview in the catalog.

## Before opening a pull request

Run the repository checks from the root:

```bash
node scripts/generate-registry.mjs     # updates registry.json and the README catalog
node scripts/validate-templates.mjs    # must report 0 errors
```

Then, inside the template you changed:

```bash
npm ci
npm test            # when the template has tests
npm run build
```

For client templates, test against a real Core with the template's own schema and seed (the `overtcms` CLI comes from [OvertCMS Core](https://github.com/OvertCMS/overt-cms-core)):

```bash
overtcms schema apply --db-driver=sqlite --db-dsn=/tmp/template.db --file schema/schema.json
overtcms import --db-driver=sqlite --db-dsn=/tmp/template.db --in schema/seed.ndjson
overtcms codegen --lang ts --from-file schema/schema.json --out src/lib/cms.d.ts --check
OVERTCMS_DB_DRIVER=sqlite OVERTCMS_DB_DSN=/tmp/template.db overtcms serve
OVERTCMS_URL=http://127.0.0.1:8080 npm run build
```

Keep pull requests focused: one template or one fix per PR. Never commit `.env` files, API keys, tokens, build output or `node_modules`.

## Licensing & Developer Certificate of Origin (DCO)

This repository is licensed under the [Apache License, Version 2.0](./LICENSE). Individual templates are Apache-2.0 or MIT, as stated in their own `LICENSE`. Under Section 5 of Apache 2.0, any Contribution intentionally submitted for inclusion is licensed under the license of the template it belongs to.

All commits must include a **Developer Certificate of Origin (DCO 1.1)** sign-off line (`git commit -s`):

```text
Signed-off-by: Your Name <your.email@example.com>
```

By adding `Signed-off-by`, you certify that:
- The contribution was created in whole or in part by you and you have the right to submit it under the template's open-source license; or
- The contribution is based upon previous work covered by an appropriate open-source license and you have the right to submit the modified work; or
- The contribution was provided directly to you by someone who certified the above.

Third-party assets (fonts, icons, images, code) must be under a compatible license and attributed in the template's `NOTICE`.

## Trademarks

Templates must not use the OvertCMS name or logo as their own brand. See [TRADEMARK.md](./TRADEMARK.md).

## Security Issues

Never open a public issue or pull request for a security vulnerability. Follow [SECURITY.md](./SECURITY.md) instead.
