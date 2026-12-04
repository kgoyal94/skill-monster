# skillmonster.ai use-cases loop (loop 6) — log

Started 2026-12-03. Brief: design/use-cases/brief.md on branch claude/project-thread-qvs4cl. Method: Gemini 4 Neon builds (ctl agent --model gemini-4-neon, last complete document kept), an Opus subagent critiques read-only from CDP screenshots + code, the orchestrator runs the harness. Routes #home #use-cases #pattern #starter. Shots: 4 routes × (1440 light, 390 light mobile emulation) + #home and #use-cases at 1440/390 dark = 12. Probe: page-level horizontal overflow and text under 12 px at 390. "Before" reference: the current site built locally (home, /starters/, the security questionnaire starter, and the pattern page built from claude/project-thread-rl80dy with config.patterns on). Before, /starters/ and the starter page had 8 text nodes under 12 px at 390 each.

Inputs given to Gemini: brief.md, built home (dist/index.html), v5.css, sprite.svg, pattern-migration.html + its cs-* rules (git show from rl80dy), built security questionnaire starter page.

## Round 1
- Single answer, 423 s, 94 KB. Probe: no overflow, no text under 12 px.
- Rubric: flow 3 · sponsor clarity 3 · use-case→pilot 3 · migration fit 3 · starter reframe 4 · craft/brand 3 · mobile/dark 4. Hard fails 0. EXIT NOT MET. 16 fixes.
- Words (critic): #home 363/350, strip 45/45, #use-cases 219/250, #pattern 249/220.
- Main problems: strip wrong lines cut to fragments, 6 of 9 use-case links were "#", no per-row pilot path, pattern copy trimmed + an overclaim, lost expander marker, unreadable copy button on dark terminal, dark groups merged.
- Harness change after r1: real live paths (/starters/<id>/) instead of "#"; model, vendor and person names removed even where the input pages had them; word counting rule spelled out.

## Round 2
- Single-answer builds were cut off twice (32 KB, 54 KB; each stopped at around 8 min wall time). Switched to a two-part build (shell+CSS+#home, then the three other routes): 80 KB + 22 KB = 103 KB.
- Rubric: flow 3 · sponsor clarity 4 · use-case→pilot 4 · migration fit 4 · starter reframe 5 · craft/brand 4 · mobile/dark 4. Hard fails 0. EXIT NOT MET. 13 fixes.
- Words: #home 354/350 (CSS "Owner:" labels counted), strip 39/45, #use-cases 214/250, #pattern 202/220.
- Main problems: strip had 4 tiles (brief: 6), weak closing line, home over cap; small link/row fixes.

## Round 3
- Part 1 got cut off twice at around 8 min, so I switched to three parts: shell+all CSS (60 KB, 231 s), #home (21 KB, 320 s), other routes (22 KB, 72 s). Stitched 103 KB (101 KB as measured by the critic). Probe: no overflow, no text under 12 px.
- Rubric: flow 4 · sponsor clarity 4 · use-case→pilot 4 · migration fit 4 · starter reframe 5 · craft/brand 4 · mobile/dark 5. Hard fails 0. **EXIT MET.** Loop stopped.
- Words (critic): #home 350/350 (strip 35/45, zero headroom), #use-cases 216/250 (236 with CSS labels at 390), #pattern 204/220.
- Orchestrator edits after exit: top word-count comment corrected to home 350 (critic fix 7); font paths rewritten to ../../../desk-ui/fonts for the repo copy. Nothing else changed.
- Confidentiality sweep on the final HTML: no company, system, product, AI model/vendor or person names (Claude/GPT/Gemini → "every model you use" / "Model A/B/C", Teams/Slack → generic chat wording, persona names → roles). "ISO 27001" and "SOC 2" appear only as the security tile's sample wrong line and a seeded test, as the brief specifies. Every number is either a labelled sample in the existing home visuals, the brief's illustrative wrong lines, the pattern page's illustrative counts, or the live prices ($10,000 / from $25,000 with the approximate €/£ tooltip). No em-dashes.

## Left unfixed (r3 critique fixes 1-6 + polish; none block exit)
1. Strip closing line "Pilot starters ship week 1." could name the pilot ("Starter included. Live in pilot week 1.").
2. Strip heading could be "Where is your AI wrong first?" (home has 0 words of headroom).
3. Some strip wrong lines are still terse ("Use old formula", "60-day refunds"); suggested rewrites in critique.
4. 1440 strip row 2 has uneven tile heights (empty band on Security / People).
5. #use-cases Security row says "Open starter →" while the others say "Starter →".
6. Owner decision before porting: the name scrub on home (model names, Teams/Slack, persona, and the form's AI-tools checkboxes now generic categories) differs from the live home, which names these vendors on purpose.
- Polish: #pattern CTA sub-line wording; #starter cards show 4 of N items with no "and N more" cue; strip lines wrap at 390.
