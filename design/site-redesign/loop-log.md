# skillmonster.ai redesign loop (loop 5, "pilot sign-up") — log

Started 2026-12-03. Method: Gemini 4 Neon builds (ctl agent --model gemini-4-neon, single complete document, last complete doc kept), Opus subagent critiques read-only from CDP screenshots + code, orchestrator runs the harness. Routes #home #pilot #pricing. Shots: 3 routes × (1440 light, 390 light mobile emulation) + home 1440/390 dark + pilot 390 dark = 9. "Before" reference: current site built from skill-monster@240c6c6, before/shots/ (home ~1,800 words, 4,399 px tall at 1440, 7,683 px at 390; 49 text nodes under 12 px at 390).

## Round 1
- Gemini 327 s, one complete document, 73.3 KB. No page overflow, no text under 12 px at 390 (probe).
- Rubric: conversion 4 · business model 4 · pilot value 4 · brevity/visual 3 · craft/brand 3 · honesty 4 · mobile/dark 4. Hard fails 0 (stock-SaaS only just passes: every section is the same boxed-card template). EXIT NOT MET.
- Words (critic, form copy included): #home 354/350 (file comment said 339), #pilot 309/300, #pricing 235/300.
- Main problems: the "loop" is four equal cards, not a loop; the price strip shows no progression; too few CTAs at decision points; form defaults pre-checked; repeated card template; Plex Sans 600 not loaded so bold lead-ins fake-bold; 390 header nav and command chip wrap. 17 fixes in rounds/r1/critique.md.

## Round 2
- Gemini 424 s, one complete document, 82.1 KB. No page overflow, no text under 12 px at 390 (probe).
- Rubric: conversion 4 · business model 5 · pilot value 4 · brevity/visual 4 · craft/brand 4 · honesty 4 · mobile/dark 4. Hard fails 0. **EXIT MET.** Loop stopped.
- Words (critic): #home 307/350, #pilot 235/300, #pricing 206/300. My own count of #home body copy (mock UI, sample report, receipt and form excluded): 302.
- r1 fixes: 16 of 17 landed fully; fix 7 (break the section template) partly (FAQ cards still boxed).
- Orchestrator hotfix after exit (final/screens.html, not re-critiqued, re-shot and checked visually): critic fix 1 (390 timeline nodes detached from the rail: `.tl-item{position:relative}`, node `left:0;top:11px`), fix 5 ("email support next business day", Enterprise "SLA" not "Uptime SLA"), fixes 7/8 (home Day 60 "Decide: activate or walk away", pilot Day 60 "Decide: activate or stop").
- Remaining polish (rounds/r2/critique.md fixes 2, 3, 4, 6, 9, 10 + Polish list): #pilot 1440 hero left column has ~170 px gap above the promises; loop step headings split sentences across H3/body; price-strip arrows render tiny (~8 px); no closing CTA after #pilot FAQs; dark-mode IT ink band barely separates from page; hungry vs chewing mascots hard to tell apart at 44 px; FAQ cards still boxed; small nits (theme toggle focus ring, mock bar wraps at 390, footer mascot alone on its row at 390, long #pricing H1).
- Final files: final/ (screens.html, critique.md = r2 critique, loop-log.md, brief.md, shots/).
