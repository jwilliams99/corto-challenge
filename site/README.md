# Encore marketing site

`site/` is the independent static website for `hitsbyencore.com`. This phase contains a small placeholder; the selected visual design and interactions will follow separately.

From the repository root, run `npm ci` and `npm run build:site`. The build writes `site/dist`, ready for Cloudflare Pages with:

- Root directory: repository root
- Build command: `npm run build:site`
- Build output directory: `site/dist`

The build copies the approved horizontal logo and favicon from `brand/`. Edit the source page in `site/src/`; do not hand-edit `site/dist`. The site uses no runtime API or secrets. DNS and Pages project configuration are outside this scaffold.

The marketing page must not link to `app.hitsbyencore.com`.
