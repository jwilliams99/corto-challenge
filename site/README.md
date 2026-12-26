# Encore marketing site

`site/` is the independent static website for `hitsbyencore.com`. It follows the approved people-led homepage concept, with a shared footer and supporting pages. Advanced interactions will follow separately.

From the repository root, run `npm ci` and `npm run build:site`. The build writes `site/dist`, ready for Cloudflare Pages with:

- Root directory: repository root
- Build command: `npm run build:site`
- Build output directory: `site/dist`

The build copies the approved horizontal logos and favicon from `brand/`, together with the generated hero photograph. Edit the layout and page sources in `site/src/`; do not hand-edit `site/dist`. The site uses no runtime API or secrets. DNS and Pages project configuration are outside this scaffold.

The Terms, Privacy and Contact pages contain conspicuously fictional sample operator and contact details. Replace them, verify the final Cloudflare configuration and review the legal copy before publishing. Cloudflare Web Analytics is planned but no beacon is included in this build.

The marketing page must not link to `app.hitsbyencore.com`.

## Publishing

The `Publish marketing site` GitHub Actions workflow builds and publishes the site after an eligible change merges to `main`. It can also be run manually against `main`. It uses a scoped Cloudflare Pages API token and never reads the Encore app's runtime secrets.

One-time setup:

1. Create a Cloudflare Pages project for **Direct Upload** with production branch `main`. Leave its Git build integration disabled so GitHub Actions is the sole publisher.
2. In the GitHub `marketing-pages` environment, set `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` secrets and an `ENCORE_PAGES_PROJECT` variable containing the exact Pages project name. The token needs **Account → Cloudflare Pages → Edit** for the relevant Cloudflare account.
3. Replace the fictional legal and contact details in `site/src/pages/`, review the final privacy text against the Cloudflare configuration, and confirm `npm run check:publish --workspace @encore/site` passes after the build. Until then, the workflow intentionally refuses to publish.
4. Attach `hitsbyencore.com` as a Pages custom domain. Reconcile any existing apex DNS record that points to the legacy tunnel before cutover. Keep `app.hitsbyencore.com` and its tunnel route separate.

The workflow does not create or change DNS records. See [Cloudflare's Direct Upload CI guide](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/) and [custom-domain guide](https://developers.cloudflare.com/pages/configuration/custom-domains/) for the account setup.
