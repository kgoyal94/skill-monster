# Critique, round 3

## Verdict
EXIT MET (every rubric score is 4 or higher and there are zero hard fails)

Every r2 fix landed. The home strip now has all 6 tiles in a 3x2 grid with no CSS-generated words, and home sits exactly at 350. The `href="#"` placeholders are gone. The form's chat question is now "Team chat app: Yes / No". Ledger row actions sit inline, the Engineering card has a sponsor line, the Security row highlight is removed, the pattern cost phrase matches the hub, and the starter breadcrumb and meta line no longer wrap badly at 390. The remaining weakness is copy compression in the home strip, which is the price of a 35-word budget. It doesn't block exit. Fixes 1 to 3 are the best use of a final round if one is run.

## Hard fails
| Check | Result | Evidence |
|---|---|---|
| Gradients / glass / glow | PASS | 0 `gradient`, 0 `backdrop-filter`, 0 `blur`. All 29 box-shadows are hard offsets (2 to 6 px, 0 blur) or `none`. |
| Emoji | PASS | A scan of U+2600 to U+27BF and U+1F000 and above finds only ✓. The arrows and ▶ are typographic. |
| Stock-SaaS look / uniform card wall | PASS | The home strip is 6 compact tiles, one of them inverted (the dark agent tile with a lime shadow). The hub pairs a paper ledger with dark agent cards, and the flagship card has a lime border and stacked shadow. The pattern and starter pages use framing bars and flow nodes, not card grids. |
| Marketing filler | PASS | 0 hits for supercharge, seamless, unlock, AI-powered, revolutionize or game-changer. |
| Invented proof | PASS | 0 hits for "trusted by", testimonial or logo. No customer names. Every number-bearing visual carries a label: strip "Sample" pill, hub hero "7 USE CASES · SAMPLE", ledger "Sample numbers", agents "Illustrative", pattern "Illustrative" and "42 checks · Sample", starter "Sample wrong answer", home mock "Sample numbers.", pilot report "SAMPLE". |
| Confidentiality | PASS | 0 hits for Claude, GPT, Gemini, Copilot, Slack, Teams, Maya, GitHub, Oracle, Snowflake, Jira, Postgres, BigQuery, dbt, Salesforce, Zendesk, Workday, Okta, AWS, Azure, OpenAI, Anthropic, Microsoft or Google. A capitalised-token scan of the visible text finds only generic words, standards and laws (ISO 27001, SOC 2 Type II, GDPR, CCPA), SQL (NVL) and Skill Monster. The only prices are Team $10,000/yr and Enterprise from $25,000/yr. "$49 a seat" is the labelled sample wrong line. "$418,920 / $404,660 / $14,260" come from the existing home mock and are labelled "Sample numbers." |
| Em-dashes | PASS | 0 occurrences of "—". |
| Home changed beyond the brief | PASS (with a note) | A visible-text diff against inputs/home-built.html shows only the strip, the allowed Week 1 row ("First use case live") and the scrubs this loop's confidentiality rule requires: Maya became "Someone" and "Finance lead", the model names became "every model you use", "Yours too." and "Model A/B/C", "Teams & Slack apps" became "chat apps", placeholders were genericised, and the footer GitHub link became "Source code" (`/install/#source`). The form's Team chat answer is now "Yes / No", which keeps the live meaning (r2 fix 6 landed). The AI-tools checkboxes became categories (Chat assistant / Coding agent / Workspace AI / Internal model / Other). That is a reasonable scrub, but the owner must confirm it before porting (see fix 6). |
| 390 sideways scroll / text < 12 px | PASS | scrollWidth is 390 on all six 390 shots. No TINYTEXT is logged. WIDE entries appear only inside the pattern expander's scrollable code block, which is allowed. |

## Word counts
Method: a Python HTMLParser over each route's `<div id="page-*">` block. It skips script, style, svg, button, label, option, select, header, footer, `aria-hidden`, the mock visuals (mock-frame, receipt-box, report-card, fx-tip, form-card, pilot-form, cmd-block, uc-hero-viz, start-term) and, for #pattern, `<details>`. A token counts if it contains a letter or digit. I then add CSS `::before` text. The method reproduces r2's home (350) and pattern (202) counts exactly on the r2 file.
- **#home: 350 / 350. PASS, at the cap with zero headroom.** No CSS-generated words remain on home, because the "Owner:" pseudo-label is now an icon with `aria-label`. The file's top comment says "home 344", which is wrong (fix 7).
- **Home strip: 35 / 45. PASS.** The strip's own comment says 35, which matches. Home outside the strip is 315, so 35 is the effective budget.
- **#use-cases: 216 DOM / 250. PASS.** At 390, "Owner:" and "Cost when wrong:" are added on 5 rows (+20 = 236). Still a PASS.
- **#pattern (outside the expander): 204 / 220. PASS.**
- File size: 103,351 bytes (100.9 KB). PASS (< 110 KB).

## Section checklist
| Part | Present & right? | Missing / wrong vs brief |
|---|---|---|
| Home strip: heading | Mostly | "Where is AI wrong?" carries the spirit, but it still lacks "your" and "first", the words that turn it into "where would *we* start". No budget is left for them unless strip words are traded (fix 2). |
| Home strip: tiles | Mostly | 6 tiles at both widths (r2 fix 2 landed), with real links, struck lines and owners, and the agent tile is inverted. Two problems. (a) Only the agent tile has a kind label. On the other five, the owner word ("Data", "Support") stands in for the use-case name. (b) The lines were cut to fragments: "60-day refunds", "Leave carries over", "Users: 48,200", "Use old formula". A struck fragment doesn't read as "the AI *said* this". "Use old formula" has lost the migration context, and the r2 suggestion was "Old rule broke month-end totals". At 1440, row 2 is taller than row 1 because the agent tile's kind label stretches the row, so the Security and People tiles show an empty band under their lines. |
| Home strip: closing line + exit | Partly | "Pilot starters ship week 1." is still telegraphese. "Pilot starters" reads as a noun phrase, and it doesn't say *your first use case is live in pilot week 1*. The "Sample" label has moved to a pill by the heading (landed). "All use cases →" is clear and 44 px tall. |
| Use-cases hero | Yes | Sponsor heading, one line ("Pick one or two for a free 60-day pilot. Live in week 1."), CTA, and a filled "7 USE CASES · SAMPLE" panel. |
| Two visual groups | Yes | A paper ledger versus dark agent cards. In dark mode the agents band has a lime top rule and a darker surface. |
| Each item: wrong line / owner / cost / starter / link / pilot | Yes | All present. Row actions sit inline (r2 fix 8 landed). The Security row says "Open starter →" while the others say "Starter →" (polish). |
| Migration item as strong as others | Yes | Flagship card with a "Strongest agent example" tag, a lime border and stacked shadow, the sponsor line, "Read pattern →" and "Pilot this →". The Engineering card now has a sponsor line (r2 fix 9 landed). |
| Pilot strip | Yes | "Start with one or two use cases." 60 days free, criteria agreed day 0, CTA. |
| Pattern breadcrumb | Yes | "← Use cases / Work AI agents do". |
| Pattern content kept | Yes | Hero lead, framing bar (cost now "Rework after cutover", r2 fix 11 landed), 4-step flow with "Auto checks + engineer" (polish landed), Today / With Skill Monster contrast, the four sponsor outcomes, and the rulebook card. |
| Pattern CTA | Yes | "Run this as your pilot use case." "Free 60 days on your repos." is slightly off for data jobs (polish). |
| Pattern expander | Yes | "▶ For engineers: starter rulebook & check". |
| Starter header framing | Yes | Breadcrumb, "Ready-made starter" pill, a counts line on its own row, a wrong / owner / cost bar with sub-lines, and the pilot CTA first. |
| Starter technical content | Yes | Command, assistant prompt, structure, interview and guard tests. |
| One-click engineer path | Yes | "For engineers: starter setup ↓" goes to #starter-kit. |
| Header nav | Yes | Use cases (active on hub, pattern and starter), Pilot `/pilot/`, Pricing `/pricing/`, IT review `/it-review/`, Get started `/install/`, theme toggle, and the persistent Start free pilot button. There are 0 `href="#"` anywhere (r2 fix 7 landed). |

## Rubric
| # | Criterion | Score | Reason |
|---|---|---|---|
| 1 | Flow intact | 4 | The strip is a compact 6-tile bridge between the loop and the pilot, home is exactly at its cap and otherwise unchanged. The heading and closing line are still clipped ("Where is AI wrong?", "Pilot starters ship week 1."). |
| 2 | Sponsor clarity | 4 | The hub, pattern and starter read in 5 seconds. The home strip's fragments ("60-day refunds", "Use old formula") need a beat to decode, which is the one soft spot. |
| 3 | Use-case to pilot link | 4 | "Pilot this" on every row and card, plus pilot CTAs on the hub hero, pilot strip, pattern and starter. Only the home strip's closing line fails to name the pilot as a sentence. |
| 4 | Migration pattern fit | 4 | A breadcrumbed sibling, the hub flagship, the same framing bar and matching cost phrase, fully anonymised, under its cap. |
| 5 | Starter reframe | 5 | The use-case framing sits above the kit, the pilot CTA comes first, "Fast-start kit · Live in week 1", and the engineer path is one click. |
| 6 | Visual craft + brand | 4 | On-brand and the groups are distinct, with the r2 layout nits fixed. The home strip's row 2 has uneven inner spacing, and the struck mono fragments are small and dense at 1440. |
| 7 | Mobile 390 + dark | 5 | No overflow, no tiny text. The strip is a tidy 2x3 at 390, dark groups are distinct, labelled ledger rows appear at 390, and the starter breadcrumb and meta are fixed. |

## Fixes
None of these block exit. They are in priority order if a round 4 runs or before porting.
1. **#home strip, closing line (rubrics 1, 3):** Replace "Pilot starters ship week 1." with a sentence that names the pilot, for example "Starter included. Live in pilot week 1." (+2 words, paid for by fix 3).
2. **#home strip, heading (rubric 1):** "Where is your AI wrong first?" (+2 words). If the budget can't stretch, keep the current heading and prefer fix 1.
3. **#home strip, tile lines (rubric 2):** Make each struck line read as an AI claim, and pay for it by cutting length elsewhere rather than adding: "Users: 48,200" → "48,200 active users"; "60-day refunds" → "Refunds: 60 days"; "Leave carries over" → "All leave carries over"; "Use old formula" → "Old NVL() rule" (it matches the hub hero's "Old NVL() rule", so the term is introduced consistently). Budget the strip to stay ≤ 35 DOM words, because home is at 350 with zero headroom. One option is dropping the "Sample" pill text in favour of the heading's px-label, but only if a visible Sample label remains in the strip.
4. **#home strip, row 2 spacing (rubric 6):** Either move the agent tile's "AGENT" label inline before the owner (so all tiles share one height), or use `align-items:start` with fixed tile rows, so Security and People don't show an empty band at 1440.
5. **#use-cases, Security row action (consistency):** Use "Starter →" like the other rows. "Open starter →" only differs because the link points at the in-file route.
6. **Home form, AI tools checkboxes (porting):** The live form lists specific assistants. The category scrub (Chat assistant / Coding agent / Workspace AI / Internal model) is fine for this loop, but confirm with the owner before porting the scrub to production, along with the "chat apps", "Model A/B/C" and "Source code" scrubs.
7. **Top HTML comment (accuracy):** It says "home 344". The measured count is 350 (strip 35 + 315). Update it so the next builder knows there is zero headroom.

## Polish
- #pattern CTA sub-line "Free 60 days on your repos." could be "Free for 60 days on your own data jobs." to match the page's subject (pattern has 16 words of headroom).
- #starter: the "6 sections included", "10 plain questions" and "5 seeded checks" cards each show 4 items with no "+2 more" or "+6 more" cue. Add a small "and N more" line so the counts don't look wrong.
- #use-cases hero viz sub-labels "Flagged by staff / Owner approved / Guarded on every model" now read well (r2 polish landed).
- At 390 the strip's struck lines wrap across two lines ("ISO 27001 / certified"). That's legible, but the shorter lines from fix 3 would keep most on one line.
