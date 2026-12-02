// Site settings. Change these when the launch state changes; every page reads them.
export default {
  origin: 'https://skillmonster.ai',

  // How people install today.
  //   'tgz': not on npm yet and the repo is private, so the package is shared as a packed file.
  //   'npm': published to npm. Every install block switches to `npx skill-monster ...`.
  install: 'tgz',

  // Whether the GitHub repo is public. While it is private, the site never links to it,
  // because the link would be a 404 for everyone outside the project.
  repoPublic: false,
  repoUrl: 'https://github.com/kgoyal94/skill-monster',
};
