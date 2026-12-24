# Contributing to OvertCMS Templates

New templates, fixes and improvements are all welcome. Everyone taking part follows our [Code of Conduct](./CODE_OF_CONDUCT.md).

## Add a template

1. **Open an issue** with the "New Template Proposal" form, so a maintainer can confirm the slug and category.
2. **Copy the closest template** (`clients/ledger` or `clients/dock` for a static Astro site) to `clients/<slug>/` or `admins/<slug>/`, and follow the [Template Standard](./TEMPLATE_SPEC.md).
3. **Fill in the kit:** `overtcms.template.json`, a one-page `README.md`, `.env.example`, `LICENSE` and `NOTICE`; clients also need `schema/schema.json` and `schema/seed.ndjson`.
4. **Keep it neutral:** placeholder branding ("Acme", `example.com`), fictional sample content, no tracking.
5. **Run the checks** below and open a pull request.

You do not need to host a demo or edit any workflow. CI validates and builds every template it finds, and after the merge the template appears in the catalog with a live demo at `https://overtcms.github.io/templates/demos/<slug>/`, built from your schema and seed.

## Checks

From the repository root (Node.js 22+):

```bash
node scripts/generate-registry.mjs     # update registry.json and the README catalog
node scripts/validate-templates.mjs    # must report 0 errors
```

Preview the gallery and your demo exactly as GitHub Pages serves them. Client demos need the `overtcms` CLI from [OvertCMS Core](https://github.com/OvertCMS/overt-cms-core/releases) on your `PATH` (or `OVERTCMS_BIN`), unless the template supports `OVERTCMS_SEED_PREVIEW`:

```bash
node scripts/build-pages.mjs pages-dist/templates --only clients/<slug>
npx serve pages-dist                   # open /templates/
```

In the template folder, run `npm ci`, `npm test` (when it has tests) and `npm run build`. Clients with generated types also run:

```bash
overtcms codegen --lang ts --from-file schema/schema.json --out src/lib/cms.d.ts --check
```

Keep each pull request to one template or one fix. Never commit `.env` files, keys, build output or screenshots.

## License and sign-off

This repository is licensed under [Apache-2.0](./LICENSE); a template may use MIT, as stated in its own `LICENSE`. Contributions are licensed under the license of the template they belong to. Third-party assets must be compatibly licensed and listed in the template's `NOTICE`. Templates must not use the OvertCMS name or logo as their own brand, see [TRADEMARK.md](./TRADEMARK.md).

Sign off every commit with `git commit -s`. The `Signed-off-by` line certifies the [Developer Certificate of Origin 1.1](https://developercertificate.org/): you wrote the change, or have the right to submit it under the template's license.

## Security

Never report a vulnerability in a public issue or pull request. Follow [SECURITY.md](./SECURITY.md).
