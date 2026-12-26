# Encore phase 11 · Marketing site scaffold

Created: 2026-12-26 Australia/Sydney  
Approved by: Jason Williams  
Approved date: 2026-12-26 Australia/Sydney (owner request to implement repository scaffolding)

## Outcome

Establish an independent, static marketing site for `hitsbyencore.com` in this monorepo, ready for a later design implementation and Cloudflare Pages deployment.

## Scope

- Add a top-level `site/` npm workspace with a deterministic static build to `site/dist`.
- Use the approved logo and favicon from `brand/` in the generated output.
- Add a small, accessible placeholder page so the build can be checked before the selected design is implemented.
- Document the site build command and Cloudflare Pages output directory.

## Boundaries and risks

- Do not change the Encore app, API, Docker deployment, live DNS, Terraform or Cloudflare settings in this phase.
- Do not add application secrets or credentials to the static site or its build output.
- Do not link the marketing page to `app.hitsbyencore.com`, per the owner's direction.
- The selected visual concept and advanced interactions are a later phase; this scaffold is not a production launch.
- Coordinate merge order with branches that also change the root npm workspace files.

## Phase 11 · Static scaffold

- **Status:** 🟡 In Progress
- **Acceptance criteria:** `npm run build:site` generates `site/dist/index.html` and brand assets from committed source; the root workspace resolves `@encore/site`; the output contains no runtime dependency on the Encore API.
- **Required validation:** clean `npm ci`, successful site build and output inspection, and `npm run check` before push. Browser end-to-end checks are reserved for the later designed page because this phase adds only a placeholder.
- **Merge boundary:** one pull request, independent review by a different model, and owner approval at the current head. No deployment in this phase.

## Evidence

- 2026-12-26: Owner requested repository scaffolding for the marketing site.
- 2026-12-26: Owner directed that the marketing page must not link to `app.hitsbyencore.com`.
- 2026-12-26: `npm ci --offline`, `npm run build:site` and byte-for-byte comparison of the built logo and favicon with `brand/` passed.
- 2026-12-26: `npm run check` passed with 536 tests, a successful Encore production build and the static site build. The first sandboxed run could not reach local PostgreSQL; the full suite then passed with loopback access.
- Independent review and merge remain pending. Cloudflare Pages was not configured or deployed.
