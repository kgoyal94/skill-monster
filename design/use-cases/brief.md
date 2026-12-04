# skillmonster.ai loop 6: use cases (fold the migration pattern and the starters into the pilot story)

Owner asks (Kuhuk, 2026-12-03): "Figure out how to integrate this [the AI-run data migration pattern page] into the marketing narrative on the site without disrupting the flow. Can potentially revisit 'starters' framing as well." Earlier: "Needs to be understandable to executive sponsor, not just IC engineer." The site's single goal stays: get a sponsor to request the free 60-day pilot.

Read first (this branch, built from main after loop 5 was ported):
- `site/src/v5/home.html`, `pilot.html`, `pricing.html`, `form.html`, `site/src/v5.css`, `site/src/sprite.svg`, `site/build.mjs` (starter pages, layout).
- The migration pattern page: `git show origin/claude/project-thread-rl80dy:site/src/v5/pattern-migration.html` and the `cs-*` rules that branch adds to `site/src/v5.css`. It is anonymized from a confidential employer deck: never add a company, system, product or person name, and never add real numbers (all numbers illustrative).
- Live: https://skillmonster.ai (home, /pilot/, /pricing/, /starters/).

## The problem
1. "Starter skills" is a top-nav item framed for the engineer who installs ("EGGS · READY TO HATCH", "Start from a real structure, not a blank file", `skill-monster new` commands on every card). A sponsor doesn't know what a starter is or why they should care.
2. The migration pattern is the strongest proof that this matters beyond chat answers (AI agents doing real work from a rulebook), but it is an orphan page with no way in.
3. The home page is tight (6 beats, ~300 words, form at the end). Do not add a beat that explains; anything new must move the visitor toward the pilot.

## The idea: one "Use cases" layer, two kinds
Replace the "Starter skills" nav item with **Use cases** (`/use-cases/`). A use case = a place where your company's AI is confidently wrong today, who owns the truth, and what a fix is worth. Two kinds:
- **Answers people ask** (assistants answering staff and customers): Metric and data definitions (product analytics + data warehouse starters), Customer support answers, Pricing and packaging, Security questionnaire answers, People policies.
- **Work AI agents do** (agents following a rulebook): Engineering house rules (coding agents), AI-run data migration (the pattern page).
"Starter" stops being a headline concept and becomes the honest answer to "how fast can we start?": each use case ships with a ready-made starter, so the pilot's first skill is live in week 1. The starter detail pages (/starters/<id>/) remain, for the skill owner and engineers, linked from each use case.

Wrong-answer lines to use on tiles (illustrative, one each, short, struck by the monster):
- Metrics: "Active users: 48,200" (counts test accounts). Owner: data team.
- Support: "Refunds are allowed for 60 days." (it's 30). Owner: support ops.
- Pricing: "Pro is $49 a seat." (retired last quarter). Owner: RevOps.
- Security: "Yes, we hold ISO 27001." (in progress). Owner: security / GRC.
- People: "Unused leave carries over in full." (5 days max). Owner: people ops.
- Engineering: "Use the v1 payments client." (deprecated). Owner: platform team.
- Migration: "Translate NVL() the old way." (broke month-end totals). Owner: migration lead.
Feel free to tighten. Every number is made up and labelled "Sample" or "Illustrative" once per visual.

## Routes to design (one self-contained HTML file, hash routes, reuse v5.css tokens/classes so it ports; target < 110 KB, hard cap 120 KB)
1. **#home** = the current home, unchanged except ONE new compact strip between beat 2 (how a wrong answer gets eaten) and beat 3 (the 60-day pilot). Purpose: bridge "I get the loop" to "where would we start?". Heading in the spirit of "Where is your AI wrong first?"; 6 small tiles (one per use case above, migration optional as the 7th or merged into a "Work AI agents do" tile); each tile = kind label + the struck wrong line + owner, no paragraph. One closing line ties it to the pilot ("Each one ships with a ready-made starter. Your first is live in week 1.") and links "All use cases →". Max 45 new words. The home total stays ≤ 350 words (print the count in an HTML comment). Nothing else on home changes except the Week 1 timeline row may say "First use case live" instead of "from a starter".
2. **#use-cases** the hub (≤ 250 words). Hero: sponsor-first heading (e.g. "Where your AI is confidently wrong today."), one line, pilot CTA. Then the two kinds as two visual groups (not one uniform card grid). Each use case: wrong line, who owns the truth, what it costs when wrong (one short phrase, e.g. "lost renewals", "failed audit", "rework after cutover"), "Ready-made starter" stamp, link to detail (starter page or pattern page). The migration item should look as strong as the others; it's the one example that shows agents, not chat. Close with the pilot strip: pick one or two use cases for the pilot, 60 days, free, criteria agreed day 0, and the CTA.
3. **#pattern** the migration page re-skinned as a use-case detail: breadcrumb "Use cases / Work AI agents do", keep its content and exec-first order (it's already approved in substance), make it visually consistent with the hub, end with "Run this as your pilot use case" + CTA. Keep the engineers' expander. ≤ 220 words outside the expander.
4. **#starter** one starter detail page header only (use Security questionnaire answers): show how a starter page now opens with its use-case framing (wrong line, owner, cost) above the existing technical content (sections, interview, seeded tests, `skill-monster new` command). Just the top ~1.5 screens.

Header nav (all routes): Use cases, Pilot, Pricing, IT review, Get started + persistent "Start free pilot" button.

## Keep
Brand, voice, palette, fonts, mascot, hard fails and the mobile/dark rules from loop 5's brief (design/site-redesign/brief.md on the main branch history, or /pilot/ and home as built). Prices only via existing copy (USD: Team $10,000/yr, Enterprise from $25,000/yr). No customer names, no logos, no testimonials, no invented proof, no real stats. No em-dashes.

## Rubric (Opus critic, 1-5)
1. **Flow intact**: home still reads as one path to the pilot; the strip is a bridge, not a detour; word cap met.
2. **Sponsor clarity**: an exec with no idea what a "skill" or "starter" is understands each use case in 5 seconds.
3. **Use-case to pilot link**: every use-case surface makes "start your pilot with this one" obvious.
4. **Migration pattern fit**: it reads as one of the use cases (and the strongest agent example), not a bolt-on; fully anonymized.
5. **Starter reframe**: starters read as the fast-start kit inside a use case; engineers still find the technical detail in one click.
6. **Visual craft and brand**: not vibe-coded; groups differ visually; no uniform card wall.
7. **Mobile (390) and dark**: no sideways scroll, no text under 12 px, tiles legible.
Exit: every score ≥ 4, zero hard fails. Max 4 rounds.
