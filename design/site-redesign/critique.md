# Critique, round 2

Inputs reviewed: brief.md, critic_instructions.md, rounds/r1/critique.md, rounds/r2/screens.html (82,096 bytes = 80.2 KB, under the 110 KB target), shots_log.txt and all 9 screenshots in rounds/r2/shots. I viewed each screenshot whole and in 1440x1400 / 390x1300 ImageMagick crops (made in my scratch dir). I also checked claims against skill-monster/site/build.mjs.

## Verdict
EXIT MET. Zero hard fails and every rubric score is 4 or higher. Of the 17 round-1 fixes, 16 landed in full and 1 partly (fix 7). There is one new rendering bug: the timeline nodes at 390 sit outside the card and are detached from the rail (Fix 1). It does not block exit, but fix it before porting.

## Hard fails
| Check | Result | Evidence |
|---|---|---|
| Gradients / glass / glow | PASS | No `gradient` or `backdrop-filter`. Every `box-shadow` and `drop-shadow` is a zero-blur hard offset (`4px 4px 0`, `5px 5px 0`, `6px 6px 0`). |
| Emoji | PASS | The only non-ASCII symbol is the U+2713 check mark, which is a text dingbat, not an emoji. There are no em-dashes. |
| Stock-SaaS look | PASS | Brutal borders, hard shadows, Silkscreen labels, bite corners, an ink IT band and the real sprite. The only boxed card row left is the #pilot FAQ, and it is acceptable. |
| Marketing filler | PASS | None of supercharge/seamless/unlock/AI-powered/revolutionize/game-changer appears. |
| Invented proof | PASS | No logos, testimonials, "trusted by", SOC or ISO. The hero mock is captioned "Sample." and the report is tagged SAMPLE. "Two-page agreement", "Most companies", "Counts only" and "Sandbox, reseller margin" all come from the live build.mjs. |
| Paid feature not in brief / hosted sign-up / server submit | PASS | Team and Enterprise lists match the brief. There is no login. The form builds `mailto:pilot@skillmonster.ai?subject=…&body=…` and sets `location.href`. There is no fetch, XHR, sendBeacon or `action=`. The helper text and success text match the brief verbatim. |
| Vendor branding as chrome | PASS | Model and chat names appear as plain text and in plain chips only. |
| 390 sideways scroll / text < 12 px | PASS | shots_log shows scrollWidth=390 on every 390 shot, with no OVERFLOW, TINYTEXT or WIDE flags. The smallest CSS font-size is 12px. |

## Word counts
Method: a Python script slices each `<div data-page>` block. It strips comments, `<svg>`, tags and the duplicated `rep-mob-vals` spans. It removes the mock UI blocks (`.mock-frame` hero assistant, `.report-card`, `.receipt-box`) by div-depth matching. It counts tokens that contain a letter, digit or €. Then it adds the non-label form copy, which is mounted from the `<template>`: the "Request my pilot" button plus the helper sentence, 20 words. Field labels and the review-only preview are excluded.

| Page | Count | Cap | Status |
|---|---|---|---|
| #home | 287 + 20 form = **307** (333 if the 26-word receipt quote is counted as copy) | 350 | OK. Matches the self-reported `<!-- home words: 308 -->`. |
| #pilot | 215 + 20 form = **235** (report card excluded) | 300 | OK |
| #pricing | **206** | 300 | OK |

## Section checklist
| Part | Present & right? | Missing / wrong vs brief |
|---|---|---|
| Header | Yes | Logo, the 5 nav items and a sticky "Start free pilot". At 390 it is now one row: logo, theme icon, menu button and CTA. |
| Home 1 Problem | Yes | Tagline pill, headline verbatim, CTA and the free-core command on one line. The mock now labels "v1.9.1 · stale" in Bite and "v1.9.2 · signed fix" in lime, and the arithmetic holds (418,920 − 14,260 = 404,660). |
| Home 2 Fix loop | Yes | A connected rail with arrowheads, four moods and a dashed return arrow labelled "Next wrong answer". The receipt line is verbatim, with model chips and "5 waiting". The step copy is split mid-sentence between H3 and body ("Tested on" / "Claude, GPT…", "Everyone gets" / "a signed fix…"). Hungry and chewing read almost the same at 44 px. |
| Home 3 Pilot | Yes | The timeline and report are now the same height, and a connector runs from Day 45 to the report. All 5 criteria match the brief. "Your side: a sponsor, one owner per skill, 30 min/week" sits next to a CTA. |
| Home 4 Business model | Yes | Community, then Pilot, then Team, then Enterprise, with arrows and the cues "Start here / 60 days / If met / Scale". Prices are correct and the three reassurance lines are verbatim, followed by a CTA and "Full pricing". The arrow glyphs are tiny at 1440. |
| Home 5 IT | Yes | An ink band with the guarding mascot, three facts and the IT review link. In dark mode the band is barely distinct from the page background. |
| Home 6 Form | Yes | All fields, no defaults ("Choose…", unchecked boxes), honest helper text, the success state and the review-only preview. |
| Footer | Yes | Links, "Open-source core (Apache-2.0) · No cookies or tracking" and the mascot. |
| Pilot hero | Yes | At 1440 the form is on the right, above the fold. At 390 the form starts at about 275 px. The chewing mascot is the page's mascot moment. Display-800 lead-ins render bold. At 1440 there is a dead gap of about 170 px between the lead and the promises in the left column. |
| Pilot timeline + report | Yes | Sub-lines are short. Day 60 reads "Decide: activate or walk away". |
| Pilot "What we need from you" | Yes | Sponsor, skill owners and 30 min a week, as a ruled 3-column row with no boxes. |
| Pilot FAQs (3) | Yes | Correct. FAQ 3 no longer repeats the IT tiles. The page has no CTA after the FAQs. |
| Pricing pilot-first strip | Yes | Above the tiers, with a CTA. |
| Pricing tiers | Yes | Team is featured and carries the mascot. Lines match the brief. Enterprise says "Uptime SLA", where the brief says "SLA". |
| Pricing add-ons | Yes | Two compact rows, correct. |
| Pricing VAT note | Yes | Verbatim. Small, muted and at about 70ch. |

## Rubric
| # | Criterion | Score | Reason |
|---|---|---|---|
| 1 | Conversion focus | 4 | One CTA label everywhere. The CTA is in the first viewport, after the report, after pricing and in the form. The form is short, honest and unbiased. The #pilot page ends on FAQs with no closing CTA. |
| 2 | Business model clarity | 5 | The home strip reads as a sequence: free core, then free pilot, then Team if criteria are met, then Enterprise. Prices and the three no-trap lines sit next to it. You don't need #pricing. |
| 3 | Pilot value | 4 | Timeline, sample report, what you commit (now on home too) and the day-60 decision are all there. On #home the Day 60 row is a bare "Decide". |
| 4 | Brevity + visual storytelling | 4 | All caps are met with margin. Every home section is carried by a visual: mock, loop rail, timeline plus report, progression strip, ink band, form. The walk-away line still appears 3 times on #pilot (promise, Day 60, FAQ 2). |
| 5 | Visual craft + brand fidelity | 4 | Clearly the live brand, with real crafted details: bite corners, the loop return arrow, the Day-45 connector, the ink IT band and varied rhythm. Held back by the 390 timeline node bug, the #pilot hero gap, split-sentence loop headings and tiny progression arrows. |
| 6 | Honesty + accuracy | 4 | Prices, terms and features match. The form is honest. Two small wording drifts: "next-day email support" should say next business day, and "Uptime SLA" should say "SLA". |
| 7 | Mobile 390 + dark | 4 | One-row header, form above the fold on #pilot, readable report rows, no overflow, no tiny text, coherent dark mode. The timeline nodes hang outside the card on the left edge, detached from the rail, in both light and dark. |

## Fixes
1. **Rendering bug: 390 timeline nodes (home 3 and #pilot, rubric 5, 7).** Under the mobile media query, `.tl-node{position:absolute;left:-22px}` resolves against an ancestor outside `.tl-item`, so the squares sit on the card's left border, about 20 px left of the rail drawn by `.timeline::before{left:19px}`. Fix: add `.tl-item{position:relative}` and set the node to `left:-1px` (or whatever puts its centre on x = 19px of `.timeline`), so each node sits on the rail inside the card.
2. **#pilot 1440 hero gap (rubric 5).** The left column has about 170 px of empty paper between the lead and the promise list, because the grid stretches to the form's height. Put the promise list directly under the lead (`align-content:start`, or put the promises in the same grid cell as the head). Optionally anchor the bottom of the column with the "Try free core" command chip.
3. **Home 2 loop step copy (rubric 5).** Stop splitting sentences across the H3 and the body. Use complete short headings: "Flag it from chat." / "Owner approves." / "Tested on every model." / "Everyone gets the fix." Under each, put one full line: "Personal data stripped." / "Adds a guard test." / "Claude, GPT, Gemini, yours." / "Signed release and a receipt." Keep the word count about the same.
4. **Home 4 progression arrows (rubric 5).** The "→" glyphs render at about 8 px and are nearly invisible. Draw them like the loop rail: a 2px ink line with a pixel arrowhead, about 20 px wide. Or bump the glyph to 22px in `--text`.
5. **Accuracy wording (rubric 6).** In home `.paid-spec`, change "next-day email support" to "email support next business day". On #pricing Enterprise, change "Uptime SLA" to "SLA", as the brief says.
6. **#pilot closing CTA (rubric 1).** After the three FAQs, add a single `brutal-btn` "Start free pilot" that scrolls back to the hero form, or a one-line ink strip with that button.
7. **Home 3 Day 60 row (rubric 3).** Use "Decide: activate or walk away", as on #pilot, so the home page says what happens at day 60.
8. **#pilot repetition (rubric 4).** "Walk away and keep everything" appears in the hero promise, on the Day 60 row and in FAQ 2. Keep it in the promise and FAQ, and make the Day 60 row "Decide: activate or stop".
9. **Dark-mode IT band (rubric 7).** In dark mode `.web-band-ink` is nearly the same colour as the page. Give it a 2px lime top border, or lift the surrounding bands to `--paper-2`-dark, so the band still reads as a deliberate dark slab.
10. **Loop mood legibility (rubric 5).** At 44 px, hungry and chewing are nearly identical. Render the mascots at 56 px and drop the black tile behind them on the rail, as r1 fix 2 asked, so the mood change reads.

Round-1 fix status: 1 landed (word caps met). 2 landed (rail, arrows, return path, vertical at 390), though the mascots are still in tiles. 3 landed (arrows tiny, see Fix 4). 4 landed (one label, CTAs at both decision points). 5 landed. 6 landed at 1440, with a new mobile node bug (Fix 1). 7 partly landed: three kickers on home, bite corners added and the IT band varied, but FAQ cards are still boxed. 8 landed. 9 landed (display 800 lead-ins). 10 landed. 11 landed. 12 landed. 13 landed. 14 landed. 15 landed. 16 landed. 17 landed. No regressions apart from Fix 1.

## Polish
- Theme toggle at 390 is icon-only. Fine, but give it a visible focus ring.
- The hero mock bar text "ASSISTANT · metric-definitions" wraps at 390. Shorten it to "ASSISTANT" on mobile.
- The footer mascot at 390 sits alone on its own row. Inline it with the tagline line.
- #pricing hero H1 is long at 1440 (one 1,100 px line). Consider `max-width:18ch`.
- "Before: repeated to 38 people" in the mock footer could read "Before: wrong for 38 people" for clarity.
