# Skill Monster in Slack

There are two ways to use Skill Monster in Slack. Neither one is a vendor app: there is no Skill Monster server, and nothing is sent to us.

| | Incoming webhook (rung 1) | Your own Slack app (rung 2) |
|---|---|---|
| What you get | The Monday digest and release notes in a channel | Everything on the left, plus: flag a wrong answer from any message, receipts by DM when the fix is live, approve or decline from the digest |
| What runs | `skill-monster digest --post` or `slack note --post`, from a laptop or CI | `skill-monster slack run`, a long-running process on your own server or container |
| Network | One POST to the webhook URL | Outbound only, to `slack.com` (Socket Mode). No public URL, no inbound firewall rule |
| Tokens | `SKILL_MONSTER_CHAT_WEBHOOK` | `SLACK_BOT_TOKEN` and `SLACK_APP_TOKEN`, from your environment, never written to disk |

Both are created inside your own Slack workspace, by you. If your workspace only lets admins install apps, a Slack admin approves it like any internal app. No vendor review applies, because there is no vendor in the path.

## Rung 1: a webhook

1. In Slack, create an incoming webhook for the channel you want (Slack's own "Incoming Webhooks" feature).
2. `export SKILL_MONSTER_CHAT_WEBHOOK=https://hooks.slack.com/services/…`
3. `skill-monster digest --post` sends the digest. Put it in a Monday cron job or a scheduled CI workflow.
4. `skill-monster slack note <skill> --post` posts the release note for the latest release, when you choose to.

Webhook messages carry link buttons only (Review, Open Desk), because a webhook can't receive clicks.

## Rung 2: your own Slack app

### Create it

```sh
skill-monster slack manifest --out slack-app
```

This writes `slack-manifest.json` and `skill-monster-icon.png`. Then:

1. Go to api.slack.com/apps, choose **Create New App → From an app manifest**, pick your workspace and paste the manifest.
2. Upload the icon under **Basic Information → Display Information**.
3. Under **Basic Information → App-Level Tokens**, create a token with `connections:write`. That's `SLACK_APP_TOKEN` (`xapp-…`).
4. Install the app to your workspace. The bot token is `SLACK_BOT_TOKEN` (`xoxb-…`).

The app asks for two scopes: `chat:write` (to DM receipts and post the digest) and `commands` (for `/skill-monster`). It can't read channels, messages or profiles. When someone uses **Flag a wrong answer** on a message, Slack hands the app that one message, and only because that person chose to.

### Configure it

Add this to `skill-monster.yaml`:

```yaml
slack:
  curators:              # Slack member id → name that signs releases.
    U04ABCDEF: Priya     # Only these people can approve, decline or post release notes from Slack.
  digest_at: mon 09:00   # Server time. "off" to turn it off.
  digest_channel: C0123  # Optional. Without it, each curator gets the digest by DM.
  release_channel: C0456 # Optional. Where a curator can post a release note.
  desk_url: https://skills.acme.internal   # Where Review buttons open the Desk.
  install_url: https://github.acme.internal/acme/skills#install   # Optional, for release notes.
  team_id: T0789         # Optional. Ignore requests from any other workspace.
```

Invite the bot to any channel you name (`/invite @Skill Monster`). Then check and run:

```sh
skill-monster slack check
skill-monster slack run
```

Run it where the workspace lives: next to the repo, with the signing key in `SKILL_MONSTER_SIGNING_KEY`, and git configured so releases commit and tag as usual. It needs Node 22 or newer.

### What people see

- **Flag a wrong answer.** From any message's ⋯ menu, or `/skill-monster flag`. The person picks the skill, says what was wrong, and sees a preview with names, customer data, amounts and secrets removed before anything is written. If the text held something that looks like a password or key, the preview says so plainly and tells them to rotate it. They get a DM with the correction number.
- **The Monday digest.** "Monday feeding: 6 to review, 2 look like the same problem", grouped like the Desk inbox, with Review, Approve and Decline on each group, and starter blanks still open.
- **Approve from Slack.** A curator picks the section, edits the new rule and writes the guard test. The app tests it on every model, signs and releases, then DMs the curator the works-on check. Models that fail stay on the previous version automatically.
- **Receipts.** When a fix flagged in Slack is released (from Slack, the Desk or the terminal), the person who flagged it gets a DM: "Your fix is live for 38 people, and it works on Claude and GPT. The other 5 get it once it passes on their model." If the curator declines, they get the curator's note instead.
- **Release notes.** After a release, the curator can post a note to the release channel. Nothing is posted unless they choose to.

### Privacy

- Corrections never hold a Slack id. The link between a correction and the person to send the receipt to lives in `.skill-monster/private/slack.json`, which has its own `.gitignore`, so release commits never pick it up.
- The raw text someone types into the flag form stays in the app's memory for at most 15 minutes, until they confirm or cancel. Only the scrubbed version is written.
- "Set up your own" links (receipts and release notes) carry only a source tag such as `from=receipt`: no name, no id. Turn them off with `sharing.share_invitations: false`. Point them at your own page with `slack.setup_url`.
- User text is escaped before it goes into a Slack message, so a correction can't ping `@channel` or hide a link.
