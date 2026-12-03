# Installing the paid edition

This is for the person at your company who sets up Skill Monster. It takes about ten minutes. You need:

- **Node.js 20 or later** and npm, on the machine (or server) that runs Skill Monster.
- **A GitHub account** for that person or for a service account. We give that account read access to the paid package. Tell us its GitHub username.
- **Your licence key**, which we send you by email (a pilot key during a free pilot).

The free core comes from the public npm registry. The paid package, `@reborn-industries/skill-monster-enterprise`, comes from GitHub Packages, which needs a token. Nothing else changes: the same `skill-monster` command, the same workspace.

## 1. Make a GitHub token that can only read packages

1. Sign in to GitHub with the account we gave access to.
2. Open [New personal access token (classic)](https://github.com/settings/tokens/new?scopes=read:packages&description=Skill%20Monster%20paid%20edition). The link ticks the right box for you.
3. Keep **only `read:packages`** ticked. Set an expiry date that fits your policy (90 days is common) and put a reminder in your calendar.
4. Click **Generate token** and copy it. GitHub shows it once.

It has to be a *classic* token: GitHub Packages does not accept fine-grained tokens for npm. A token with only `read:packages` can download packages this account can see. It cannot read code, push, or change anything.

If your organization uses GitHub single sign-on (SAML), click **Configure SSO** next to the token and authorize it, or downloads fail with 403.

## 2. Tell npm where the paid package lives

Keep the token out of files. Put it in an environment variable on the machine:

```sh
# macOS / Linux: add to ~/.zshrc or ~/.bashrc, or your server's secret store
export SKILL_MONSTER_PACKAGES_TOKEN=ghp_xxxxxxxxxxxxxxxxxxxx
```

```powershell
# Windows (PowerShell), for your user account
[Environment]::SetEnvironmentVariable("SKILL_MONSTER_PACKAGES_TOKEN", "ghp_xxxxxxxxxxxxxxxxxxxx", "User")
```

Then, in your Skill Monster workspace folder (next to `skill-monster.yaml`), create a file named `.npmrc` with these two lines, exactly as written:

```ini
@reborn-industries:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${SKILL_MONSTER_PACKAGES_TOKEN}
```

npm fills in `${SKILL_MONSTER_PACKAGES_TOKEN}` from the environment, so this file holds no secret and is safe to commit. Only packages starting with `@reborn-industries/` go to GitHub. Everything else still comes from npm as before.

## 3. Install and activate

In the same folder:

```sh
npm install skill-monster @reborn-industries/skill-monster-enterprise
npx skill-monster license activate <your licence key>
npx skill-monster license status
npx skill-monster help        # the paid commands appear under "Paid edition"
```

That's it. The `skill-monster` command finds the paid package on its own. Remove the package and the free core keeps working exactly as before. Your workspace, skills and corrections never leave your machines through this install: npm only downloads.

## Updating

```sh
npm update skill-monster @reborn-industries/skill-monster-enterprise
```

We tell you when a new version is out. Updates never change your licence or your data.

## If your company uses an npm mirror (Artifactory, Nexus, Azure Artifacts)

Many companies only allow installs through an internal mirror. Ask its admin to add **`https://npm.pkg.github.com`** as a remote (proxy) repository for the `@reborn-industries` scope, using the token from step 1 as its credential. Then point the `@reborn-industries:registry=` line at the mirror's URL instead, and drop the `_authToken` line if the mirror handles sign-in. The admin may also need to allow `npm.pkg.github.com` through the firewall.

## In CI or on a server

Use the same `.npmrc` and set `SKILL_MONSTER_PACKAGES_TOKEN` as a secret in your pipeline or service. Use a service account's token, not a person's, so the install keeps working when people change roles.

## When something goes wrong

| What you see | What it means |
|---|---|
| `401 Unauthorized` | npm sent no token, or an expired one. Check `echo $SKILL_MONSTER_PACKAGES_TOKEN` in the same terminal, and the token's expiry on GitHub. |
| `403 Forbidden` | The token works but cannot read this package. Either it lacks `read:packages`, it is not authorized for your SSO, or we have not given this GitHub account access yet. Send us the username. |
| `404 Not Found` for `@reborn-industries/skill-monster-enterprise` | The `.npmrc` is missing or in another folder, so npm asked the public registry. Run the install from the folder with the `.npmrc`. |
| `ERESOLVE` mentioning `skill-monster` | The paid package needs core 0.2.0 or later. Install both together, as in step 3. |
| Paid commands don't show in `help` | Run `npx skill-monster` from the workspace folder, where the package is installed. |

Anything else: write to us and include the output of `npx skill-monster license status`.
