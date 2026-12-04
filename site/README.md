# skillmonster.ai

The public website. Plain static HTML, built by one script with no extra dependencies.

```bash
npm run site:build     # writes site/dist
npm run site:serve     # build, then serve at http://localhost:8787
```

Starter pages are generated from `starters/*/starter.yaml`, so they always match what the package ships. Add a starter there and it gets a page and a gallery card on the next build.

## Pages

| Path | What |
|---|---|
| `/` | Overview: six short beats that end in the pilot request form (copy in `src/v5/home.html`) |
| `/pilot/` | Free 60-day pilot: request form, timeline, sample pilot report, FAQs (`src/v5/pilot.html`) |
| `/pricing/` | Community, Team, Enterprise and add-ons (`src/v5/pricing.html`) |
| `/install/` | Honest install steps for the current launch state |
| `/it-review/` | "Does this need an IT review?" Mirrors `docs/SECURITY.md` |
| `/starters/` and `/starters/<id>/` | Starter gallery and one page per starter |
| `/skills/metric-definitions/` | A clearly labelled sample of an opt-in public skill page (not live yet) |

## Launch switches

`site/config.mjs` holds the launch state. Since 0.1.0 (2026-12-03) it is `install: 'npm'` (install blocks say `npx skill-monster ...`) and `repoPublic: true` (the site links to GitHub). Set `install: 'tgz'` only for a build that has to ship the packed file instead.

## Deploying to Cloudflare Workers (static assets)

`wrangler.jsonc` at the repo root points Cloudflare at `site/dist`. In Workers & Pages, import this repo and set:

- Deploy command: `npm ci --ignore-scripts && npm run site:build && npx wrangler deploy` (leave the build command empty, root directory `/`)
- Non-production branch deploy command: `npm ci --ignore-scripts && npm run site:build && npx wrangler versions upload`
- Build variable: `NODE_VERSION` = `22`

Keep the Worker name `skill-monster` (it must match `wrangler.jsonc`). Cloudflare's GitHub app needs access to this repo (github.com/settings/installations → Cloudflare Workers and Pages → Configure); without it, pushes to main don't start a build. Then add `skillmonster.ai` under Settings → Domains & Routes.

## Deploying to Cloudflare Pages (alternative)

Create a Pages project connected to this repo with:

- Build command: `npm ci --ignore-scripts && npm run site:build`
- Build output directory: `site/dist`
- Environment variable: `NODE_VERSION=22`

`_headers` sets a strict Content-Security-Policy (no third-party scripts, fonts or trackers) and `404.html` is served for unknown paths. Then add `skillmonster.ai` as a custom domain on the project.

## Design

Overview, pilot and pricing use `src/v5.css` and `src/v5.js` with their own header; the pilot form (`src/v5/form.html`) opens a pre-filled email to `contactEmail`, so there is still no server and no tracking. The other pages use the stylesheets below.


`src/design.css` and `src/sprite.svg` come from the approved brand screens. Site-only additions go in `src/site.css`. Fonts are the same bundled files as the Desk (`desk-ui/fonts`).
