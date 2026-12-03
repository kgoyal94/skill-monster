# skillmonster.ai redesign: brief and rubric (loop 5, "pilot sign-up")

Owner feedback (Kuhuk, 2026-12-03): "Current website is too verbose, not visual enough, and doesn't make the business model / free 60-day trial value clear. Start with what we want the visitor to do (sign up for the enterprise version) and work backwards. OK to add features to make the narrative more convincing."

Live site today: https://skillmonster.ai (source: github.com/kgoyal94/skill-monster, `site/build.mjs`, brand CSS in `site/src/design.css`, mascot sprite in `site/src/sprite.svg`). Read them before designing. The current landing page has ~1,800 words, nine sections, two expanders and a comparison table. It explains; it does not sell.

## The one conversion
**Request a free 60-day pilot** of the paid edition (Team). Everything on the landing page exists to get a sponsor (head of AI, COO, head of data/ops, an AI consultant acting for a client) to that form. Secondary action, visually quieter: "Try the free core" (`npx skill-monster init`) for the engineer who wants to poke at it first.

## Work backwards: what the visitor must believe, in order
Each belief gets ONE section with ONE visual and at most ~25 words of supporting copy.

1. **"This is my problem."** Our AI assistants answer confidently from stale or wrong company knowledge, and every wrong answer repeats to everyone. Visual: a real-looking assistant answer with the wrong line struck by the monster (pending refunds example: $418,920 wrong, $404,660 right).
2. **"This fixes it, and I can picture how."** Visual loop with the four mascot moods: Report ("that's wrong", from chat) → Owner approves → Tested on every model (Claude, GPT, Gemini, your own) → Everyone gets it, with a receipt ("Your fix is live for 38 people, and it works on Claude, GPT and Gemini. The other 5 get it once it passes on their model.").
3. **"The pilot is low-risk and proves it."** A 60-day timeline visual (Day 0 agree criteria and price → Week 1 first skill live from a starter → Weeks 2-6 fixes flow, 30-min weekly check-in → Day 45 pilot report → Day 60 decide). Next to it, a **sample pilot report** card, which is the real output of `skill-monster pilot report`: 5 criteria with target / actual / met (Skills live 3 / 4 ✓; People reached 25 / 41 ✓; Corrections closed 10 / 17 ✓; Median working days to close ≤5 / 2.4 ✓; Every latest release passes on every tested model: yes ✓). Label it "Sample". This report is the proof the sponsor takes to their boss.
4. **"I know what it costs after, and there's no trap."** The business model in one horizontal strip, no table: Community, free forever, open source (Apache-2.0) → Free 60-day pilot of Team → Team €9,000/year up to 100 people → Enterprise from €24,000/year up to 500. Key reassurance lines: "Price agreed on day 0." "Criteria not met? Walk away and keep everything you built." "Licence ends? It keeps running as Community, nothing locked or deleted."
   What the paid edition adds (only these, all real): strict privacy mode (works councils, GDPR); pilot and quarterly reports for leadership; smart sorting of incoming corrections; Microsoft Teams and Slack apps; email support next business day. Enterprise adds SSO, audit log export, EU managed hosting, DPA and security questionnaire, SLA.
5. **"IT and the works council won't block it."** Three compact proof tiles: Runs inside your company (your laptops, repo or server). No new AI vendor (uses the AI tools you already approve). Nothing leaves (no telemetry; licence checked offline). Link: IT review page.
6. **"Signing up is easy."** The pilot request form, ON the landing page (repeated on /pilot/), with 5-6 short fields: name, work email, company, roughly how many people would use it (select: under 25 / 25-100 / 100-500 / 500+), AI tools in use (checkboxes: Claude, ChatGPT, Gemini, Copilot, other), team chat (Teams / Slack / neither), optional "What does your AI get wrong most?" one line. Button: "Request my pilot". Honest helper text: "This opens an email to pilot@skillmonster.ai with your answers filled in. We reply within one working day." (The site is static and has no tracking; there is no server form handler. Do not pretend there is.) Show the form's success state too ("Your email app should have opened. Didn't? Email pilot@skillmonster.ai.").

## Pages to design (one self-contained HTML file, hash routes, compact, target < 110 KB, hard cap 120 KB)
- **#home** the landing page, sections 1-6 above, in that order, plus a slim header and footer. Header: logo, nav (Pilot, Pricing, Starter skills, IT review, Docs/Get started) and a persistent primary button "Start free pilot". Total body copy on #home ≤ 350 words (headings + body + captions, excluding the form field labels and the mock UI content inside visuals). Count it and print the count in an HTML comment at the top.
- **#pilot** the pilot page: hero with the form above the fold on desktop (form right, 3 bullet promises left), the timeline, the sample report, "What we need from you" (a sponsor, one owner per skill, 30 min a week), 3 short FAQs (What does it cost after? What if we stop? Does anything leave our company?). ≤ 300 words.
- **#pricing** the pricing page: three tier columns (Team featured), the "pilot first" strip above them, add-ons as two compact rows (Onboarding sprint €6,000 fixed: two weeks, three skills from your real documents, curators trained; Partner licence free for consultants). ≤ 300 words. Note "Prices exclude VAT. Some paid features are still being built: ask what's ready today before you sign, and pay only for what's in your order form." must stay, small.

## Brand (keep it; this is a re-layout and re-write, not a rebrand)
- Tagline "Wrong answers have a natural predator." Value prop headline: "Your AI is confidently wrong about your company. Skill Monster fixes it." (may be tightened, meaning kept).
- 12x12 one-eyed pixel mascot from `site/src/sprite.svg` (moods hungry, chewing, guarding, full, sick); use the symbols as-is via `<use href="#...">`. The mascot is the visual connector through the loop; one joke per screen max.
- Palette: ink #16140F, paper #F4EFE3, Monster lime #C6F432 (primary action + highlight), Bite #FF5A36 (wrong/error only). Fonts: Bricolage Grotesque (display), IBM Plex Sans (body), IBM Plex Mono (versions, commands), Silkscreen (tiny pixel labels only). Reuse tokens and class names from `site/src/design.css` where they fit (brutal-btn, px-label, m-tile, web-band...) so the result can be ported into the real site.
- Voice: playful on onboarding and success, dead serious on privacy, price, IT. Plain words, short sentences, no em-dashes.

## Hard fails (any one fails the round)
- No gradients, gradient text, glassmorphism, glow. No emoji. No stock-SaaS look (soft-shadow rounded card grids, pills everywhere, nested cards, centered-everything hero with blurry blob).
- No marketing filler ("Supercharge", "Seamless", "Unlock", "AI-powered", "revolutionize", "game-changer").
- No invented proof: no customer logos, no testimonials, no "trusted by", no fake stats or ROI numbers, no SOC 2 / ISO claims. Do not name any customer. External stats only if they come from the current site with their source link.
- No paid feature not listed above. No hosted SaaS sign-up/login. Form must not claim to submit to a server.
- No vendor branding as chrome (model names as plain text are fine).
- Page-level horizontal scroll at 390 px, or text under 12 px on mobile.

## Rubric (Opus critic, 1-5 each)
1. **Conversion focus**: within 10 seconds at 1440 a sponsor knows what this is and that the next step is a free pilot; the CTA is visible in the first viewport and repeated at decision points; the form is short and believable.
2. **Business model clarity**: without visiting #pricing, the visitor can say: core free and open source, pilot free for 60 days, then Team €9k/yr (or Enterprise), price fixed on day 0, keep everything if you walk.
3. **Pilot value**: what I get in 60 days, what I commit, what the report shows, what happens at day 60.
4. **Brevity and visual storytelling**: word caps met; each section is carried by a visual, not a paragraph; nothing explains twice.
5. **Visual craft and brand fidelity**: not vibe-coded, feels like the existing brand, crafted details (alignment, rhythm, states).
6. **Honesty and accuracy**: prices, features, privacy and pilot terms match this brief exactly; nothing invented.
7. **Mobile (390) and dark mode**: stacks cleanly, form usable with thumbs, timeline and report readable, no sideways scroll, dark mode coherent.

Exit: every score >= 4 and zero hard fails. Max 5 rounds. Critique each round from real screenshots (1440 light, 390 light, #home 1440 dark and 390 dark) plus the code.
