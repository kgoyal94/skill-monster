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
  repoUrl: 'https://github.com/kgoyal94/skill-monster',

  // Where pilot and pricing requests go. Needs Cloudflare Email Routing (or a mailbox) for this address.
  contactEmail: 'pilot@skillmonster.ai',

  // Illustrative pattern pages (src/v5/pattern-*.html). Off until each story is cleared to publish.
  patterns: false,
};
