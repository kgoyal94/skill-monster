#!/usr/bin/env node
// Builds the static skillmonster.ai site into site/dist.
// Starter pages are generated from starters/*/starter.yaml, so the site always shows what the package ships.
// Usage: node site/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import config from './config.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const out = path.join(here, 'dist');
const pkg = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8'));
const VERSION = pkg.version;
const TGZ = `skill-monster-${VERSION}.tgz`;
const sprite = fs.readFileSync(path.join(here, 'src/sprite.svg'), 'utf8').trim();

// ---------- helpers ----------
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const m = (mood, cls, label) =>
  `<svg data-m class="${cls}"${label ? ` role="img" aria-label="${esc(label)}"` : ' aria-hidden="true"'}><use href="#m-${mood}"/></svg>`;
const tile = (mood, cls = 'm-16', extra = 'm-tile-xs') => `<span class="m-tile ${extra}">${m(mood, cls)}</span>`;
const copyBtn = (text, cls = 'brutal-btn btn-sm') =>
  `<button class="${cls}" type="button" data-copy="${esc(text)}"><svg class="ic ic-sm" aria-hidden="true"><use href="#ic-copy"/></svg><span>Copy</span></button>`;

function write(rel, html) {
  const f = path.join(out, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, html);
}

// ---------- install commands (honest about how it installs today) ----------
const isNpm = config.install === 'npm';
const cmd = sub => (isNpm ? `npx skill-monster ${sub}` : `skill-monster ${sub}`);
const installLine = isNpm ? null : `npm install -g ./${TGZ}`;

function installBlock({ sub = 'init', chat, bite = false } = {}) {
  const rows = [];
  if (installLine) rows.push(installLine);
  rows.push(cmd(sub));
  const row = (c) => `<div class="start-term-row"><span class="start-prompt"><span class="t-dim">$</span> <strong>${esc(c)}</strong></span>${copyBtn(c)}</div>`;
  const note = isNpm
    ? `<span>Needs Node 20 or later. No account, no sign-up.</span>`
    : `<span>Not on npm yet. While the repo is private, the package comes as a file (<strong class="t-m">${TGZ}</strong>).</span>`;
  return `<div class="start-term${bite ? ' bite-corner' : ''}">
${rows.map(row).join('\n')}
${chat ? `<div class="start-term-row start-chat"><span class="start-prompt">Or, with the connector added, ask your assistant: <strong>"${esc(chat)}"</strong></span>${copyBtn(chat)}</div>` : ''}
<div class="start-alt">${note}<a class="t-m" href="/install/">How to install →</a></div>
</div>`;
}

// ---------- layout ----------
const NAV = [['/', 'Overview'], ['/starters/', 'Starter skills'], ['/it-review/', 'IT review'], ['/install/', 'Install'], ['/skills/metric-definitions/', 'Public pages']];

function layout({ path: p, title, description, body, note, full = false, active }) {
  const act = active ?? p;
  const nav = NAV.map(([href, label]) => {
    const on = href === '/' ? act === '/' : act.startsWith(href);
    return `<a${on ? ' class="active" aria-current="page"' : ''} href="${href}">${label}</a>`;
  }).join('');
  const source = config.repoPublic
    ? `<a href="${config.repoUrl}">Source on GitHub</a>`
    : `<span class="t-dim">Source opens on GitHub at launch</span>`;
  const fullTitle = p === '/' ? title : `${title} · Skill Monster`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${config.origin}${p}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Skill Monster">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${config.origin}${p}">
<meta name="theme-color" content="#16140F">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/assets/fonts/bricolage-grotesque-800.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/site.css">
<script src="/assets/site.js" defer></script>
</head>
<body>
<a class="skip-link" href="#main">Skip to content</a>
${sprite}
<div class="view-web">
<div class="web-shell">
<header class="web-nav-bar">
<div class="web-nav-in">
<nav class="web-nav-links" aria-label="Site">
<a class="sm-badge" href="/" aria-label="Skill Monster home">${tile('hungry')}<span class="disp">Skill Monster</span></a>
${nav}
</nav>
<div class="web-nav-meta mono"><span>Apache-2.0</span><span>Free</span><span>No sign-up</span></div>
</div>
</header>
<main id="main">
${body}
</main>
<footer class="web-foot">
<div class="web-foot-in">
<div class="web-foot-links">
<a href="/install/">Install</a><a href="/starters/">Starter skills</a><a href="/it-review/">IT review</a>${source}
<span class="mono t-dim">${esc(note ?? 'Apache-2.0 · No cookies or tracking scripts')}</span>
</div>
${full ? `<span class="flex-row">${tile('full')}<span class="px-label t-m">FULL</span></span>` : ''}
</div>
</footer>
</div>
</div>
</body>
</html>
`;
}

// ---------- starters ----------
const startersDir = path.join(repo, 'starters');
const ORDER = ['product-analytics-kb', 'customer-support-answers', 'pricing-and-packaging', 'engineering-house-rules', 'security-questionnaire-answers', 'people-policies', 'data-warehouse-kb'];
const CATEGORY = {
  'product-analytics-kb': 'Featured · Data',
  'customer-support-answers': 'Support & CX',
  'pricing-and-packaging': 'Sales & RevOps',
  'engineering-house-rules': 'Engineering',
  'security-questionnaire-answers': 'Security',
  'people-policies': 'People',
  'data-warehouse-kb': 'Data',
};
const CHAT_NAME = { 'product-analytics-kb': 'product analytics', 'data-warehouse-kb': 'data warehouse' };

const starters = fs.readdirSync(startersDir)
  .filter(n => !n.startsWith('_') && fs.existsSync(path.join(startersDir, n, 'starter.yaml')))
  .map(id => ({ id, ...YAML.parse(fs.readFileSync(path.join(startersDir, id, 'starter.yaml'), 'utf8')) }))
  .sort((a, b) => (ORDER.indexOf(a.id) + 1 || 99) - (ORDER.indexOf(b.id) + 1 || 99));

for (const s of starters) {
  s.category = CATEGORY[s.id] ?? 'Starter';
  s.featured = s.id === 'product-analytics-kb';
  s.chat = `Set up the ${CHAT_NAME[s.id] ?? s.title.toLowerCase()} starter in my folder.`;
  // Labels for {{key}} placeholders: prefer the label a template gives, else the interview question.
  s.labels = {};
  for (const q of s.interview ?? []) s.labels[q.key] = q.question.replace(/\?$/, '');
  for (const sec of s.sections ?? []) for (const [, k, l] of (sec.template ?? '').matchAll(/\{\{(\w+)\|([^}]+)\}\}/g)) s.labels[k] ??= l;
  s.blanks = (s.sections ?? []).reduce((n, sec) => n + ((sec.template ?? '').match(/Not defined yet:/g) ?? []).length, 0);
}

// Turn a template or rubric into readable text: placeholders become visible "your answer" chips.
function fill(s, text) {
  return esc(text)
    .replace(/\{\{(\w+)\|([^}]+)\}\}/g, (_, k, l) => `<span class="fill-chip">${l}</span>`)
    .replace(/\{\{(\w+)\}\}/g, (_, k) => k === 'owner' ? '<span class="fill-chip">the owner</span>' : `<span class="fill-chip">${esc(s.labels[k] ?? k)}</span>`);
}

function starterCard(s) {
  return `<article class="starter-card${s.featured ? ' starter-card-feat' : ''}">
<div class="flex-between"><div><span class="stamp${s.featured ? ' stamp-monster' : ''}">${esc(s.category)}</span><h3><a class="card-link" href="/starters/${s.id}/">${esc(s.title)}</a></h3></div></div>
<div class="xs-txt muted"><strong>For:</strong> ${esc(s.for)}</div>
<p>${esc(s.tagline)}</p>
<div class="mono xs-txt dim">${s.sections.length} sections · ${s.interview.length} questions · ${s.tests.length} seeded tests</div>
<div class="starter-copy-row"><span class="mono xs-txt">${cmd(`new ${s.id}`)}</span><div class="flex-row">${copyBtn(cmd(`new ${s.id}`), 'btn btn-sm')}<a class="btn btn-primary btn-sm" href="/starters/${s.id}/">Inspect →</a></div></div>
</article>`;
}

function testExpectation(s, t) {
  const e = t.expect ?? {};
  if (e.rubric) return fill(s, e.rubric);
  const parts = [];
  const only = x => /^\{\{\w+\}\}$/.test(x);
  if (e.include?.length) parts.push(e.include.map(g => g.every(only)
    ? 'Uses your answer to: ' + g.map(x => fill(s, x)).join(' or ')
    : 'Must say ' + g.map(x => `“${fill(s, x)}”`).join(' or ')).join('. '));
  if (e.exclude?.length) parts.push('Must not say: ' + e.exclude.map(x => `“${fill(s, x)}”`).join(', '));
  return parts.join('. ') || 'Checked against the rule in the skill.';
}

// ---------- pages ----------
// Alternatives and the comparison table (one source for the desktop table and the phone cards).
const ALTS = [
  ["Your AI vendor's built-in projects or instructions", "Works inside one vendor's app. Your company uses more than one model, people on other models get nothing, and nobody can prove the instructions still work after a model update. There's no way for a colleague to report a wrong answer to the owner.", '"Great until someone uses a different assistant. So, Tuesday."'],
  ['A wiki or shared doc (the "AI knowledge base" page)', "The assistant may or may not read it, it can't tell you which version an answer came from, and nobody is told when an answer is wrong. It goes stale quietly.", '"Last edited 14 months ago by someone who left."'],
  ['DIY prompt files in a repo', "Fine for one engineer. Non-engineers can't fix them, there are no tests, no review, and no idea who has the latest version.", '"Works on my machine."'],
  ['One person keeping it all updated by hand', "Doesn't scale past one team, and they don't hear about wrong answers either. There's no record of who changed what, or why.", '"They\'re on PTO."'],
];
// [criterion, short label, vendor, wiki, diy, manual, skill monster, note]; first char of a cell: + ok, ~ warn, x fail
const CMP = [
  ['Works on every model your company uses', 'Models', 'xOne vendor', '~If pasted', '~Manual copy', '~Slowly', '+Checks every model', '(a model that fails waits)'],
  ['Colleagues can report a wrong answer from chat', 'Chat fix', 'xNo', 'xNo', 'xEngineers only', '~Ad-hoc DMs', '+1 message, scrubbed'],
  ['An owner reviews every change', 'Review', 'xNo', '~Sometimes', '+Via PRs', '+Yes', '+Plain diff in Desk'],
  ["The mistake gets a test so it can't come back", 'Test', 'xNo', 'xNo', 'xRarely', 'xNo', '+Guard test on every fix'],
  ['You can see who has the latest version', 'Versions', '~Admin only', 'xUnknown', 'xLocal only', 'xUnknown', '+Rollout per model'],
  ['Runs inside your company with no vendor review', 'No IT review', '~Tied to vendor', '+Existing tool', '+Your repo', '+Internal', '+Runs in your repo'],
];
const stamp = c => ({ '+': '<span class="stamp stamp-ok">✓ ', '~': '<span class="stamp stamp-warn">~ ', x: '<span class="stamp stamp-fail">✗ ' })[c[0]] + c.slice(1) + '</span>';

const STEPS = `<div class="steps-7">
<div class="step-tile"><span class="px-label">01</span><strong>Pick</strong><span>Run <span class="mono">skill-monster new &lt;starter&gt;</span>, or ask your assistant once the connector is added.</span></div>
<div class="step-tile"><span class="px-label">02</span><strong>Interview</strong><span>About ten plain questions. Skip any you don't know yet.</span></div>
<div class="step-tile"><span class="px-label">03</span><strong>Draft with blanks</strong><span>Skipped answers stay visible ("Not defined yet: Active workspace. Ask Priya."). Never invented.</span></div>
<div class="step-tile"><span class="px-label">04</span><strong>Seed tests</strong><span>Five or six guard tests come with the starter, filled in from your answers.</span></div>
<div class="step-tile"><span class="px-label">05</span><strong>Release 0.1.0</strong><span>Signed with your own key. A model only gets a version it passed.</span></div>
<div class="step-tile"><span class="px-label">06</span><strong>Learn</strong><span>Week-one corrections fill the blanks, through the owner, in the Desk.</span></div>
</div>`;

function landing() {
  const body = `
<div class="web-band hero-grid">
<div class="web-in">
<div class="hero-layout">
<div class="bite-wrap">
<div class="hero-panel bite-corner">
<span class="m-tile hero-mob-m">${m('hungry', 'm-48')}</span>
<h1 class="hero-h1">Wrong answers have a <span class="mark-hl">natural predator.</span></h1>
<p class="hero-lead">Skill Monster keeps your team's AI skills correct. People fix wrong answers right in chat. An owner approves. <span class="hide-mob">Every assistant in the company gets the fix, on every model. Free, open source, runs in your own repo, and nothing leaves the company.</span></p>
${installBlock({ sub: 'init', chat: 'Set up Skill Monster in my folder.' })}
<div class="flex-row mt-md">
<a class="brutal-btn brutal-btn-sec" href="/it-review/">Forward this to IT →</a>
<a class="brutal-btn brutal-btn-sec" href="/starters/">Browse starter skills</a>
</div>
<div class="hero-facts">
<span>Apache-2.0</span><span>·</span><span>Free</span><span>·</span><span>No sign-up</span><span>·</span><span>Nothing leaves your company</span>
</div>
</div>
</div>
<div class="hero-mascot-stage">
<div class="hero-mascot-fig">${m('hungry', 'm-220', 'Skill Monster, a one-eyed pixel monster, looking hungry')}</div>
<div class="flex-row">
<span class="px-label px-pill px-pill-monster">HUNGRY</span>
<span class="px-label px-pill px-pill-ink">EATS WRONG ANSWERS</span>
</div>
<div class="mono xs-txt muted">Feed it wrong answers.</div>
</div>
</div>
</div>
</div>

<section class="web-band web-band-alt">
<div class="web-in">
<h2 class="web-sec-h">Your AI is confidently wrong about your company.</h2>
<div class="problem-grid">
<div class="bite-wrap">
<div class="prob-card bite-corner">
<div class="prob-head prob-head-bite"><span>TODAY · UNGUARDED ANSWER</span><span class="mono">NO OWNER · NO TEST</span></div>
<div class="prob-body">
<div class="prob-q">Maya asks: "What is October's running balance for the self-serve tier?"</div>
<div>Through October 28, the self-serve running balance is <strong>$418,920</strong>. <span class="strike-bite">The 31 refunds currently marked pending ($14,260) remain included until settled.</span></div>
<div class="xs-txt muted">Maya fixes it in her own head, copies the right number into her deck, and the assistant tells the next 42 people the same wrong number.</div>
</div>
</div>
</div>
<div class="prob-card">
<div class="prob-head prob-head-monster"><span>WITH SKILL MONSTER · GUARDED</span><span class="mono">metric-definitions 1.9.2</span></div>
<div class="prob-body">
<div class="prob-q">Same question, after Maya says "That's wrong, pending refunds shouldn't count."</div>
<div>Through October 28, the self-serve running balance is <strong>$404,660</strong>. <span class="mark-hl">Pending refunds ($14,260) are excluded as soon as issued.</span></div>
<div class="xs-txt muted">Signed by Priya, the skill's owner · guard test added · checked on Claude, GPT and Gemini.</div>
</div>
</div>
</div>
<p class="prob-cap">Someone on your team knows it's wrong. Today, that knowledge goes nowhere. <span class="muted">(Maya, Priya and their numbers are an example.)</span></p>
</div>
</section>

<section class="web-band">
<div class="web-in">
<h2 class="web-sec-h">Things that tried to fix this before.</h2>
<p class="web-sec-lead">Teams try four things before Skill Monster. Each solves part of the problem and breaks the rest.</p>
<div class="alt-grid">
${ALTS.map((a, i) => `<div class="alt-card">
<h3>${a[0]}</h3>
<p>${a[1]}</p>
<div class="alt-punch">${a[2]}</div>
<div class="alt-mob-crit crit-grid">${CMP.map(r => `<div class="crit-item"><span>${r[1]}</span>${stamp(r[2 + i])}</div>`).join('')}</div>
</div>`).join('\n')}
<div class="sm-mob-card"><div class="flex-between"><span class="sm-badge">${tile('guarding', 'm-16-g')}<strong>Skill Monster</strong></span><span class="px-label px-pill px-pill-monster">ALL 6 MET</span></div><div class="crit-grid">${CMP.map(r => `<div class="crit-item"><span>${r[1]}</span>${stamp(r[6])}</div>`).join('')}</div></div>
</div>

<div class="cmp-desk">
<div class="table-box-brutal">
<table class="cmp-col-table">
<thead>
<tr>
<th class="col-crit">What your team needs</th>
<th>Vendor projects</th>
<th>Wiki / shared doc</th>
<th>DIY repo files</th>
<th>Manual keeper</th>
<th class="col-sm"><span class="flex-row">${m('guarding', 'm-16-g')}<span>Skill Monster</span></span></th>
</tr>
</thead>
<tbody>
${CMP.map(r => `<tr><td class="col-crit">${r[0]}</td>${r.slice(2, 6).map(c => `<td>${stamp(c)}</td>`).join('')}<td class="col-sm">${stamp(r[6])}${r[7] ? `<div class="xs-txt muted">${r[7]}</div>` : ''}</td></tr>`).join('\n')}
</tbody>
</table>
</div>
</div>
</div>
</section>

<section class="web-band web-band-alt">
<div class="web-in">
<h2 class="web-sec-h">How a wrong answer gets eaten.</h2>
<div class="beats-strip">
<div class="beat-panel">
<div class="beat-mascot"><span class="m-tile">${m('hungry', 'm-48')}</span><span class="px-label px-pill px-pill-ink">HUNGRY</span></div>
<h3>Report</h3>
<p>Maya tells her AI assistant an answer is wrong. Skill Monster scrubs names, keys and amounts, shows her exactly what will be sent, and files <span class="mono">COR-208</span> for the skill's owner.</p>
<div class="beat-travel"><span class="strike-bite">Pending refunds remain included</span></div>
</div>
<div class="beat-panel">
<div class="beat-mascot"><span class="m-tile">${m('chewing', 'm-48')}</span><span class="px-label px-pill px-pill-ink">CHEWING</span></div>
<h3>Review</h3>
<p>Priya opens the Desk on her laptop, reads the plain diff, changes the rule and adds a guard test so the mistake can't come back.</p>
<div class="beat-travel"><span class="mark-hl">Pending refunds excluded when issued</span></div>
</div>
<div class="beat-panel">
<div class="beat-mascot"><span class="m-tile">${m('guarding', 'm-48-g')}</span><span class="px-label px-pill px-pill-ink">GUARDING</span></div>
<h3>Guard</h3>
<p>Every guard test runs on every model the team uses, with your own keys. A model that fails stays on the last version it passed.</p>
<div class="beat-travel mono">3/4 pass · Llama held on 1.9.1</div>
</div>
<div class="beat-panel beat-panel-rcpt">
<div class="beat-mascot"><span class="m-tile">${m('full', 'm-48')}</span><span class="px-label px-pill px-pill-monster">FULL</span></div>
<h3>Receipt</h3>
<div class="beat-quote bite-corner-sm">
<span class="px-label">COR-208 · 1.9.2</span>
"Your fix to the running balance rule is live for 38 people, and it works on Claude, GPT and Gemini. The other 5 get it once it passes on their model."
</div>
</div>
</div>
</div>
</section>

<section class="web-band">
<div class="web-in">
<div class="flex-between">
<div>
<div class="flex-row">${tile('egg', 'm-20')}<span class="px-label px-pill px-pill-monster">EGGS</span></div>
<h2 class="web-sec-h mt-sm">Don't start from an empty folder.</h2>
<p class="web-sec-lead">Pick a starter skill, answer a few plain questions, and get a signed <span class="mono">0.1.0</span> with visible blanks and seeded guard tests.</p>
</div>
<a class="brutal-btn" href="/starters/">All ${starters.length} starters →</a>
</div>
<div class="starter-grid">
${starters.slice(0, 3).map(starterCard).join('\n')}
</div>
<div class="mt-md sm-txt">Every starter runs on the same knowledge base builder. Your knowledge can stay in Git, a folder, Notion or Airtable. <a href="/starters/">See all ${starters.length} starters →</a></div>
</div>
</section>

<section class="web-band web-band-alt">
<div class="web-in">
<h2 class="web-sec-h">What it looks like in a terminal.</h2>
<p class="web-sec-lead">Guard tests run on every model you list in <span class="mono">skill-monster.yaml</span>, with keys from your own environment.</p>
<div class="term-frame">
<div class="term-bar"><span class="term-dots"><i></i><i></i><i></i></span><span>~/analytics-skills</span><span>local</span></div>
<div class="term-body"><pre class="term-pre"><span class="t-dim">$</span> <span class="t-hi">skill-monster test</span>
<span class="t-dim">MODEL    STATUS       TESTS   RELEASE</span>
Claude   <span class="t-m">✓ GUARDING</span>   5 / 5   0.1.0
GPT      <span class="t-m">✓ GUARDING</span>   5 / 5   0.1.0
Gemini   <span class="t-b">✗ SICK</span>       4 / 5   held · test-02

<span class="t-dim">Gemini stays on the last version it passed. Nothing was sent anywhere else.</span></pre></div>
</div>
</div>
</section>

<section class="web-band">
<div class="web-in">
<h2 class="web-sec-h">Stays in your company.</h2>
<p class="web-sec-lead">No hosted cloud, no sign-up, no model of our own. Forward the IT review page straight to security.</p>
<div class="manual-spec">
<div class="spec-grid">
<div class="spec-item">
<span class="spec-num">01 · STORAGE</span>
<strong>Uses the store you already have</strong>
<p>Knowledge stays in Git, a folder, Notion or Airtable. Corrections, guard tests and signed releases live as plain files in your own repo or folder.</p>
</div>
<div class="spec-item">
<span class="spec-num">02 · MODELS &amp; KEYS</span>
<strong>Uses your own assistants and keys</strong>
<p>Teammates keep the assistants your company already approves. Keys are read from environment variables and never written to disk.</p>
</div>
<div class="spec-item">
<span class="spec-num">03 · TELEMETRY</span>
<strong>Sends nothing out</strong>
<p>There's no telemetry. The optional monthly count is off by default, and version ${esc(VERSION)} sends nothing even when it's on.</p>
</div>
</div>
<div class="spec-payload-row">
<div class="stack-sm">
<span class="spec-num">EVERY NETWORK CALL IT CAN MAKE</span>
<div class="sm-txt muted">Your model providers, with your keys. Notion or Airtable, only if you pick them as the store. A chat webhook, only when you post the digest. That's the complete list.</div>
</div>
<div><a class="brutal-btn brutal-btn-sec" href="/it-review/">Read "Does this need an IT review?" →</a></div>
</div>
</div>
</div>
</section>

<section class="web-band web-band-alt">
<div class="web-in">
<div class="spread-box">
<div>
<h2 class="web-sec-h">Fixed something? Your team will hear about it.</h2>
<p class="web-sec-lead no-m">When a fix ships, the person who reported it gets a receipt they'll actually want to paste into team chat, with a line for the next team to set up their own.</p>
<div class="mt-md"><a class="brutal-btn" href="/install/">Set up your own →</a></div>
</div>
<div class="spread-preview">
<div class="tc-msg">
<span class="avatar" aria-hidden="true">M</span>
<div class="tc-msg-body">
<div class="tc-author"><strong>Maya</strong><span class="tc-time">Thursday · 9:18 AM · #growth</span></div>
<div class="sm-txt">Fixed the running balance bug in analytics on Monday. Just got this back:</div>
<div class="tc-attach bite-corner-sm">
<div class="flex-between">
<span class="sm-badge">${tile('full')}<span class="px-label">SKILL MONSTER · RECEIPT</span></span>
<span class="mono xs-txt dim">1.9.2</span>
</div>
<div class="sm-txt"><strong>Your fix to the running balance rule is live for 38 people, and it works on Claude, GPT and Gemini. The other 5 get it once it passes on their model.</strong></div>
<div class="xs-txt muted">The monster ate the old rule. It won't grow back.</div>
</div>
</div>
</div>
</div>
</div>
</div>
</section>`;
  return layout({ path: '/', title: 'Skill Monster · Wrong answers have a natural predator', description: 'Free, open-source governance for your team\'s AI skills. People fix wrong answers in chat, an owner approves, and every assistant gets the fix on every model. Runs in your own repo.', body, full: true });
}

function itReview() {
  const src = config.repoPublic
    ? `<a href="${esc(config.repoUrl)}">${esc(config.repoUrl.replace(/^https:\/\//, ''))}</a>, and the published package is <a href="https://www.npmjs.com/package/skill-monster">skill-monster on npm</a>`
    : 'Shared with you as a packed file while the repo is private';
  const body = `
<section class="web-band">
<div class="web-in stack-md">
<div class="web-title-rule">
<span class="px-label px-pill">FOR IT AND SECURITY</span>
<h1 class="brand-h1">Does this need an IT review?</h1>
<p class="brand-lead">Probably not a long one. Skill Monster is a free, open-source command-line tool, like <span class="mono">git</span>. It runs on your own computer, has no account and no server, and sends nothing to us. Everything a reviewer needs is on this page.</p>
</div>

<div class="it-sec">
<h2 class="web-sec-h">The short version</h2>
<dl class="it-facts">
<div><dt>What it is</dt><dd>A Node.js command-line tool plus a small web page that opens on your own computer. It keeps your team's AI skills as plain files and tests them before release.</dd></div>
<div><dt>Where it runs</dt><dd>On your laptop. Teams can also run it in their own CI or on a server they host.</dd></div>
<div><dt>What it sends to us</dt><dd><strong>Nothing.</strong> No telemetry, no analytics, no sign-up. There's no Skill Monster server for it to talk to.</dd></div>
<div><dt>What leaves your computer</dt><dd><strong>Nothing by default.</strong> Only the connections you switch on, listed below, and each one goes to a service you already use.</dd></div>
<div><dt>Credentials it needs</dt><dd><strong>None to install or run.</strong> Model API keys are optional. Without them, tests can run through an assistant you're already signed in to, or you paste the prompts into your approved assistant yourself. Keys are read from environment variables and never saved.</dd></div>
<div><dt>Where your data lives</dt><dd>As plain files in your own folder or repo, which you can read, review and delete with the tools you already have.</dd></div>
<div><dt>Licence and cost</dt><dd>Apache-2.0. Free, with no licence key.</dd></div>
<div><dt>Source code</dt><dd>${src}. It has three dependencies: <span class="mono">@modelcontextprotocol/sdk</span>, <span class="mono">yaml</span> and <span class="mono">zod</span>.</dd></div>
<div><dt>Certifications</dt><dd>No SOC 2, because there's no hosted service to certify.</dd></div>
</dl>
</div>

<div class="it-sec">
<h2 class="web-sec-h">What can leave your computer, and when</h2>
<p class="web-sec-lead">Each of these is off until someone sets it up. Nothing else makes a network call.</p>
<div class="table-box-brutal">
<table class="resp-table">
<thead><tr><th>Only if you</th><th>It connects to</th><th>Using</th></tr></thead>
<tbody>
<tr><td data-label="Only if you"><strong>Test skills with model API keys</strong></td><td data-label="It connects to">The model providers you list, such as Anthropic, OpenAI or Google</td><td data-label="Using">Your own API keys</td></tr>
<tr><td data-label="Only if you"><strong>Test skills through an assistant you already use</strong></td><td data-label="It connects to">Nothing itself. It hands the prompt to that program, for example Claude Code, which works as it always does</td><td data-label="Using">The login you already have</td></tr>
<tr><td data-label="Only if you"><strong>Keep skills in Notion, Airtable or Confluence</strong></td><td data-label="It connects to">Your own workspace</td><td data-label="Using">Your own access token</td></tr>
<tr><td data-label="Only if you"><strong>Post a digest to team chat</strong></td><td data-label="It connects to">The webhook address you give it</td><td data-label="Using">That webhook</td></tr>
<tr><td data-label="Only if you"><strong>Run the Slack app</strong></td><td data-label="It connects to">Slack, outbound only. No public address or firewall change</td><td data-label="Using">An app you create in your own Slack workspace</td></tr>
</tbody>
</table>
</div>
<p class="sm-txt muted mt-sm">Installing it downloads the package from npm, like any other npm package. The Desk has a usage-count switch that's off by default, and version ${esc(VERSION)} sends nothing even when it's on.</p>
</div>

<div class="it-sec">
<h2 class="web-sec-h">Built-in safeguards</h2>
<div class="spec-grid it-grid">
<div class="spec-item">
<span class="spec-num">PRIVACY</span>
<strong>Sensitive details are removed first</strong>
<p>When someone reports a wrong answer, passwords, keys, tokens, emails, phone numbers, card numbers, money amounts and any names you list are removed before it's saved. They see exactly what will be saved.</p>
</div>
<div class="spec-item">
<span class="spec-num">INTEGRITY</span>
<strong>Every release is signed</strong>
<p>Releases are signed (Ed25519) and fingerprinted file by file, and <span class="mono">skill-monster verify</span> checks both. A release that contains a secret or personal data is blocked.</p>
</div>
<div class="spec-item">
<span class="spec-num">THE DESK</span>
<strong>The web page stays on your computer</strong>
<p>It only accepts connections from the same computer (<span class="mono">127.0.0.1</span>), refuses changes sent from other websites, and loads no outside scripts, fonts or trackers.</p>
</div>
</div>
</div>

<div class="it-sec">
<h2 class="web-sec-h">If your team wants to share it</h2>
<div class="table-box-brutal">
<table class="resp-table">
<thead><tr><th>Setup</th><th>What a reviewer looks at</th></tr></thead>
<tbody>
<tr><td data-label="Setup"><strong>One person on a laptop</strong></td><td data-label="What a reviewer looks at">A local developer tool. Nothing new to approve beyond what's above.</td></tr>
<tr><td data-label="Setup"><strong>A shared Git repo</strong></td><td data-label="What a reviewer looks at">Skills are files in your existing repo, and an optional check runs in your existing CI. No new vendor.</td></tr>
<tr><td data-label="Setup"><strong>A server you host</strong></td><td data-label="What a reviewer looks at">A normal internal deploy: the Desk in your own container, behind your own sign-in.</td></tr>
</tbody>
</table>
</div>
</div>

<div class="it-sec">
<h2 class="web-sec-h">How to remove it</h2>
<ol class="install-steps">
<li><strong>Remove the tool.</strong>Only needed if it was installed globally. With <span class="mono">npx</span>, there's nothing installed to remove.<pre class="mono mono-box">npm uninstall -g skill-monster</pre></li>
<li><strong>Remove it from your assistant.</strong>Only needed if you added it.<pre class="mono mono-box">claude mcp remove skill-monster</pre></li>
<li><strong>Delete its files.</strong> In your folder or repo: <span class="mono">skill-monster.yaml</span>, <span class="mono">skills/</span> and <span class="mono">.skill-monster/</span>. On your computer: <span class="mono">~/.config/skill-monster/</span>, which holds the signing key.</li>
</ol>
</div>

<div class="share-line">
<span>Found a security problem? Please report it privately${config.repoPublic ? ' with a GitHub security advisory' : ' to the maintainers'} rather than in public.</span>
<div class="flex-row"><a href="/starters/security-questionnaire-answers/">Security questionnaire starter</a><a href="/install/">Set up your own</a></div>
</div>
</div>
</section>`;
  return layout({ path: '/it-review/', title: 'Does this need an IT review?', description: 'Skill Monster is a free, open-source command-line tool that runs on your own computer. No account, no server, nothing sent to us. What can leave your computer, what credentials it needs, and how to remove it.', body, note: 'Apache-2.0 · No telemetry' });
}

function install() {
  const steps = isNpm
    ? `<li><strong>Start in any folder or repo.</strong><pre class="mono mono-box">npx skill-monster init</pre></li>`
    : `<li><strong>Get the package file.</strong> Skill Monster isn't on npm yet, and the repo is private while 0.1 is finished, so it's shared as <span class="mono">${TGZ}</span>. If someone sent you here, ask them for it.</li>
<li><strong>Install it</strong> (Node 20 or later).<div class="cmd-row"><pre class="mono mono-box">${esc(installLine)}</pre>${copyBtn(installLine, 'btn btn-sm')}</div></li>
<li><strong>Start in any folder or repo.</strong><div class="cmd-row"><pre class="mono mono-box">skill-monster init</pre>${copyBtn('skill-monster init', 'btn btn-sm')}</div><span class="sm-txt muted">Writes <span class="mono">skill-monster.yaml</span>, creates your signing key, and runs a free check-up of what's there.</span></li>`;
  const body = `
<section class="web-band hero-grid">
<div class="web-in">
<div class="brand-hero">
<div>
<span class="px-label px-pill px-pill-monster">INSTALL · EARLY ACCESS</span>
<h1 class="brand-h1">Set it up in your own folder.</h1>
<p class="brand-lead">Skill Monster is free and open source (Apache-2.0). There's no account and no sign-up: it runs on your laptop or in your CI, with your own model keys.</p>
${isNpm ? '' : `<div class="callout callout-warn mt-md"><span class="dot dot-warn mt-sm"></span><div><strong>Not on npm yet.</strong> Today it installs from a packed file. The day the repo opens, this page switches to <span class="mono">npx skill-monster init</span>.</div></div>`}
</div>
<div class="bite-wrap-m">
<div class="specimen-box bite-corner">
${m('egg', 'm-88', 'A pixel monster hatching from an egg')}
<span class="px-label px-pill px-pill-monster">READY TO HATCH</span>
<div class="mono xs-txt t-dim">v${esc(VERSION)}</div>
</div>
</div>
</div>
</div>
</section>

<section class="web-band">
<div class="web-in stack-md">
<h2 class="web-sec-h">Install</h2>
<ol class="install-steps">
${steps}
<li><strong>Hatch a starter skill.</strong><div class="cmd-row"><pre class="mono mono-box">${esc(cmd('new product-analytics-kb'))}</pre>${copyBtn(cmd('new product-analytics-kb'), 'btn btn-sm')}</div><span class="sm-txt muted">Or any of the <a href="/starters/">${starters.length} starters</a>. Run <span class="mono">${esc(cmd('starters'))}</span> to list them.</span></li>
<li><strong>Add your model keys and test.</strong><pre class="mono mono-box">export ANTHROPIC_API_KEY=… OPENAI_API_KEY=… GEMINI_API_KEY=…
${esc(cmd('test'))}</pre><span class="sm-txt muted">No API key? Guard tests can run through a login you already have, such as Claude Code.</span></li>
<li><strong>Open the Desk</strong> to review corrections and release.<div class="cmd-row"><pre class="mono mono-box">${esc(cmd('desk'))}</pre>${copyBtn(cmd('desk'), 'btn btn-sm')}</div><span class="sm-txt muted">It opens at <span class="mono">http://localhost:4747</span> and runs on your machine only.</span></li>
</ol>
</div>
</section>

<section class="web-band web-band-alt">
<div class="web-in stack-md">
<h2 class="web-sec-h">Add it to your assistant</h2>
<p class="web-sec-lead no-m"><span class="mono">skill-monster mcp</span> is an MCP connector. Add it to Claude Desktop, Claude Code, Cursor or any client that runs local MCP servers. Then people can ask their assistant to set up a starter, report a wrong answer, or check their receipts.</p>
<div class="cmd-row"><pre class="mono mono-box">claude mcp add skill-monster -- skill-monster mcp</pre>${copyBtn('claude mcp add skill-monster -- skill-monster mcp', 'btn btn-sm')}</div>
<div class="share-line"><span>Need sign-off first? The IT review page lists every network call it can make.</span><a href="/it-review/">Does this need an IT review? →</a></div>
</div>
</section>`;
  return layout({ path: '/install/', title: 'Install', description: `Install Skill Monster ${VERSION}: free, open source, no sign-up. Runs in your own folder with your own model keys.`, body });
}

function startersIndex() {
  const body = `
<section class="web-band hero-grid">
<div class="web-in">
<div class="brand-hero">
<div>
<span class="px-label px-pill px-pill-monster">EGGS · STARTER SKILLS</span>
<h1 class="brand-h1">Start from a <span class="mark-hl">real structure,</span> not a blank file.</h1>
<p class="brand-lead">A starter skill ships with sensible sections, a short setup interview, seeded guard tests, and clearly marked blanks. Get a signed <span class="mono">0.1.0</span> in one sitting and let real week-one corrections fill the gaps.</p>
<div class="core-note mt-md"><strong>One engine underneath.</strong> Every starter is a content pack on the same knowledge base builder: interview, visible blanks, seeded guard tests, signed release. Knowledge stays where you want it: Git by default, or a folder, Notion or Airtable. Starters are plain YAML files in the package. Read them, change them.</div>
</div>
<div class="bite-wrap-m">
<div class="specimen-box bite-corner">
${m('egg', 'm-88', 'A pixel monster hatching from an egg')}
<span class="px-label px-pill px-pill-monster">${starters.length} EGGS · READY TO HATCH</span>
<div class="mono xs-txt t-dim">Skip any question. Blanks stay visible.</div>
</div>
</div>
</div>
</div>
</section>

<section class="web-band">
<div class="web-in">
<div class="starter-grid-2">
${starters.map(starterCard).join('\n')}
</div>
</div>
</section>

<section class="web-band web-band-alt">
<div class="web-in">
<h2 class="web-sec-h">How a starter grows without inventing facts.</h2>
${STEPS}
</div>
</section>`;
  return layout({ path: '/starters/', title: 'Starter skills', description: `${starters.length} starter skills for Skill Monster: product analytics, support answers, pricing, engineering house rules, security questionnaires, people policies and data warehouse KBs.`, body, note: 'Starters are Apache-2.0 files in the package · No usage tracking' });
}

function starterPage(s) {
  const sections = s.sections.map(sec => {
    const lines = (sec.template ?? '').trim().split('\n').filter(l => l.trim());
    const blanks = lines.filter(l => l.includes('Not defined yet:')).map(l => l.replace(/^.*Not defined yet:\s*/, '').replace(/\.\s*Ask.*$/, ''));
    const fills = [...new Set([...(sec.template ?? '').matchAll(/\{\{(\w+)(?:\|([^}]+))?\}\}/g)].filter(([, k]) => k !== 'owner').map(([, k, l]) => l ?? s.labels[k] ?? k))];
    return `<div class="outline-card">
<div class="flex-between"><strong>${esc(sec.title)}</strong><span class="stamp${blanks.length ? ' stamp-monster' : ''}">${blanks.length ? 'Fill-in + blanks' : 'Fill-in'}</span></div>
<ul class="outline-list">
${fills.map(f => `<li>${esc(f[0].toUpperCase() + f.slice(1))} <span class="mono xs-txt muted">(from your answers)</span></li>`).join('\n')}
${blanks.map(b => `<li>${esc(b)} <span class="mono xs-txt muted">(visible blank until filled)</span></li>`).join('\n')}
${!fills.length && !blanks.length ? `<li class="muted">${esc(lines[0] ?? 'Grows from week-one questions')}</li>` : ''}
</ul>
</div>`;
  }).join('\n');

  const body = `
<section class="web-band">
<div class="web-in stack-md">
<nav class="flex-row xs-txt mono muted" aria-label="Breadcrumb"><a href="/starters/">← All starter skills</a><span>/</span><span>${esc(s.id)}</span></nav>
<div class="flex-between web-title-rule">
<div class="e5-head-brand">
<span class="m-tile m-tile-lg">${m('egg', 'm-48')}</span>
<div>
<div class="flex-row">
<span class="px-label px-pill px-pill-monster">EGGS · ${s.featured ? 'FEATURED STARTER' : 'STARTER'}</span>
<span class="mono xs-txt muted">${s.sections.length} sections · ${s.tests.length} seeded tests</span>
</div>
<h1 class="brand-h1">${esc(s.title)}</h1>
<p class="brand-lead">${esc(s.tagline)}</p>
<p class="sm-txt muted mt-sm"><strong>For:</strong> ${esc(s.for)}. <strong>Usually owned by:</strong> ${esc(s.curator_hint ?? 'the team lead')}.</p>
</div>
</div>
</div>

<div class="bite-wrap bite-fit">
${installBlock({ sub: `new ${s.id}`, chat: s.chat, bite: true })}
</div>

<div>
<div class="section-label">From empty folder to week one</div>
${STEPS}
</div>
</div>
</section>

<section class="web-band web-band-alt">
<div class="web-in stack-md">
<div>
<h2 class="web-sec-h">Section outline (${s.sections.length} sections)</h2>
<p class="web-sec-lead no-m">Sections fill from your interview answers. Anything you skip stays a visible blank until the owner fills it, so the assistant says it doesn't know instead of guessing.</p>
</div>
<div class="outline-grid">
${sections}
</div>
</div>
</section>

<section class="web-band">
<div class="web-in stack-md">
<h2 class="web-sec-h">Setup interview (${s.interview.length} questions)</h2>
<div class="table-box-brutal">
<table class="resp-table">
<thead><tr><th>#</th><th>Question</th></tr></thead>
<tbody>
${s.interview.map((q, i) => `<tr><td data-label="#" class="mono">${i + 1}</td><td data-label="Question">${esc(q.question)}${q.list ? ' <span class="mono xs-txt muted">(a list)</span>' : ''}${q.hint ? `<div class="xs-txt muted">${esc(q.hint)}</div>` : ''}</td></tr>`).join('\n')}
</tbody>
</table>
</div>

<h2 class="web-sec-h">${s.tests.length} seeded guard tests</h2>
<div class="table-box-brutal">
<table class="resp-table">
<thead><tr><th>Test</th><th>Question</th><th>What a passing answer does</th></tr></thead>
<tbody>
${s.tests.map(t => `<tr><td data-label="Test" class="mono"><strong>${esc(t.id)}</strong></td><td data-label="Question">${esc(t.question)}</td><td data-label="Passing answer">${testExpectation(s, t)}</td></tr>`).join('\n')}
</tbody>
</table>
</div>
<p class="sm-txt muted">Highlighted parts come from your interview answers. Tests run on every model in your <span class="mono">skill-monster.yaml</span>; a model that fails one stays on the last version it passed.</p>

<div class="share-line">
<span>Starters are plain YAML in the package (<span class="mono">starters/${esc(s.id)}/starter.yaml</span>). Read it, change it.</span>
<div class="flex-row"><a href="/starters/">All starters</a><a href="/install/">How to install</a></div>
</div>
</div>
</section>`;
  return layout({ path: `/starters/${s.id}/`, active: '/starters/', title: `${s.title} starter`, description: `${s.tagline} A Skill Monster starter skill with ${s.sections.length} sections, a ${s.interview.length}-question interview and ${s.tests.length} seeded guard tests.`, body, full: true });
}

function publicSkillSample() {
  const row = (model, ok, suite, ver) => `<tr>
<td data-label="Model"><strong>${model}</strong></td>
<td data-label="Status"><span class="model-cell">${tile(ok ? 'guarding' : 'sick', ok ? 'm-16-g' : 'm-16')}<span class="stamp ${ok ? 'stamp-ok">Pass' : 'stamp-fail">Sick · Fail'}</span></span></td>
<td data-label="Guard suite">${suite}</td>
<td data-label="Latest verified version" class="mono">${ver}</td>
</tr>`;
  const body = `
<section class="web-band">
<div class="web-in stack-md">
<div class="callout callout-warn">
<span class="dot dot-warn mt-sm"></span>
<div><strong>This is a sample.</strong> Hosted public skill pages are opt-in and not live yet. This shows what one will look like. Acme, its skill and its numbers are made up. Private team skills are never published.</div>
</div>
<div class="flex-between web-title-rule">
<div>
<span class="px-label px-pill">SAMPLE · OPT-IN PUBLIC PAGE</span>
<h1 class="brand-h1 mono">metric-definitions <span class="muted">1.9.2</span></h1>
<p class="brand-lead">Example product analytics knowledge base from Acme: running balance, active workspace and churn rules. Grew out of the <a href="/starters/product-analytics-kb/">product analytics starter</a>.</p>
</div>
<div class="bite-wrap-m">
<div class="works-badge bite-corner-sm">
${m('guarding', 'm-22-g')}
<span class="px-label t-m">WORKS ON 3/4</span>
<span class="stamp stamp-ok">Claude · GPT · Gemini</span>
<span class="stamp stamp-fail">${m('sick', 'm-16')} Llama fails</span>
</div>
</div>
</div>

<div class="table-box-brutal">
<table class="resp-table">
<thead><tr><th>Model</th><th>Status</th><th>Guard suite (14 tests)</th><th>Latest verified version</th></tr></thead>
<tbody>
${row('Claude', true, '14 / 14 pass', '1.9.2 (signed)')}
${row('GPT', true, '14 / 14 pass', '1.9.2 (signed)')}
${row('Gemini', true, '14 / 14 pass', '1.9.2 (signed)')}
${row('Llama', false, '13 / 14 · fails the pending-refund guard', '1.9.1 (held)')}
</tbody>
</table>
</div>

<div>
<div class="section-label">Version history</div>
<div class="table-box-brutal">
<table class="resp-table">
<thead><tr><th>Version</th><th>Summary</th><th>Signed</th></tr></thead>
<tbody>
<tr><td data-label="Version" class="mono"><strong>1.9.2</strong></td><td data-label="Summary">Exclude pending refunds from running balance, plus a guard test</td><td data-label="Signed" class="muted">3 days ago</td></tr>
<tr><td data-label="Version" class="mono">1.9.1</td><td data-label="Summary">Active workspace needs at least 1 billed seat</td><td data-label="Signed" class="muted">2 weeks ago</td></tr>
<tr><td data-label="Version" class="mono">1.9.0</td><td data-label="Summary">First public release</td><td data-label="Signed" class="muted">6 weeks ago</td></tr>
</tbody>
</table>
</div>
</div>
<div class="share-line">
<span>Public pages will be opt-in, for skills that already live in a public repo.</span>
<a href="/install/">Set up your own</a>
</div>
</div>
</section>`;
  return layout({ path: '/skills/metric-definitions/', title: 'Sample public skill page', description: 'A sample of an opt-in public Skill Monster skill page: works-on results per model and signed version history. Hosted public pages are not live yet.', body, note: 'Sample page · Private team skills are never published' });
}

function notFound() {
  const body = `
<section class="web-band hero-grid">
<div class="web-in">
<div class="nf">
<div class="hero-mascot-fig">${m('sick', 'm-88', 'Skill Monster looking sick')}</div>
<span class="px-label px-pill">404 · NOT FOUND</span>
<h1 class="brand-h1">This page doesn't exist.</h1>
<p class="brand-lead">The link may be old, or mistyped.</p>
<div class="flex-row mt-md"><a class="brutal-btn" href="/">Go to the home page</a><a class="brutal-btn brutal-btn-sec" href="/starters/">Browse starter skills</a></div>
</div>
</div>
</section>`;
  return layout({ path: '/404', title: 'Page not found', description: 'This page does not exist.', body });
}

// ---------- assets ----------
function assets() {
  const fontsDir = path.join(repo, 'desk-ui/fonts');
  fs.mkdirSync(path.join(out, 'assets/fonts'), { recursive: true });
  for (const f of fs.readdirSync(fontsDir)) fs.copyFileSync(path.join(fontsDir, f), path.join(out, 'assets/fonts', f));
  const fonts = fs.readFileSync(path.join(repo, 'desk-ui/fonts.css'), 'utf8').replace(/url\(fonts\//g, 'url(/assets/fonts/');
  const css = [fonts, fs.readFileSync(path.join(here, 'src/design.css'), 'utf8'), fs.readFileSync(path.join(here, 'src/site.css'), 'utf8')].join('\n');
  fs.writeFileSync(path.join(out, 'assets/site.css'), css);
  fs.copyFileSync(path.join(here, 'src/site.js'), path.join(out, 'assets/site.js'));
  fs.copyFileSync(path.join(repo, 'desk-ui/mascot.svg'), path.join(out, 'favicon.svg'));
  for (const f of ['_headers', 'robots.txt']) fs.copyFileSync(path.join(here, 'src', f), path.join(out, f));
}

// ---------- build ----------
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
assets();
const pages = {
  'index.html': landing(),
  'it-review/index.html': itReview(),
  'install/index.html': install(),
  'starters/index.html': startersIndex(),
  'skills/metric-definitions/index.html': publicSkillSample(),
  '404.html': notFound(),
};
for (const s of starters) pages[`starters/${s.id}/index.html`] = starterPage(s);
for (const [rel, html] of Object.entries(pages)) write(rel, html);

const urls = Object.keys(pages).filter(p => p !== '404.html').map(p => `${config.origin}/${p.replace(/index\.html$/, '')}`);
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `  <url><loc>${u}</loc></url>`).join('\n')}\n</urlset>\n`);
console.log(`Built ${Object.keys(pages).length} pages into ${path.relative(process.cwd(), out) || '.'} (install mode: ${config.install}, ${starters.length} starters)`);
