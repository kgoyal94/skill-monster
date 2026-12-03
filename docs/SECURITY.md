# Skill Monster for IT and Security

This page is for whoever has to answer "is this safe to run?" Short answer: Skill Monster is a command-line tool and a local web page. It runs on your machines, with your keys, and has no server of its own.

## What it is

- An open-source (Apache-2.0) Node.js package. It has three runtime dependencies: the MCP SDK, `yaml` and `zod`.
- It runs on a laptop, in CI, or in a container you host.
- There's no account, no sign-up, no licence key and no vendor cloud. It sends nothing to the Skill Monster project.
- No credentials are needed to install or run it. Model API keys are optional: guard tests can also run through an assistant you are already signed in to (`provider: command`), or you can paste the prompts into your approved assistant yourself (`test --emit-prompts`, then `--answers`).

## Every network call it can make

| Call | When | Where to |
|---|---|---|
| Model provider API | `test`, `release`, `approve` | Only the providers listed in `skill-monster.yaml`, with keys from your environment variables |
| A local program you name (`provider: command`) | `test`, `release`, `approve` | Whatever that program calls, e.g. Claude Code with your existing login. The skill text is passed in a temporary file that is deleted afterwards |
| Notion, Airtable or Confluence API | Only if you pick that store | Your workspace, with your token |
| Chat webhook | Only `digest --post` and `slack note --post` | The URL in `SKILL_MONSTER_CHAT_WEBHOOK` |
| Slack Web API and Socket Mode | Only `slack run`, `slack check` and `slack note --post` | `slack.com` (and `hooks.slack.com` to answer a click), with your own `SLACK_BOT_TOKEN` and `SLACK_APP_TOKEN`. Outbound only. Your own app, registered in your workspace. See [slack.md](slack.md) |

That's the complete list. There's no telemetry. The monthly-count switch in the Desk is off by default, and version 0.1.0 doesn't send anything even when it's on.

## Data

- **Corrections** are scrubbed before they're written. Passwords, API keys, tokens, private keys, email addresses, phone numbers, card numbers, money amounts, record counts and any names in `scrub.names` are removed. The person filing a correction sees exactly what will be written before it's sent.
- **Everything is stored as plain files** in your repo or folder (`skills/` and `.skill-monster/`). You can review and delete it with the tools you already use.
- **Model keys** are read from environment variables and never written to disk.

## Integrity

- Every release is signed with Ed25519. The public key sits in `.skill-monster/keys/`, and the private key in `~/.config/skill-monster/keys/` (mode 600) or in the `SKILL_MONSTER_SIGNING_KEY` CI secret.
- A release stores a SHA-256 hash of every file. `skill-monster verify <skill>` checks both the signature and the files.
- The check-up blocks a release that contains a secret or personal data.
- A model only gets a version that passed every guard test on that model.

## The Desk

- It listens on `127.0.0.1:4747` only. Set `SKILL_MONSTER_DESK_HOST` to change that, for example inside a container behind your SSO proxy.
- Write requests need a custom header and the same origin, which blocks cross-site requests.
- It sends a strict Content-Security-Policy, and no inline scripts or styles.
- Behind a proxy, the user is read from `X-Forwarded-User`.

## Removing it

1. If it was installed globally: `npm uninstall -g skill-monster`. With `npx` there is nothing installed to remove.
2. If you added the connector to an assistant, remove it there, for example `claude mcp remove skill-monster`.
3. Delete `skill-monster.yaml`, `skills/` and `.skill-monster/` from your folder or repo, and `~/.config/skill-monster/` (the signing key) from your computer.

## Reporting a vulnerability

Please open a private security advisory on the GitHub repository.
