#!/usr/bin/env node
// Builds the static skillmonster.ai site into site/dist.
// Starter pages are generated from starters/*/starter.yaml, so the site always shows what the package ships.
// Usage: node site/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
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

// ---------- versioned assets ----------
const fontsCss = fs.readFileSync(path.join(repo, 'desk-ui/fonts.css'), 'utf8').replace(/url\(fonts\//g, 'url(/assets/fonts/');
const srcFile = f => fs.readFileSync(path.join(here, 'src', f), 'utf8');
const ASSET_BODY = {
  'site.css': [fontsCss, ...['design.css', 'site.css', 'pages.css', 'header.css'].map(srcFile)].join('\n'),
  'v5.css': [fontsCss, srcFile('v5.css'), srcFile('header.css')].join('\n'),
  'site.js': srcFile('site.js'),
  'v5.js': srcFile('v5.js'),
};
const asset = name => `/assets/${name}?v=${crypto.createHash('sha256').update(ASSET_BODY[name]).digest('hex').slice(0, 10)}`;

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
const NAV = [['/use-cases/', 'Use cases'], ['/pilot/', 'Pilot'], ['/pricing/', 'Pricing'], ['/it-review/', 'IT review'], ['/install/', 'Get started']];

// One header for every page, so the nav doesn't jump between the v5 pages (overview, pilot, pricing,
// use cases) and the rest. On phones the links fold into a menu button that site.js / v5.js reveal;
// the pilot button stays visible. navActive overrides the highlighted link (pattern pages sit under Use cases).
function siteHeader({ active = '', navActive = null, ctaHref = '/pilot/#start' } = {}) {
  const on = navActive ?? active;
  const link = ([href, label]) => {
    const hit = href === '/' ? on === '/' : on.startsWith(href);
    return `<a href="${href}"${hit ? ' class="active" aria-current="page"' : ''}>${label}</a>`;
  };
  return `<header class="web-nav-bar">
<div class="web-nav-in">
<a class="sm-badge" href="/" aria-label="Skill Monster home"><span class="m-tile m-tile-xs"><svg class="m-16" aria-hidden="true"><use href="#m-hungry"/></svg></span><span class="disp">Skill Monster</span></a>
<nav class="web-nav-links" aria-label="Site">
${NAV.map(link).join('\n')}
</nav>
<div class="nav-actions">
<button class="icon-btn menu-btn" type="button" id="menu-toggle" aria-expanded="false" aria-controls="mob-drawer" aria-label="Open menu" hidden><svg class="ic" aria-hidden="true"><use href="#ic-menu"/></svg></button>
<a class="brutal-btn nav-cta" href="${ctaHref}">Start free pilot</a>
</div>
</div>
<nav class="mob-drawer" id="mob-drawer" aria-label="Menu" hidden>
<div class="mob-drawer-links">
${[['/', 'Overview'], ...NAV].map(link).join('\n')}
</div>
</nav>
</header>`;
}
const pilotMail = `mailto:${config.contactEmail}?subject=${encodeURIComponent('Skill Monster pilot')}`;

function layout({ path: p, title, description, body, note, full = false, active }) {
  const act = active ?? p;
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
<link rel="stylesheet" href="${asset('site.css')}">
<script src="${asset('site.js')}" defer></script>
</head>
<body>
<a class="skip-link" href="#main">Skip to content</a>
${sprite}
<div class="view-web">
<div class="web-shell">
${siteHeader({ active: act })}
<main id="main">
${body}
</main>
<footer class="web-foot">
<div class="web-foot-in">
<div class="web-foot-links">
<a href="/use-cases/">Use cases</a><a href="/pricing/">Pricing</a><a href="/pilot/">Start a pilot</a><a href="/install/">Get started</a><a href="/starters/">Starter skills</a><a href="/it-review/">IT review</a><a href="/skills/metric-definitions/">Sample public page</a><a href="/about/">About and contact</a><a href="/privacy/">Privacy</a>${source}
<span class="mono t-dim">${esc(note ?? 'Open-source core (Apache-2.0) · No cookies or tracking scripts')}</span>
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
const stamp = c => ({ '+': '<span class="stamp stamp-ok">✓ ', '~': '<span class="stamp stamp-warn">~ ', x: '<span class="stamp stamp-fail">✗ ' })[c[0]] + c.slice(1) + '</span>';

const STEPS = `<div class="steps-7">
<div class="step-tile"><span class="px-label">01</span><strong>Pick</strong><span>Run <span class="mono">skill-monster new &lt;starter&gt;</span>, or ask your assistant once the connector is added.</span></div>
<div class="step-tile"><span class="px-label">02</span><strong>Interview</strong><span>About ten plain questions. Skip any you don't know yet.</span></div>
<div class="step-tile"><span class="px-label">03</span><strong>Draft with blanks</strong><span>Skipped answers stay visible ("Not defined yet: Active workspace. Ask Priya."). Never invented.</span></div>
<div class="step-tile"><span class="px-label">04</span><strong>Seed tests</strong><span>Five or six guard tests come with the starter, filled in from your answers.</span></div>
<div class="step-tile"><span class="px-label">05</span><strong>Release 0.1.0</strong><span>Signed with your own key. A model only gets a version it passed.</span></div>
<div class="step-tile"><span class="px-label">06</span><strong>Learn</strong><span>Week-one corrections fill the blanks, through the owner, in the Desk.</span></div>
</div>`;

// The setup path, in order. The overview's curator tab and the install page both read this list.
// Each word of a command is kept whole, so a phone wraps between words and never splits a flag ("-" / "-offline").
const cmdWords = c => esc(c).split(' ').map(w => `<span class="cmd-w">${w}</span>`).join(' ');
const cmdBox = (c, note) => `<div class="cmd-row"><pre class="mono mono-box">${cmdWords(c)}</pre>${copyBtn(c, 'btn btn-sm')}</div>${note ? `<p class="sm-txt muted cmd-note">${note}</p>` : ''}`;
const mcpAdd = `claude mcp add skill-monster -e SKILL_MONSTER_ROOT="$PWD" -- ${isNpm ? 'npx -y skill-monster' : 'skill-monster'} mcp`;
const INSTALL_STEPS = [
  {
    id: 'try', title: 'Try it', time: '5 min, no keys',
    short: 'Create a sample skill and open the Desk, the owner\'s home page. Nothing is sent anywhere.',
    done: 'The Desk is open at <span class="mono">localhost:4747</span>, showing a skill with its blanks and test questions.',
    html: () => `<p>Make an empty folder and create a sample skill. <span class="mono">--offline</span> skips every model call, so you don't need keys yet.</p>
${installLine ? cmdBox(installLine, `Not on npm yet, so this installs from the packed file <span class="mono">${TGZ}</span>.`) : ''}
${cmdBox('mkdir skill-monster-trial && cd skill-monster-trial')}
${cmdBox(cmd('init'), 'Writes <span class="mono">skill-monster.yaml</span>, makes your signing key and runs a free check-up.')}
${cmdBox(cmd('new product-analytics-kb --yes --offline'), '<span class="mono">--yes</span> skips the interview, so every answer starts as a visible blank.')}
${cmdBox(cmd('desk'), 'Opens the Desk, the owner\'s home page. It runs on your machine only.')}`,
  },
  {
    id: 'build', tab: 'Build a skill', title: 'Build your real skill', time: 'one sitting',
    short: 'Pick a starter, answer about ten plain questions, and get a signed 0.1.0.',
    done: 'You have a signed <span class="mono">0.1.0</span> and a short list of blanks to fill.',
    html: () => `<p>Run this in the folder or repo your team will share. Pick the <a href="/starters/">starter</a> closest to what people keep asking about.</p>
${cmdBox(cmd('init'))}
${cmdBox(cmd('new product-analytics-kb'), `Or any of the ${starters.length} starters: <span class="mono">${esc(cmd('starters'))}</span> lists them.`)}
<p>Skip any question you can't answer. A skipped answer becomes a visible blank ("Not defined yet: Active workspace. Ask Priya."), so the assistant says it doesn't know instead of guessing.</p>
<details class="more more-sm"><summary>Keep the knowledge in Notion, Confluence or a shared folder</summary><div class="more-body">
<p class="sm-txt">Git is the default. To use your existing wiki instead, pass the store when you set up:</p>
${cmdBox(cmd('init --store notion:<link to the parent page>'))}
${cmdBox(cmd('init --store confluence:<link to the parent page>'))}
<p class="sm-txt muted">Tokens come from <span class="mono">NOTION_TOKEN</span> or <span class="mono">CONFLUENCE_TOKEN</span>. Airtable and plain folders are set in <span class="mono">skill-monster.yaml</span>. Skill Monster keeps its own records (corrections, tests, signed releases) in Git either way.</p>
</div></details>`,
  },
  {
    id: 'test', tab: 'Test on models', title: 'Test it on your models', time: '10 min',
    short: 'Run the test questions on every AI model your company uses.',
    done: '<span class="mono">test</span> shows <span class="mono">GUARDING</span> for every model you listed.',
    html: () => `<p>Add a key for each model your company uses, then test. Keys are read from your environment and never written to disk.</p>
${cmdBox(`export ANTHROPIC_API_KEY=… OPENAI_API_KEY=… GEMINI_API_KEY=…\n${cmd('test')}`)}
<div class="term-frame mt-md"><div class="term-body"><pre class="term-pre"><span class="t-dim">MODEL    STATUS       TESTS   RELEASE</span>
Claude   <span class="t-m">✓ GUARDING</span>   5 / 5   0.1.0
GPT      <span class="t-m">✓ GUARDING</span>   5 / 5   0.1.0
Gemini   <span class="t-b">✗ SICK</span>       4 / 5   held · test-02</pre></div></div>
<p class="sm-txt muted"><span class="mono">GUARDING</span> means the model passed every test question. A model that fails stays on the last version it passed. No API keys? Tests can run through a login you already have, such as Claude Code, or through an answers file you fill in anywhere. The <a href="${config.repoPublic ? config.repoUrl + '#models' : '/it-review/'}">models section of the README</a> shows both.</p>`,
  },
  {
    id: 'connect', tab: 'Connect assistants', title: 'Put it in people\'s assistants', time: '5 min',
    short: 'Add the connector so assistants answer from the skill and can file corrections.',
    done: 'Your assistant answers from the skill, and saying "that\'s wrong" files a correction you can see in the Desk.',
    html: () => `<p>The connector (MCP, the standard way assistants plug into tools) serves each assistant the right version of the skill and lets people report a wrong answer from chat. In Claude Code, run this from your skill folder:</p>
${cmdBox(mcpAdd)}
<p class="sm-txt muted">Claude Desktop, Cursor and other MCP clients take the same command, <span class="mono">${esc(isNpm ? 'npx -y skill-monster mcp' : 'skill-monster mcp')}</span>, with <span class="mono">SKILL_MONSTER_ROOT</span> set to your folder. For tools without MCP, export a released version as a plain skill file:</p>
${cmdBox(cmd('export metric-definitions --format agent-skill --out ./export'))}`,
  },
  {
    id: 'rollout', tab: 'Roll out', title: 'Roll it out to your team', time: '30 min',
    short: 'Share the repo, check every change in CI, and send a weekly digest to chat.',
    done: 'Teammates use the skill, corrections reach you every week, and you can send your sponsor the report.',
    html: () => `<ol class="sub-steps">
<li><strong>Share the folder.</strong> Commit it to a repo your team can read. Each teammate adds the connector from step 4.</li>
<li><strong>Check every change.</strong> Copy <span class="mono">templates/skill-monster-pr.yml</span>${config.repoPublic ? ` from <a href="${config.repoUrl}/blob/main/templates/skill-monster-pr.yml">the Skill Monster repo</a>` : ''} into <span class="mono">.github/workflows/</span>. Each pull request gets a check-up and a works-on table.</li>
<li><strong>Post the weekly digest</strong> to Slack or Teams. Set <span class="mono">SKILL_MONSTER_CHAT_WEBHOOK</span>, then:${cmdBox(cmd('digest --post'))}</li>
<li><strong>Send your sponsor the report.</strong> Counts only, no content or names, so it's safe to forward.${cmdBox(cmd('report --out report.md'))}</li>
</ol>
<p class="sm-txt muted">Want people to flag wrong answers straight from Slack or Teams, and get a receipt when it's fixed? That's in the <a href="/pricing/">paid edition</a>.</p>`,
  },
];

function install() {
  const items = INSTALL_STEPS.map((s, i) => ({
    id: s.id, num: String(i + 1), label: s.tab ?? s.title, time: s.time,
    html: `<h3 class="step-h">Step ${i + 1}: ${s.title} <span class="muted">(${s.time})</span></h3>
${s.html()}
<div class="done-when"><span class="px-label">DONE WHEN</span><span>${s.done}</span></div>
${i < INSTALL_STEPS.length - 1 ? `<div class="step-nav"><a class="brutal-btn" href="#step-${INSTALL_STEPS[i + 1].id}" data-tab-go="step-${INSTALL_STEPS[i + 1].id}">Next: ${INSTALL_STEPS[i + 1].title} →</a><span class="xs-txt muted">You can stop here. Everything so far keeps working.</span></div>`
      : `<div class="step-nav"><span class="sm-badge">${tile('full')}<strong>That's the whole setup.</strong></span></div>`}`,
  }));
  const body = `
<section class="web-band hero-grid install-hero">
<div class="web-in">
<div class="brand-hero install-hero-in">
<div>
<span class="px-label px-pill px-pill-monster">GET STARTED · v${esc(VERSION)}</span>
<h1 class="brand-h1">Set it up one step at a time.</h1>
<p class="brand-lead">Five steps, in order. Each one ends with something working, so you can stop after any of them. Step 1 needs no keys and sends nothing anywhere.</p>
${isNpm ? '' : `<div class="callout callout-warn mt-md"><span class="dot dot-warn mt-sm"></span><div><strong>Not on npm yet.</strong> Today it installs from a packed file. The day the repo opens, this page switches to <span class="mono">npx skill-monster init</span>.</div></div>`}
</div>
<div class="need-box">
<div class="need-head"><span class="section-label">You'll need</span><span class="m-tile m-tile-xs need-egg">${m('egg', 'm-20', '')}</span></div>
<ul>
<li>Node 20 or later</li>
<li>A folder, ideally a Git repo your team can read</li>
<li>Later, for step 3: model API keys, or a login such as Claude Code</li>
</ul>
<div class="mono xs-txt t-dim need-foot">Free · Apache-2.0 · No sign-up</div>
</div>
</div>
</div>
</section>

<section class="web-band">
<div class="web-in">
${tabBlock('step', items, 'Setup steps')}
<div class="share-line mt-md"><span>Need sign-off first? The IT review page lists every network call it can make.</span><a href="/it-review/">Does this need an IT review? →</a></div>
</div>
</section>`;
  return layout({ path: '/install/', title: 'Get started', description: `Set up Skill Monster ${VERSION} in five steps: try it with no keys, build a skill, test it on your models, connect assistants, roll out. Free, open source, no sign-up.`, body });
}

function tabBlock(name, items, label) {
  return `<div class="tabs" data-tabs="${name}">
<div class="tab-list" role="tablist" aria-label="${esc(label)}" hidden>
${items.map((t, i) => `<button class="tab-btn" type="button" role="tab" id="${name}-tab-${t.id}" aria-controls="${name}-${t.id}" aria-selected="${i === 0}"${i ? ' tabindex="-1"' : ''}>${t.num ? `<span class="tab-num">${t.num}</span>` : ''}<span class="tab-txt"><span>${t.label}</span>${t.time ? `<span class="tab-time">${t.time}</span>` : ''}</span></button>`).join('\n')}
</div>
${items.map(t => `<section class="tab-panel" role="tabpanel" id="${name}-${t.id}" aria-labelledby="${name}-tab-${t.id}" tabindex="0">
<div class="tab-nojs-h px-label">${t.num ? `STEP ${t.num} · ` : ''}${esc(t.label)}</div>
${t.html}
</section>`).join('\n')}
</div>`;
}

// ---------- overview, pilot and pricing ----------
// These three pages sell one thing: the free 60-day pilot. They came out of the Gemini/Opus design loop
// (Gemini Neon builds, Opus critiques) and use their own stylesheet, v5.css. Copy lives in src/v5/*.html.
const listPrice = k => '$' + config.prices[k].toLocaleString('en-US');
const V5 = {
  home: { path: '/', title: 'Skill Monster · Your AI is confidently wrong about your company', description: `Your AI is confidently wrong about your company. Skill Monster fixes it: anyone flags a wrong answer, an owner approves, and the fix is tested on every model. Free 60-day pilot, then from ${listPrice('team')} a year. Open-source core.` },
  pilot: { path: '/pilot/', title: 'Start a free 60-day pilot', description: 'Run Skill Monster inside your company for 60 days, free, against success criteria and a price you agree on day 0. Counts-only day-45 report. Walk away and keep everything you built.' },
  'use-cases': { path: '/use-cases/', title: 'Use cases', description: 'Where your company\'s AI is confidently wrong today: metrics, support, pricing, security questionnaires, people policies, and the rulebooks AI agents follow. Each comes with a ready-made starter, so a free 60-day pilot is live in week 1.' },
  'pattern-migration': { path: '/patterns/sql-migration/', title: 'AI-run data migration · Use cases', description: 'Teams use AI agents to migrate hundreds of data jobs. Skill Monster makes sure every fix to the rulebook the AI follows is approved, tested on every model and recorded, so later work cannot quietly break earlier work. An illustrative pattern.', wrap: 'cs-page' },
  pricing: { path: '/pricing/', title: 'Pricing', description: `Skill Monster pricing: a free open-source core, Team at ${listPrice('team')} a year for up to 100 people, Enterprise from ${listPrice('enterprise')} a year. Every company starts with a free 60-day pilot.` },
};
const v5Src = f => fs.readFileSync(path.join(here, 'src/v5', f), 'utf8');

// Prices are shown in US dollars. Each one is a button with a tooltip giving rough euro and pound
// amounts, so it opens on hover, on tap and from the keyboard. Rates live in config.fx.
const FX_SIGN = { EUR: '€', GBP: '£' };
let priceSeq = 0;
function priceTip(key) {
  const amount = config.prices[key];
  if (amount == null) throw new Error(`Unknown price {{PRICE:${key}}}`);
  const other = Object.entries(FX_SIGN).map(([cur, sign]) => `<span>${sign}${(Math.round(amount * config.fx[cur] / 100) * 100).toLocaleString('en-US')}</span>`).join('');
  const id = `fx-${++priceSeq}`;
  return `<span class="fx"><button type="button" class="fx-btn" aria-describedby="${id}" aria-expanded="false">${listPrice(key)}</button>`
    + `<span class="fx-tip" role="tooltip" id="${id}" hidden><span class="fx-row">About ${other}</span>`
    + `<span class="fx-note">Approximate, at ${esc(config.fx.asOf)} rates. Billed in US dollars; ask for a euro or pound invoice.</span></span></span>`;
}
const pilotForm = key => v5Src('form.html').replaceAll('{{K}}', key).replaceAll('{{EMAIL}}', esc(config.contactEmail));

function v5Page(id, { meta = V5[id], src = v5Src(`${id}.html`), navId = id } = {}) {
  let body = src.replace(/\{\{(UC_\w+)\}\}/g, (_, k) => UC_TOKENS[k]()).replace(/\{\{FORM:(\w+)\}\}/g, (_, k) => pilotForm(k)).replace(/\{\{PRICE:(\w+)\}\}/g, (_, k) => priceTip(k)).replaceAll('pilot@skillmonster.ai', esc(config.contactEmail));
  // Pages without the form on them send every pilot button to the form on /pilot/.
  const hasForm = body.includes('id="start"');
  if (!hasForm) body = body.replaceAll('href="#start"', 'href="/pilot/#start"');
  const fullTitle = id === 'home' ? meta.title : `${meta.title} · Skill Monster`;
  const source = config.repoPublic ? `<a href="${config.repoUrl}">Source on GitHub</a>` : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(meta.description)}">
<link rel="canonical" href="${config.origin}${meta.path}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Skill Monster">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(meta.description)}">
<meta property="og:url" content="${config.origin}${meta.path}">
<meta name="theme-color" content="#16140F">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/assets/fonts/bricolage-grotesque-800.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${asset('v5.css')}">
<script src="${asset('v5.js')}" defer></script>
</head>
<body>
<a class="skip-link" href="#main">Skip to content</a>
${sprite}
${siteHeader({ active: meta.path, navActive: navId === 'use-cases' ? '/use-cases/' : null, ctaHref: hasForm ? '#start' : '/pilot/#start' })}
<main id="main"${meta.wrap ? ` class="${meta.wrap}"` : ''}>
${body}
</main>
<footer class="web-foot">
<div class="web-foot-in">
<div class="web-foot-links">
<a href="/">Overview</a><a href="/use-cases/">Use cases</a><a href="/pilot/">Pilot</a><a href="/pricing/">Pricing</a><a href="/it-review/">IT review</a><a href="/install/">Get started</a><a href="/about/">About and contact</a><a href="/privacy/">Privacy</a>${source}
<span class="t-dim">Open-source core (Apache-2.0) · No cookies or tracking</span>
</div>
<span class="m-tile m-tile-xs" aria-hidden="true"><svg class="m-16"><use href="#m-full"/></svg></span>
</div>
</footer>
</body>
</html>
`;
}

function itReview() {
  const body = `
<section class="web-band">
<div class="web-in stack-md">
<div class="web-title-rule">
<span class="px-label px-pill">FOR IT AND SECURITY</span>
<h1 class="brand-h1">Does this need an IT review?</h1>
<p class="brand-lead">Probably not a long one. Skill Monster is a free, open-source command-line tool, like <span class="mono">git</span>. It runs on your own computer, has no account and no server, and sends nothing to us. That's true of the free core and the paid edition alike. Everything a reviewer needs is on this page.</p>
</div>

<div class="it-sec">
<h2 class="web-sec-h">At a glance</h2>
<div class="fact-grid">
${[
  ['What it is', 'A command-line tool', 'Plus a small web page on your own computer. Keeps AI skills as plain files and tests them.'],
  ['Where it runs', 'Your laptop', 'Or your own CI, or a server you host.'],
  ['Sends to us', 'Nothing', 'No telemetry, analytics or sign-up. There is no Skill Monster server.'],
  ['What leaves', 'Nothing by default', 'Only connections you switch on, <a href="#connections">listed below</a>.'],
  ['Credentials', 'None to run it', 'Model API keys are optional, read from environment variables, never saved.'],
  ['Your data', 'Your own files', 'Plain files in your folder or repo. Read or delete them with your usual tools.'],
  ['Licence', 'Apache-2.0, free', 'The <a href="/pricing/">paid edition</a> checks its key offline.'],
  ['Source', 'Open, 3 dependencies', `${config.repoPublic ? `On <a href="${esc(config.repoUrl)}">GitHub</a> and <a href="https://www.npmjs.com/package/skill-monster">npm</a>. ` : ''}Depends on the MCP SDK, <span class="mono">yaml</span> and <span class="mono">zod</span>.`],
  ['Certifications', 'No SOC 2', 'There is no hosted service to certify.'],
].map(([k, v, d]) => `<div class="fact"><span class="px-label">${k}</span><strong>${v}</strong><p>${d}</p></div>`).join('\n')}
</div>
</div>

<div class="it-sec">
<h2 class="web-sec-h" id="connections">What can leave your computer, and when</h2>
<p class="web-sec-lead">Each of these is off until someone sets it up. Nothing else makes a network call.</p>
<div class="table-box-brutal">
<table class="resp-table">
<thead><tr><th>Only if you</th><th>It connects to</th><th>Using</th></tr></thead>
<tbody>
<tr><td data-label="Only if you"><strong>Test skills with model API keys</strong></td><td data-label="It connects to">The model providers you list, such as Anthropic, OpenAI or Google</td><td data-label="Using">Your own API keys</td></tr>
<tr><td data-label="Only if you"><strong>Test skills through an assistant you already use</strong></td><td data-label="It connects to">Nothing itself. It hands the prompt to that program, for example Claude Code, which works as it always does</td><td data-label="Using">The login you already have</td></tr>
<tr><td data-label="Only if you"><strong>Keep skills in Notion, Airtable or Confluence</strong></td><td data-label="It connects to">Your own workspace</td><td data-label="Using">Your own access token</td></tr>
<tr><td data-label="Only if you"><strong>Post a digest to team chat</strong></td><td data-label="It connects to">The webhook address you give it</td><td data-label="Using">That webhook</td></tr>
<tr><td data-label="Only if you"><strong>Run the Slack or Teams app</strong> (paid edition)</td><td data-label="It connects to">Slack (outbound only), or Microsoft Teams through a bot in your own tenant</td><td data-label="Using">An app you register in your own Slack workspace or Entra ID tenant</td></tr>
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

<div class="it-sec">
<h2 class="web-sec-h">Employee privacy and data protection</h2>
<div class="spec-grid it-grid">
<div class="spec-item">
<span class="spec-num">STRICT PRIVACY MODE</span>
<strong>No record points at a person</strong>
<p>In the paid edition, <span class="mono">privacy: strict</span> stores reporters only as "Colleague", keeps filing dates without times, and makes the Slack app forget who reported a correction once their answer is delivered.</p>
</div>
<div class="spec-item">
<span class="spec-num">NO PER-PERSON STATS</span>
<strong>Nothing ranks employees</strong>
<p>No report counts or scores individuals, in any edition. Curators sign releases as the accountable owner of the content, not as people being measured.</p>
</div>
<div class="spec-item">
<span class="spec-num">FOR PRIVACY, HR AND EMPLOYEE REPS</span>
<strong>A page for whoever signs off</strong>
<p>${config.repoPublic ? `<a href="${config.repoUrl}/blob/main/docs/PRIVACY.md">docs/PRIVACY.md</a>` : 'docs/PRIVACY.md in the package'} lists every record that touches people, in both modes, and points a privacy review, employee notice or works council agreement can state.</p>
</div>
</div>
</div>

<div class="share-line">
<span>Found a security problem? Please report it privately${config.repoPublic ? ' with a GitHub security advisory' : ' to the maintainers'} rather than in public.</span>
<div class="flex-row"><a href="/starters/security-questionnaire-answers/">Security questionnaire starter</a><a href="/install/">Set up your own</a></div>
</div>
</div>
</section>`;
  return layout({ path: '/it-review/', title: 'Does this need an IT review?', description: 'Skill Monster is a free, open-source command-line tool that runs on your own computer. No account, no server, nothing sent to us. What can leave your computer, what credentials it needs, and how to remove it.', body, note: 'Apache-2.0 · No telemetry' });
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
<div class="flex-row mt-md"><a class="brutal-btn" href="/">Go to the home page</a><a class="brutal-btn brutal-btn-sec" href="/use-cases/">See use cases</a></div>
</div>
</div>
</section>`;
  return layout({ path: '/404', title: 'Page not found', description: 'This page does not exist.', body });
}

// ---------- assets ----------
// CSS and JS are linked with a content hash (?v=…), so a deploy never pairs new HTML with a stylesheet a
// browser cached from the last one (/assets/* is cached for a day). Without this, phones showed prices as a
// blank pill with the currency tooltip dumped inline until their cache expired.
function assets() {
  const fontsDir = path.join(repo, 'desk-ui/fonts');
  fs.mkdirSync(path.join(out, 'assets/fonts'), { recursive: true });
  for (const f of fs.readdirSync(fontsDir)) fs.copyFileSync(path.join(fontsDir, f), path.join(out, 'assets/fonts', f));
  for (const [name, body] of Object.entries(ASSET_BODY)) fs.writeFileSync(path.join(out, 'assets', name), body);
  fs.copyFileSync(path.join(repo, 'desk-ui/mascot.svg'), path.join(out, 'favicon.svg'));
  for (const f of ['_headers', 'robots.txt']) fs.copyFileSync(path.join(here, 'src', f), path.join(out, f));
}

// ---------- use cases ----------
// Use cases are the sponsor's way in: where the company's AI is confidently wrong, who owns the truth and
// what being wrong costs. Each one ships with a ready-made starter, so a pilot's first skill is live in week 1.
// All wrong answers and numbers are illustrative. Pattern pages (config.patterns) stay off until each story
// is cleared to publish.
const USE_CASES = [
  { id: 'metrics', group: 'answers', title: 'Metrics & data', tile: 'Users: 48,200', tag: 'Data', starter: 'product-analytics-kb',
    wrong: 'Active users: 48,200', fix: 'Counts test accounts', owner: 'Data team', cost: 'Bad board numbers' },
  { id: 'support', group: 'answers', title: 'Customer support', tile: '60-day refunds', tag: 'Support', starter: 'customer-support-answers',
    wrong: 'Refunds are allowed for 60 days.', fix: 'The limit is 30', owner: 'Support ops', cost: 'Refunds the policy never allowed' },
  { id: 'pricing', group: 'answers', title: 'Pricing & packaging', tile: 'Pro: $49/seat', tag: 'RevOps', starter: 'pricing-and-packaging',
    wrong: 'Pro is $49 a seat.', fix: 'Retired last quarter', owner: 'RevOps', cost: 'Quotes you can’t honour' },
  { id: 'security', group: 'answers', title: 'Security questionnaires', tile: 'ISO 27001 certified', tag: 'Security', starter: 'security-questionnaire-answers',
    wrong: 'Yes, we hold ISO 27001.', fix: 'Still in progress', owner: 'Security / GRC', cost: 'Failed audit, stalled deals' },
  { id: 'people', group: 'answers', title: 'People policies', tile: 'Leave carries over', tag: 'People', starter: 'people-policies',
    wrong: 'Unused leave carries over in full.', fix: '5 days at most', owner: 'People ops', cost: 'HR disputes' },
  { id: 'migration', group: 'agents', pattern: true, title: 'AI-run data migration', tile: 'Old NVL() rule', tag: 'Migration', starter: 'data-warehouse-kb',
    href: '/patterns/sql-migration/', kicker: 'Strongest agent example', stamp: 'Pattern + starter rulebook',
    lead: 'The agent does the work. Skill Monster guards its rulebook.',
    wrong: 'Translate NVL() the old way.', fix: 'Broke month-end totals', owner: 'Migration lead', cost: 'Rework after cutover' },
  { id: 'engineering', group: 'agents', title: 'Engineering house rules', tile: 'v1 payments client', tag: 'Engineering', starter: 'engineering-house-rules',
    kicker: 'Coding agents', stamp: 'Ready-made starter', lead: 'Coding agents follow this year’s house rules, not last year’s.',
    wrong: 'Use the v1 payments client.', fix: 'Deprecated', owner: 'Platform team', cost: 'Broken pull requests' },
].filter(u => !u.pattern || config.patterns);

// The use-case framing at the top of each starter page.
const STARTER_FRAME = {
  'product-analytics-kb': { group: 'answers', wrong: 'Active users: 48,200', fix: 'Actual: test accounts are excluded', usedBy: 'product, finance and leadership', cost: 'Bad board numbers', costSub: 'Every team quotes a different figure' },
  'data-warehouse-kb': { group: 'answers', wrong: 'Q3 revenue includes refunds.', fix: 'Actual: revenue is net of refunds', usedBy: 'finance, operations and data', cost: 'Numbers that don’t reconcile', costSub: 'Month-end close slips' },
  'customer-support-answers': { group: 'answers', wrong: 'Refunds are allowed for 60 days.', fix: 'Actual: the limit is 30 days', usedBy: 'the help bot, agents and billing', cost: 'Refunds the policy never allowed', costSub: 'Promises the company has to keep' },
  'pricing-and-packaging': { group: 'answers', wrong: 'Pro is $49 a seat.', fix: 'Actual: retired last quarter', usedBy: 'sales, solutions and RevOps', cost: 'Quotes you can’t honour', costSub: 'Discounts nobody approved' },
  'security-questionnaire-answers': { group: 'answers', wrong: 'Yes, we hold ISO 27001.', fix: 'Actual status: in progress', usedBy: 'sales, legal and GRC', cost: 'Failed audit, stalled deals', costSub: 'Wrong claims in buyer RFPs' },
  'people-policies': { group: 'answers', wrong: 'Unused leave carries over in full.', fix: 'Actual: 5 days at most', usedBy: 'every employee', cost: 'HR disputes', costSub: 'Answers HR has to walk back' },
  'engineering-house-rules': { group: 'agents', wrong: 'Use the v1 payments client.', fix: 'Actual: deprecated, use v2', usedBy: 'every coding agent', cost: 'Broken pull requests', costSub: 'Review time spent on old patterns' },
};
const GROUP = { answers: ['Answers people ask', '/use-cases/#answers'], agents: ['Work AI agents do', '/use-cases/#agents'] };
const ucHref = u => u.href ?? `/starters/${u.starter}/`;
const ownerIc = '<svg class="ic-xs" role="img" aria-label="Owner"><use href="#ic-user"/></svg>';

const UC_TOKENS = {
  UC_COUNT: () => String(USE_CASES.length),
  // Home strip: the five answer use cases plus one agent tile (the migration pattern when it is published).
  UC_TILES: () => {
    const agent = USE_CASES.find(u => u.group === 'agents' && u.pattern) ?? USE_CASES.find(u => u.id === 'engineering');
    return [...USE_CASES.filter(u => u.group === 'answers'), agent].map(u => `        <a class="uc-mini${u.group === 'agents' ? ' uc-mini-agent' : ''}" href="${ucHref(u)}">
          <span class="uc-mini-line"><s class="strike-bite">${esc(u.tile)}</s></span>
          <span class="uc-mini-own">${ownerIc}<span>${u.group === 'agents' ? 'Agent · ' : ''}${esc(u.tag)}</span><span class="uc-mini-arr" aria-hidden="true">→</span></span>
        </a>`).join('\n');
  },
  UC_ROWS: () => USE_CASES.filter(u => u.group === 'answers').map(u => `        <div class="uc-row" role="listitem">
          <div class="uc-row-title"><a href="${ucHref(u)}"><strong>${esc(u.title)}</strong></a></div>
          <div class="uc-row-wrong"><s class="strike-bite">"${esc(u.wrong)}"</s><span class="uc-row-fix">${esc(u.fix)}</span></div>
          <div class="uc-row-meta"><span class="uc-owner">${esc(u.owner)}</span><span class="uc-row-cost">${esc(u.cost)}</span></div>
          <div class="uc-row-actions">
            <a class="uc-row-go" href="${ucHref(u)}">Starter →</a>
            <a class="uc-row-pilot" href="#start">Pilot this</a>
          </div>
        </div>`).join('\n'),
  UC_AGENTS: () => USE_CASES.filter(u => u.group === 'agents').map((u, i) => {
    const feat = i === 0;
    const card = `<article class="uc-agent-card ${feat ? 'uc-agent-feat bite-corner' : 'uc-agent-sec'}">
            <div class="uc-agent-top">
              <span class="px-label px-pill ${feat && u.pattern ? 'px-pill-monster' : 'px-pill-ink'}">${esc(u.kicker)}</span>
              <span class="stamp-dark">${esc(u.stamp)}</span>
            </div>
            <div class="uc-agent-feat-in">
              <div class="uc-agent-col">
                <h3>${esc(u.title)}</h3>
                <p class="uc-agent-lead">${esc(u.lead)}</p>
              </div>
              <div class="uc-agent-col">
                <div class="uc-agent-wrong"><s class="strike-bite">"${esc(u.wrong)}"</s><span>${esc(u.fix)}</span></div>
                <dl class="uc-agent-meta">
                  <div><dt>Owner</dt><dd>${esc(u.owner)}</dd></div>
                  <div><dt>Cost</dt><dd>${esc(u.cost)}</dd></div>
                </dl>
              </div>
            </div>
            <div class="uc-agent-foot">
              ${feat ? '<span class="m-tile m-tile-md"><svg class="m-30" aria-hidden="true"><use href="#m-chewing"/></svg></span>\n              ' : ''}<div class="uc-agent-actions">
                <a class="uc-agent-link" href="${ucHref(u)}">${u.pattern ? 'Read the pattern' : 'Starter'} →</a>
                <a class="uc-agent-pilot" href="#start">Pilot this →</a>
              </div>
            </div>
          </article>`;
    return feat ? `        <div class="bite-wrap-m">\n          ${card}\n        </div>` : `        ${card}`;
  }).join('\n'),
};

// Starter pages: the use-case framing for sponsors on top, the fast-start kit for skill owners and engineers below.
function starterPage(s) {
  const f = STARTER_FRAME[s.id] ?? { group: 'answers', wrong: '', fix: '', usedBy: s.for, cost: '', costSub: '' };
  const [groupName, groupHref] = GROUP[f.group];
  const sections = s.sections.map(sec => {
    const blanks = (sec.template ?? '').includes('Not defined yet:');
    return `<li><span class="kit-tag${blanks ? ' kit-tag-m' : ''}">${blanks ? 'Blanks' : 'Fill-in'}</span> ${esc(sec.title)}</li>`;
  });
  const questions = s.interview.map((q, i) => `<li><strong>Q${i + 1}:</strong> ${esc(q.question)}</li>`);
  const tests = s.tests.map(t => `<li><strong>${esc(t.id)}:</strong> ${esc(t.question)}</li>`);
  const kit = (num, label, title, items, full, fullLabel) => `<div class="kit-card">
          <span class="px-label t-dim">${num} · ${label}</span>
          <h3>${title}</h3>
          <ul class="kit-list">
${items.slice(0, 4).join('\n')}
          </ul>${items.length > 4 ? `
          <details class="kit-more"><summary>${fullLabel}</summary>${full}</details>` : ''}
        </div>`;
  const testTable = `<ul>${s.tests.map(t => `<li><strong>${esc(t.id)}</strong> ${esc(t.question)}<br>${testExpectation(s, t)}</li>`).join('')}</ul>`;
  const src = `
  <section class="web-band hero-band" aria-labelledby="st-h1">
    <div class="web-in">
      <nav class="crumb" aria-label="Breadcrumb">
        <a href="/use-cases/">← Use cases</a>
        <span class="crumb-mid" aria-hidden="true">/</span>
        <a class="crumb-mid" href="${groupHref}">${groupName}</a>
        <span aria-hidden="true">/</span>
        <span>${esc(s.title)}</span>
      </nav>
      <div class="pilot-title-lock">
        <span class="m-tile m-tile-sm"><svg class="m-22" aria-hidden="true"><use href="#m-egg"/></svg></span>
        <span class="px-label px-pill px-pill-monster">Ready-made starter</span>
      </div>
      <div class="st-meta">
        <span>${s.sections.length} sections</span><span aria-hidden="true">·</span><span>${s.interview.length} questions</span><span aria-hidden="true">·</span><span>${s.tests.length} guard tests</span>
      </div>
      <h1 id="st-h1" class="hero-h1">${esc(s.title)}</h1>
      <p class="hero-lead">${esc(s.tagline)}</p>
${f.wrong ? `      <div class="uc-frame-bar">
        <div class="uc-frame-cell uc-frame-wrong">
          <span class="uc-frame-k">Sample wrong answer</span>
          <span class="uc-frame-v"><s class="strike-bite">"${esc(f.wrong)}"</s></span>
          <span class="uc-frame-sub">${esc(f.fix)}</span>
        </div>
        <div class="uc-frame-cell">
          <span class="uc-frame-k">Owner</span>
          <span class="uc-frame-v">${esc(s.curator_hint ?? 'The team lead')}</span>
          <span class="uc-frame-sub">Used by ${esc(f.usedBy)}</span>
        </div>
        <div class="uc-frame-cell">
          <span class="uc-frame-k">Cost when wrong</span>
          <span class="uc-frame-v">${esc(f.cost)}</span>
          <span class="uc-frame-sub">${esc(f.costSub)}</span>
        </div>
      </div>` : ''}
      <div class="hero-cta-row">
        <a class="brutal-btn" href="#start">Run this in your 60-day pilot</a>
        <a class="brutal-btn brutal-btn-sec" href="#starter-kit">For engineers: starter setup ↓</a>
      </div>
    </div>
  </section>

  <section class="web-band web-band-alt" id="starter-kit" aria-labelledby="st-kit-h2">
    <div class="web-in">
      <div class="sec-head">
        <span class="px-label px-pill px-pill-ink">Fast-start kit · Live in week 1</span>
        <h2 id="st-kit-h2" class="sec-h2">Start from a real structure, not a blank file.</h2>
        <p class="sec-lead">Skipped interview answers stay visible blanks until the owner fills them, so the AI says it doesn't know instead of guessing.</p>
      </div>
      <div class="bite-wrap">
        <div class="start-term bite-corner">
          <div class="start-term-row">
            <span class="start-prompt"><span class="t-dim">$</span> <strong>${esc(cmd(`new ${s.id}`))}</strong></span>
            <button class="brutal-btn" type="button" data-copy="${esc(cmd(`new ${s.id}`))}"><svg class="ic" aria-hidden="true"><use href="#ic-copy"/></svg><span>Copy</span></button>
          </div>
          <div class="start-term-row start-chat">
            <span class="start-prompt">Or ask your assistant: <strong>"${esc(s.chat)}"</strong></span>
            <button class="cmd-copy-btn" type="button" data-copy="${esc(s.chat)}"><svg class="ic" aria-hidden="true"><use href="#ic-copy"/></svg><span>Copy</span></button>
          </div>
          <div class="start-alt">
            <span>No account, no sign-up. Plain YAML in starters/${esc(s.id)}/starter.yaml.</span>
            <a class="t-m" href="/install/">How to install →</a>
          </div>
        </div>
      </div>
      <div class="starter-kit-grid">
        ${kit('01', 'Structure', `${s.sections.length} sections included`, sections, `<ul>${sections.join('')}</ul>`, `Show all ${s.sections.length} sections +`)}
        ${kit('02', 'Setup interview', `${s.interview.length} plain questions`, questions, `<ol>${s.interview.map(q => `<li>${esc(q.question)}</li>`).join('')}</ol>`, `Show all ${s.interview.length} questions +`)}
        ${kit('03', 'Guard tests', `${s.tests.length} seeded checks`, tests, testTable, `Show all ${s.tests.length} tests and what passing means +`)}
      </div>
      <p class="uc-hub-eng">Tests run on every model in your <span class="mono">skill-monster.yaml</span>. A model that fails one stays on the last version it passed. <a href="/starters/">All starters →</a></p>
    </div>
  </section>`;
  return v5Page(`starter-${s.id}`, {
    meta: { path: `/starters/${s.id}/`, title: `${s.title} · Use cases`, description: `${s.tagline} A ready-made Skill Monster starter: ${s.sections.length} sections, a ${s.interview.length}-question setup interview and ${s.tests.length} seeded guard tests. Run it in a free 60-day pilot.` },
    src, navId: 'use-cases',
  });
}

// ---------- about, privacy, security.txt ----------
// Plain "who is behind this" and "what we collect" pages. Company web filters and security
// reviewers look for these before they trust a new domain.
function about() {
  const mail = esc(config.contactEmail);
  const body = `
<section class="web-band">
<div class="web-in stack-md prose-page">
<div class="web-title-rule">
<span class="px-label px-pill">ABOUT</span>
<h1 class="brand-h1">Who makes Skill Monster</h1>
<p class="brand-lead">Skill Monster is made by ${esc(config.company)}. It is business software: it helps companies keep the skills their AI assistants use correct, approved and tested on every model.</p>
</div>
<div class="it-sec">
<h2 class="web-sec-h">What it is</h2>
<p>An open-source command-line tool (Apache-2.0) with a paid edition for larger teams. It runs on your own computers, with no Skill Monster server and no account. Companies start with a <a href="/pilot/">free 60-day pilot</a>, then a <a href="/pricing/">yearly licence</a>.</p>
</div>
<div class="it-sec">
<h2 class="web-sec-h" id="contact">Contact</h2>
<div class="kv-list">
<div class="kv-row"><span class="kv-k">Pilots, pricing, anything else</span><span class="kv-v"><a href="mailto:${mail}">${mail}</a></span></div>
<div class="kv-row"><span class="kv-k">Security reports</span><span class="kv-v"><a href="mailto:${mail}?subject=${encodeURIComponent('Security report')}">${mail}</a>, subject "Security report". See <a href="/.well-known/security.txt">security.txt</a>.</span></div>
${config.repoPublic ? `<div class="kv-row"><span class="kv-k">Source code</span><span class="kv-v"><a href="${esc(config.repoUrl)}">${esc(config.repoUrl.replace('https://', ''))}</a></span></div>` : ''}
<div class="kv-row"><span class="kv-k">Package</span><span class="kv-v"><a href="https://www.npmjs.com/package/skill-monster">npmjs.com/package/skill-monster</a></span></div>
</div>
</div>
<div class="it-sec">
<h2 class="web-sec-h">For IT and security teams</h2>
<p>The <a href="/it-review/">IT review page</a> lists every network call the tool can make. This website sets no cookies and runs no trackers; see the <a href="/privacy/">privacy notice</a>.</p>
</div>
</div>
</section>`;
  return layout({ path: '/about/', title: 'About and contact', description: `Skill Monster is made by ${config.company}. Business software that keeps the skills your company's AI assistants use correct, approved and tested. Contact, security reports and source code.`, body });
}

function privacy() {
  const mail = esc(config.contactEmail);
  const body = `
<section class="web-band">
<div class="web-in stack-md prose-page">
<div class="web-title-rule">
<span class="px-label px-pill">PRIVACY</span>
<h1 class="brand-h1">Privacy notice</h1>
<p class="brand-lead">Short version: this website sets no cookies, runs no analytics or ad trackers, and has no sign-up. The Skill Monster tool sends nothing to us.</p>
</div>
<div class="it-sec">
<h2 class="web-sec-h">This website</h2>
<ul>
<li>No cookies, no analytics, no third-party scripts, fonts or embeds. Every file is served from skillmonster.ai.</li>
<li>Our host, Cloudflare, processes basic request data such as IP address and browser type to deliver the site and protect it from attacks, under <a href="https://www.cloudflare.com/privacypolicy/">Cloudflare's privacy policy</a>. We do not use that data to profile visitors.</li>
<li>The pilot request form does not send anything to a server. It opens an email in your own mail app, and nothing is sent until you press Send.</li>
</ul>
</div>
<div class="it-sec">
<h2 class="web-sec-h">When you email us</h2>
<p>We use your name, work email, company and message only to reply and to run your pilot. We do not sell or share it, and we delete it on request.</p>
</div>
<div class="it-sec">
<h2 class="web-sec-h">The Skill Monster tool</h2>
<p>The tool has no telemetry and no Skill Monster server. Your skills stay in your own files. The <a href="/it-review/">IT review page</a> lists the only connections it can make, each switched on by you.</p>
</div>
<div class="it-sec">
<h2 class="web-sec-h">Contact</h2>
<p>${esc(config.company)}, <a href="mailto:${mail}?subject=${encodeURIComponent('Privacy')}">${mail}</a>. To see, correct or delete what we hold about you, email us and we will reply within 30 days.</p>
<p class="sm-txt muted">Last updated ${esc(config.privacyUpdated)}.</p>
</div>
</div>
</section>`;
  return layout({ path: '/privacy/', title: 'Privacy', description: 'Skill Monster privacy notice: no cookies, no analytics or trackers on this site, no telemetry in the tool. What we keep when you email us, and how to have it deleted.', body });
}

// RFC 9116. Expires must be under a year away; the build sets it 360 days out, so any deploy refreshes it.
function securityTxt() {
  const expires = new Date(Date.now() + 360 * 864e5).toISOString().replace(/\.\d+Z$/, 'Z');
  return `Contact: mailto:${config.contactEmail}
Expires: ${expires}
Preferred-Languages: en
Canonical: ${config.origin}/.well-known/security.txt
Policy: ${config.origin}/it-review/
`;
}

// ---------- build ----------
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
assets();
const pages = {
  'index.html': v5Page('home'),
  'it-review/index.html': itReview(),
  'pricing/index.html': v5Page('pricing'),
  'pilot/index.html': v5Page('pilot'),
  'use-cases/index.html': v5Page('use-cases'),
  'install/index.html': install(),
  'starters/index.html': startersIndex(),
  'skills/metric-definitions/index.html': publicSkillSample(),
  'about/index.html': about(),
  'privacy/index.html': privacy(),
  '404.html': notFound(),
};
for (const s of starters) pages[`starters/${s.id}/index.html`] = starterPage(s);
// Pattern pages go live only when config.patterns is on (each story needs sign-off first).
if (config.patterns) pages['patterns/sql-migration/index.html'] = v5Page('pattern-migration', { navId: 'use-cases' });
for (const [rel, html] of Object.entries(pages)) write(rel, html);
write('.well-known/security.txt', securityTxt());

const urls = Object.keys(pages).filter(p => p !== '404.html').map(p => `${config.origin}/${p.replace(/index\.html$/, '')}`);
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `  <url><loc>${u}</loc></url>`).join('\n')}\n</urlset>\n`);
console.log(`Built ${Object.keys(pages).length} pages into ${path.relative(process.cwd(), out) || '.'} (install mode: ${config.install}, ${starters.length} starters)`);
