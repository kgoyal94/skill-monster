# Editions, licences and pilots

Skill Monster has a free open-source core and a paid edition for companies.

| | Community | Team | Enterprise |
|---|---|---|---|
| Price | Free | $10,000 a year (about €8,700 or £7,500), up to 100 people | From $25,000 a year (about €21,800 or £18,800), up to 500 people |
| Licence | Apache-2.0 | Commercial licence key | Commercial licence key and contract |
| CLI, assistant connector (MCP), starters, local Desk | ✓ | ✓ | ✓ |
| Guard tests on every model, signed releases, corrections and receipts | ✓ | ✓ | ✓ |
| Strict privacy mode, for privacy laws (GDPR, CCPA and others) and works councils | | ✓ | ✓ |
| Pilot and quarterly reports against agreed goals | Report only | ✓ | ✓ |
| Smart sorting of incoming corrections | | ✓ | ✓ |
| Slack and Microsoft Teams apps | | ✓ | ✓ |
| Support | Community | Email, next business day | Named contact, 99.5% uptime SLA on hosting |
| SSO and user sync, audit log export, managed hosting in a US or EU region | | | ✓ |
| Data processing agreement, security questionnaire done for you, IP indemnity | | | ✓ |

The Slack app was part of the free core in 0.1.0 and stays free in that version. From 0.2.0 it is in the paid edition, next to the Teams app. `digest --post` still sends the Monday digest to any team chat webhook for free.

Some paid features are still being built. Ask what is ready today before you sign.

## How a licence key works

- `skill-monster license activate <key>` checks the key on your machine and saves it to `skill-monster.license`. Nothing is sent anywhere, to activate or ever.
- `skill-monster license status` shows the edition, who it is for, and the days left.
- The key holds only the signed terms (company, edition, number of people, end date). It is not a secret. You can commit it to a private repo or set `SKILL_MONSTER_LICENSE` instead.
- **When a key ends, the workspace runs as Community.** No skill, guard test, release or correction is locked or deleted.

## The free 60-day pilot

1. Before day 0, both sides sign a short pilot agreement. It covers the evaluation licence, confidentiality, no fee, your data staying in your systems, and the price and start date of the paid year.
2. You agree three to five success criteria in writing. `skill-monster pilot start` writes sensible defaults to `skill-monster.yaml`; change them to what you agreed:

   ```yaml
   pilot:
     start: 2026-12-07
     days: 60
     criteria:
       skills_live: 3            # released and passing on at least one model
       users: 25                 # people reached, summed from audience:
       corrections_closed: 10
       median_days_to_close: 5   # working days
       all_models_passing: true
   ```

3. You name a sponsor and a curator. We meet for 30 minutes each week.
4. Around day 45, `skill-monster pilot report --out pilot-report.md` measures the pilot against those criteria. It holds counts only: no skill content, questions, answers or names.
5. On day 60, if the criteria are met, the order form you signed at the start takes effect unless you cancel in writing. If they are not met, we extend once by 30 days or part ways. Either way you keep everything you built.

Start a pilot: [skillmonster.ai/pilot](https://skillmonster.ai/pilot/).

## Installing the paid edition

The paid features ship as a separate package, `@reborn-industries/skill-monster-enterprise`, which you get with your licence. It is served from GitHub Packages, so you need a read-only GitHub token and a two-line `.npmrc` first. [Installing the paid edition](INSTALL-PAID.md) walks through it in about ten minutes. Then, in the same folder as your workspace:

```sh
npm install skill-monster @reborn-industries/skill-monster-enterprise
```

The `skill-monster` command finds it on its own and lists its commands under **Paid edition** in `skill-monster help`. Remove the package and the free core runs exactly as before.
