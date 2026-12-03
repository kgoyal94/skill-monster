<p align="center"><img src="desk-ui/mascot.svg" width="72" alt=""></p>

<h1 align="center">Skill Monster</h1>
<p align="center"><b>Wrong answers have a natural predator.</b></p>
<p align="center"><a href="https://skillmonster.ai">skillmonster.ai</a> · <code>npx skill-monster init</code> · Apache-2.0 core · <a href="docs/EDITIONS.md">Editions and pilots</a></p>

Your team's AI assistants answer from shared "skills": metric definitions, refund rules, pricing, house rules. When an answer is wrong, the fix usually dies in a chat thread. Skill Monster catches it.

1. **Someone says "that's wrong"** in their assistant. The assistant sends a short, scrubbed correction to the skill's owner.
2. **The owner (the curator) reviews it** in the Desk, changes the rule, and adds a guard test so the mistake can't come back.
3. **Skill Monster tests the new version on every model your team uses** (Claude, GPT, Gemini, or your own), signs it, and releases it.
4. **The person who reported it gets a receipt:** "Your fix is live for 38 people, and it works on Claude, GPT and Gemini."

A model that fails a guard test stays on the last version that passed, so a fix for one assistant never breaks another.

## Why not just…

| Instead of | What goes wrong |
|---|---|
| Your AI vendor's built-in memory or projects | Works for one vendor only, has no owner sign-off, and no test stops a fix from breaking later. |
| A wiki or shared doc | Nobody hears about wrong answers, and nothing checks that the assistant actually follows the page. |
| Prompt files people write themselves | Every team keeps its own copy, the copies drift apart, and nobody knows which is right. |
| One person updating things by hand | It works until they're on holiday. There's no record of who changed what, or why. |

## Nothing leaves your company

- **Open source** (Apache-2.0). Read every line.
- **Runs where you already work:** your laptop and your repo. There's no account, no sign-up and no Skill Monster server.
- **Uses your own model keys** from environment variables. Keys are never written to disk.
- **No telemetry.** The optional monthly count is off by default, and the Desk shows the exact payload before you switch it on.
- **Corrections are scrubbed** before they're written. Passwords, keys, emails, phone numbers, money amounts, counts and any names you list are removed.
- **Signed releases.** Every release is signed with an Ed25519 key. The private half stays on your machine or in your CI secret.

That means most teams can start without a security review. If yours needs one, [docs/SECURITY.md](docs/SECURITY.md) answers the usual questions.

## Free core, paid edition

The core in this repo is free and open source (Apache-2.0), and stays that way. Companies that roll Skill Monster out across teams can buy the paid edition: strict privacy mode (GDPR, CCPA, works councils), pilot and quarterly reports, smart sorting of corrections, a Microsoft Teams app, support, and for Enterprise SSO, audit export, managed hosting in a US or EU region and a DPA. It starts with a free 60-day pilot. See [docs/EDITIONS.md](docs/EDITIONS.md) and [skillmonster.ai/pricing](https://skillmonster.ai/pricing/).

## Start in two minutes

```bash
npm install -g skill-monster     # or: npx skill-monster, or a packed file: npm install -g ./skill-monster-0.2.0.tgz
cd your-repo-or-folder
skill-monster init               # settings, signing key, a free check-up of what's there
skill-monster new product-analytics-kb
```

`new` asks a few questions (or reads them from `--answers answers.yaml`, which can also rename, drop and add sections). You can skip any of them. A skipped answer becomes a **visible blank** ("Not defined yet: Active workspace. Ask Priya.") so the assistant says it doesn't know rather than guessing. You get five guard tests to start with and a signed `0.1.0`.

Add your keys, then test:

```bash
export ANTHROPIC_API_KEY=… OPENAI_API_KEY=… GEMINI_API_KEY=…
skill-monster test
```

```
MODEL    STATUS       TESTS   RELEASE
Claude   ✓ GUARDING   5 / 5   0.1.0
GPT      ✓ GUARDING   5 / 5   0.1.0
Gemini   ✗ SICK       4 / 5   held · test-02
```

## Seven starter skills

Every starter runs on the same engine. Pick one, answer the interview, and you have a working skill with blanks marked and tests in place.

| Starter | For |
|---|---|
| `product-analytics-kb` (featured) | Metric definitions, event dictionary, dashboards, data caveats, SQL conventions |
| `data-warehouse-kb` | Any warehouse domain (royalties, revenue, payouts): definitions, source tables, calculation rules, caveats, SQL |
| `customer-support-answers` | Refunds, plans, escalation, things the bot must never promise |
| `pricing-and-packaging` | Price book, discount rules, what needs the deal desk |
| `engineering-house-rules` | Coding conventions and the never-do-this list, for every coding agent |
| `security-questionnaire-answers` | Approved answers, evidence and what must go to Security |
| `people-policies` | Leave, expenses, benefits, by region, with "confirm with HR" where it matters |

Run `skill-monster starters` to list them.

## Where it shows up

| Surface | How |
|---|---|
| **Your assistant** | `skill-monster mcp` is an MCP connector. Add it to Claude, ChatGPT, Cursor or any MCP client. It serves the right version for that model, previews a correction before sending it, and shows receipts. |
| **The Desk** | `skill-monster desk` opens the curator's home at http://localhost:4747. It has the inbox, review with a diff and a guard test, rollout by model, version history with signature checks, and settings. It runs on your machine only. |
| **Terminal** | Every command: `check`, `test`, `release`, `verify`, `correct`, `inbox`, `approve`, `digest`, `export`, `report`. |
| **Pull requests** | Copy [templates/skill-monster-pr.yml](templates/skill-monster-pr.yml) into `.github/workflows/`. Every change to a skill gets a check-up and a works-on table as a comment. |
| **Team chat** | `skill-monster digest --post` sends the Monday digest to a Slack or Teams webhook (`SKILL_MONSTER_CHAT_WEBHOOK`). The paid edition adds Slack and Microsoft Teams apps: flag a wrong answer from any message, get a receipt when the fix is live, and approve from a sorted digest. They run on your server and send nothing to us. See [docs/EDITIONS.md](docs/EDITIONS.md). |
| **Other tools** | `skill-monster export --format agent-skill|agents-md|instructions` gives you a released version as a file for tools that don't use MCP. |

## Where the knowledge lives

Pick the store in `skill-monster.yaml`. Skill Monster always keeps its own records (corrections, tests, signed releases) in the `.skill-monster` folder, and each release snapshots the content. That way a release can be verified even if someone edits the source later.

```yaml
store:
  type: git        # default: sections are Markdown files in skills/<name>/sections
# type: folder     # any folder, e.g. a synced drive. Set path: …
# type: notion     # root_page: <page id or page link>. Token in NOTION_TOKEN
# type: airtable   # base: app…, table: Skills. Token in AIRTABLE_TOKEN
# type: confluence # site: acme.atlassian.net, space: KB, parent_page: <page id or link> (optional).
#                  # API token in CONFLUENCE_TOKEN, its account's email in CONFLUENCE_EMAIL
```

`skill-monster init --store confluence:<link to the parent page>` fills in the site, space and parent page for you. Skill Monster uses Confluence Cloud's REST API and creates one page per skill under the parent page (or the space's home page), and one page per section under that, titled "<skill>: <section>" because titles must be unique in a space. It reads headings, lists, tasks, tables, code, quotes and info, note and warning panels, and expands. Approved fixes change only the paragraph, list or table that holds the old text, so panels, macros and layouts around it are kept; a fix inside a macro it can't read is refused with a note to make it by hand. Macros it can't read show up as a one-line note in the text.

Google Drive is next.

## Models

```yaml
models:
  - { name: Claude, provider: anthropic, model: claude-sonnet-5-5, key_env: ANTHROPIC_API_KEY }
  - { name: GPT,    provider: openai,    model: gpt-5-mini,        key_env: OPENAI_API_KEY }
  - { name: Gemini, provider: gemini,    model: gemini-2.5-flash,  key_env: GEMINI_API_KEY }
  # Any OpenAI-compatible endpoint (vLLM, Ollama, Azure, a gateway):
  # - { name: Llama, provider: openai-compatible, model: llama-4, base_url: http://localhost:11434/v1 }
```

No API key? Run guard tests through a model login you already have, such as Claude Code:

```yaml
  - name: Claude
    provider: command
    model: claude-code
    command: ["claude", "-p", "--tools", "", "--strict-mcp-config", "--no-session-persistence", "--disable-slash-commands", "--system-prompt-file", "{system_file}"]
```

The program gets the question on stdin and prints the answer. `{system_file}` becomes a temporary file holding the skill, deleted afterwards.

No model access from where Skill Monster runs at all (a sandboxed agent, a locked-down laptop)? Use `provider: answers`. `skill-monster test <skill> --emit-prompts q.yaml` writes the skill and every question to a file; answer them anywhere you have a model, in fresh chats, with the rubric verdicts too; then `skill-monster test <skill> --answers q.yaml` grades them and `release --answers q.yaml` records the result. A file made for older content is refused.

`provider: offline` is a built-in stand-in with no network, for demos and CI dry runs.

Share the Notion root page with your integration (••• → Connections). Skill Monster creates one page per skill under it and one page per section under that. It reads headings, lists, to-dos, toggles, quotes, code, tables and nested blocks. Inline databases are not read; paste their rows as a table.

No token for your wiki, or an agent that can't reach the wiki's API? Use any store (a `folder` works well) and mirror it yourself: `skill-monster read <skill> --dir mirror` writes one Markdown file per section plus page titles, an agent with a Notion or Confluence connector copies them across, and `skill-monster write <skill> --dir mirror` brings edits back. For Confluence add `--wiki confluence`: page titles become unique in the space, and a `confluence/` folder holds each section in storage format (XHTML) for connectors that only take that. Storage format saved back into the `.md` files is converted to Markdown, and unchanged pages are not counted as edits.

## Skills that write code or config

A skill that translates SQL, writes config or generates migration steps can be tested on the code, not the wording. A guard test can load its input from a file (`question_file`), grade only the code block (`extract: code`), compare it with a known-good file (`golden`), and run your own validator (`check`, a program you name under `checks:` in `skill-monster.yaml`). The input that went wrong becomes the test when you approve the fix: `approve COR-014 --section functions --new "…" --test-file input.sql --code --check parses`. `test --junit guard-tests.xml` writes a report your CI shows next to your other tests. See [docs/CODE-SKILLS.md](docs/CODE-SKILLS.md).

## Report a run

`skill-monster report --out report.md` writes counts only: sections, blanks, tests, releases and pass rates per model. It never includes skill content, questions, answers, names or page ids, so you can share it outside the company.

## Try the example

```bash
cd examples/acme
skill-monster inbox     # two people hit the same wrong answer about pending refunds
skill-monster desk      # review them, fix the rule, add the guard test, release
```

## Develop

```bash
npm install
npm test          # node:test, no network
npm run dev -- help
npm run build
```

Licensed under Apache-2.0.
