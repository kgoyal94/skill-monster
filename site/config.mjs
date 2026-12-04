// Site settings. Change these when the launch state changes; every page reads them.
export default {
  origin: 'https://skillmonster.ai',

  // How people install today.
  //   'tgz': not on npm yet and the repo is private, so the package is shared as a packed file.
  //   'npm': published to npm. Every install block switches to `npx skill-monster ...`.
  install: 'npm',

  // Whether the GitHub repo is public. While it is private, the site never links to it,
  // because the link would be a 404 for everyone outside the project.
  repoPublic: true,
  repoUrl: 'https://github.com/reborn-industries/skill-monster',

  // Where pilot and pricing requests go. Needs Cloudflare Email Routing (or a mailbox) for this address.
  contactEmail: 'pilot@skillmonster.ai',

  // Shown on /about/ and /privacy/. Filters and security reviewers look for a named business behind a new domain.
  company: 'Reborn Industries',
  privacyUpdated: '4 December 2026',

  // Illustrative pattern pages (src/v5/pattern-*.html), e.g. the AI-run data migration use case.
  // Off until each story is cleared to publish. Off also hides that use case on the home page and /use-cases/.
  patterns: false,

  // List prices, in US dollars. Pages show these; the tooltip on each price shows the other currencies.
  // Change a price here and every page, meta description and tooltip follows.
  prices: { team: 10000, enterprise: 25000, sprint: 7000 },

  // Approximate rates for the tooltip (1 USD = x). Conversions round to the nearest 100.
  // Update these and `asOf` now and then; they are a guide, not a quote.
  fx: { asOf: 'Dec 2026', EUR: 0.87, GBP: 0.75 },
};
