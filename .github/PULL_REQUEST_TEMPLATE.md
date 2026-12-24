## Summary

<!-- What does this pull request change, and why? -->

## Templates touched

<!-- e.g. clients/docs, admins/default, or "repository tooling" -->

## Related Issue

<!-- Link any related issue, e.g. Fixes #123. New templates need an approved proposal issue. -->

## Checklist

- [ ] Commits are signed off with DCO (`git commit -s`) per [CONTRIBUTING.md](https://github.com/OvertCMS/templates/blob/main/CONTRIBUTING.md)
- [ ] `node scripts/generate-registry.mjs` was run and `registry.json` / README catalog are committed
- [ ] `node scripts/validate-templates.mjs` reports 0 errors
- [ ] `npm ci`, `npm test` (if present) and `npm run build` pass in every template I changed
- [ ] Follows the [Template Standard](https://github.com/OvertCMS/templates/blob/main/TEMPLATE_SPEC.md): manifest, README, `.env.example`, LICENSE and NOTICE
- [ ] The live demo builds: `node scripts/build-pages.mjs --only clients/<slug>` (or `admins/<slug>`) (CI runs it too)
- [ ] Clients: `schema apply`, `import` and `codegen --check` pass against OvertCMS Core, and `src/lib/cms.d.ts` is regenerated (not hand-edited)
- [ ] Clients: branding lives only in `src/site.config.ts` with neutral placeholder defaults
- [ ] Admins: Core address comes from `OVERTCMS_API_URL` at runtime; `/admin-api` (including the `/collab` WebSocket) is proxied
- [ ] No secrets, real `.env` files, tracking, or OvertCMS branding used as the template's own brand
- [ ] Third-party assets are compatibly licensed and attributed in the template's `NOTICE`
