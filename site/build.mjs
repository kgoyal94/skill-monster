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
const NAV = [['/', 'Overview'], ['/pricing/', 'Pricing'], ['/install/', 'Get started'], ['/starters/', 'Starter skills'], ['/it-review/', 'IT review']];
const pilotMail = `mailto:${config.contactEmail}?subject=${encodeURIComponent('Skill Monster pilot')}`;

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
<a class="sm-badge" href="/" aria-label="Skill Monster home">${tile('hungry')}<span class="disp">Skill Monster</span></a>
<nav class="web-nav-links" aria-label="Site">
${nav}
</nav>
<div class="web-nav-meta mono"><span>Open-source core</span><span>Free 60-day pilot</span></div>
</div>
</header>
<main id="main">
${body}
</main>
<footer class="web-foot">
<div class="web-foot-in">
<div class="web-foot-links">
<a href="/pricing/">Pricing</a><a href="/pilot/">Start a pilot</a><a href="/install/">Get started</a><a href="/starters/">Starter skills</a><a href="/it-review/">IT review</a><a href="/skills/metric-definitions/">Sample public page</a>${source}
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
  ['Colleagues can report a wrong answer from chat', 'Report from chat', 'xNo', 'xNo', 'xEngineers only', '~Ad-hoc DMs', '+One message, personal data removed'],
  ['An owner reviews every change', 'Review', 'xNo', '~Sometimes', '+Via PRs', '+Yes', '+Owner sees the change in plain words'],
  ["The mistake gets a test so it can't come back", 'Test', 'xNo', 'xNo', 'xRarely', 'xNo', '+Guard test on every fix'],
  ['You can see who has the latest version', 'Who has the latest', '~Admin only', 'xUnknown', 'xLocal only', 'xUnknown', '+Shown per model'],
  ['Runs inside your company, with no new vendor to approve', 'No new vendor', '~Tied to vendor', '+Existing tool', '+Your repo', '+Internal', '+Local tool, IT can read it all'],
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

// The setup path, in order. The overview's curator tab and the install page both read this list.
const cmdBox = (c, note) => `<div class="cmd-row"><pre class="mono mono-box">${esc(c)}</pre>${copyBtn(c, 'btn btn-sm')}</div>${note ? `<p class="sm-txt muted cmd-note">${note}</p>` : ''}`;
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
<p class="sm-txt muted">Want people to flag wrong answers straight from Slack? You can run your own Slack app with <span class="mono">${esc(cmd('slack run'))}</span>${config.repoPublic ? `; see <a href="${config.repoUrl}/blob/main/docs/slack.md">the Slack guide</a>` : ''}.</p>`,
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
<section class="web-band hero-grid">
<div class="web-in">
<div class="brand-hero">
<div>
<span class="px-label px-pill px-pill-monster">GET STARTED · v${esc(VERSION)}</span>
<h1 class="brand-h1">Set it up one step at a time.</h1>
<p class="brand-lead">Five steps, in order. Each one ends with something working, so you can stop after any of them. Step 1 needs no keys and sends nothing anywhere.</p>
${isNpm ? '' : `<div class="callout callout-warn mt-md"><span class="dot dot-warn mt-sm"></span><div><strong>Not on npm yet.</strong> Today it installs from a packed file. The day the repo opens, this page switches to <span class="mono">npx skill-monster init</span>.</div></div>`}
<div class="need-box mt-md">
<span class="section-label">You'll need</span>
<ul>
<li>Node 20 or later</li>
<li>A folder, ideally a Git repo your team can read</li>
<li>Later, for step 3: model API keys, or a login such as Claude Code</li>
</ul>
</div>
</div>
<div class="bite-wrap-m install-hero-card">
<div class="specimen-box bite-corner">
${m('egg', 'm-88', 'A pixel monster hatching from an egg')}
<span class="px-label px-pill px-pill-monster">READY TO HATCH</span>
<div class="mono xs-txt t-dim">Free · Apache-2.0 · No sign-up</div>
</div>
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

// Sources behind the numbers on the overview. Vendor surveys, so the copy says who ran them.
const SRC = {
  standard: 'https://www.anthropic.com/news/donating-agent-skills-to-the-agentic-ai-foundation',
  onetrust: 'https://www.onetrust.com/resources/onetrust-2026-ai-ready-governance-report/',
  gravitee: 'https://techcrunch.com/sponsor/gravitee/ai-agents-just-doubled-inside-the-enterprise-confidence-rose-faster-than-control-did/',
};

// How company AI grows up. The overview's "why now" rests on this ladder.
const STAGES = [
  ['01', 'People chat with AI', 'Everyone prompts on their own.', 'Misleads one person, once.', 'Nobody needs to.', false],
  ['02', 'Teams teach AI the business', 'Shared skills: metric definitions, refund rules, pricing, code rules.', 'Misleads everyone who asks, every time.', 'Usually nobody.', true],
  ['03', 'Agents act on it', 'Agents query data, answer customers and open pull requests from the same skills.', 'Becomes a wrong action, with no human in the loop.', 'Must be someone, with a record, before agents act alone.', false],
];

// Role tabs at the bottom of the overview: each reader gets their own next step.
function roleTabs() {
  const tabs = [
    ['sponsor', 'I sponsor AI rollout', `<h3>Start with one skill, one owner, a 60-day pilot.</h3>
<ol class="next-list">
<li><strong>Pick one area where AI answers matter and are often wrong.</strong> Metric definitions, support answers and pricing rules are the usual first picks.</li>
<li><strong>Name its owner:</strong> the person people already ask when the numbers look odd. They become the skill's curator.</li>
<li><strong>Agree what success looks like before day 0,</strong> for example three skills live and fixes closed within a week. <span class="mono">skill-monster pilot report</span> measures exactly that, in counts only, so it's safe to forward.</li>
</ol>
<div class="flex-row mt-md"><a class="brutal-btn" href="/pilot/">Start a pilot →</a><button class="brutal-btn brutal-btn-sec" type="button" data-copy="${config.origin}/install/"><span>Copy the setup link for your curator</span></button><a class="brutal-btn brutal-btn-sec" href="/it-review/">Send IT the review page →</a></div>`],
    ['curator', 'I own a skill', `<h3>Five steps. Each one ends with something working.</h3>
<ol class="next-list">
${INSTALL_STEPS.map(s => `<li><strong>${s.title}</strong> <span class="muted">(${s.time})</span> ${s.short}</li>`).join('\n')}
</ol>
<div class="flex-row mt-md"><a class="brutal-btn" href="/install/">Start step 1 →</a><a class="brutal-btn brutal-btn-sec" href="/starters/">Browse starter skills</a></div>`],
    ['it', 'I review it for IT', `<h3>A local tool, not a new vendor.</h3>
<ul class="next-list">
<li><strong>Runs on your machines.</strong> A command-line tool and a local web page. No Skill Monster server, account or telemetry.</li>
<li><strong>Calls only what you configure:</strong> the model providers you list, with your keys, and Notion, Airtable, Confluence or a chat webhook only if you choose them.</li>
<li><strong>Every change is on the record.</strong> Versions are signed, and reports of wrong answers lose secrets and personal data before they're saved.</li>
</ul>
<div class="flex-row mt-md"><a class="brutal-btn" href="/it-review/">Read the IT review page →</a>${config.repoPublic ? `<a class="brutal-btn brutal-btn-sec" href="${config.repoUrl}">Read the source</a>` : ''}</div>`],
  ];
  return tabBlock('role', tabs.map(([id, label, html]) => ({ id, label, html })), 'Your next step, by role');
}

// Accessible tabs. Without JavaScript every panel shows, stacked, with its own heading.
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

function landing() {
  const body = `
<div class="web-band hero-grid">
<div class="web-in">
<div class="hero-layout">
<div class="bite-wrap">
<div class="hero-panel bite-corner">
<span class="m-tile hero-mob-m">${m('hungry', 'm-48')}</span>
<span class="px-label px-pill">FOR COMPANIES ROLLING OUT AI</span>
<h1 class="hero-h1 mt-sm">Your AI is confidently wrong about your company. <span class="mark-hl">Skill Monster fixes it.</span></h1>
<p class="hero-lead">Your AI assistants answer from what your teams have taught them, like what a metric means or which refunds are allowed. When that's wrong, they repeat it to everyone. Skill Monster lets anyone flag the wrong answer, has an owner approve the fix, and checks it on every AI model you use before everyone gets it.</p>
<div class="flex-row">
<a class="brutal-btn" href="/pilot/">Start a free 60-day pilot</a>
<a class="brutal-btn brutal-btn-sec" href="/install/">Try it in 5 minutes →</a>
</div>
<p class="sponsor-ask"><strong>Sponsoring this?</strong> One owner, one topic, goals agreed up front. After 60 days, read the pilot report. <a href="#role-sponsor" data-tab-go="role-sponsor">What to ask for →</a></p>
<div class="hero-facts">
<span>✓ Free 60-day pilot</span><span>✓ Runs inside your company</span><span>✓ Open-source core</span><span>✓ Works with Claude, ChatGPT, Gemini and more</span>
</div>
</div>
</div>
<div class="hero-mascot-stage">
<div class="hero-bubble bite-corner-sm" aria-hidden="true">"That's wrong."<span class="xs-txt">Feed it to the monster.</span></div>
<div class="hero-mascot-fig">${m('hungry', 'm-220', 'Skill Monster, a one-eyed pixel monster, looking hungry')}</div>
<span class="px-label px-pill px-pill-ink">WRONG ANSWERS HAVE A NATURAL PREDATOR</span>
</div>
</div>
</div>
</div>

<section class="web-band web-band-alt" aria-labelledby="tldr-h">
<div class="web-in">
<h2 id="tldr-h" class="section-label">The 30-second version</h2>
<div class="tldr-grid">
<div class="tldr-item"><span class="spec-num">THE PROBLEM</span><strong>Nobody owns what your AI knows.</strong><p>Company knowledge in AI tools has no owner and no tests. When an answer is wrong, the person who noticed has nowhere to send it, so the same mistake reaches everyone.</p></div>
<div class="tldr-item"><span class="spec-num">WHAT IT DOES</span><strong>Wrong answers get reported, fixed and checked.</strong><p>Anyone says "that's wrong" from chat. The owner of that knowledge approves the fix. It's checked on every AI model, then every assistant gets it.</p></div>
<div class="tldr-item"><span class="spec-num">WHAT IT TAKES</span><strong>One owner per topic and a 60-day pilot.</strong><p>It runs on your own laptops, repo or server, with the AI tools you already approve. The core is free and open source; companies pay for the edition with privacy mode, reports and support. <a href="/pricing/">Pricing</a></p></div>
</div>
</div>
</section>

<section class="web-band" aria-labelledby="skill-h">
<div class="web-in">
<div class="explain-grid">
<div>
<span class="px-label px-pill">NEW TO SKILLS?</span>
<h2 id="skill-h" class="web-sec-h mt-sm">A skill is onboarding docs for AI.</h2>
<p class="web-sec-lead">A skill is a short written brief that teaches an AI assistant how your company does one thing. The assistant reads it before it answers.</p>
<p class="sm-txt">Skills became an <a href="${SRC.standard}">open standard</a> in late 2025, so one skill works across Claude, OpenAI's Codex, GitHub Copilot, Cursor, Gemini CLI and more. Teams are writing them fast.</p>
<p class="sm-txt">Like onboarding docs, skills go stale, get copied and start to contradict each other, unless someone owns them. Unlike onboarding docs, an AI never says "I'm not sure this is still right."</p>
</div>
<figure class="skill-fig" aria-label="An example skill and the answer it produces">
<div class="skill-file">
<div class="skill-file-bar mono"><span>skills/metric-definitions/SKILL.md</span><span class="stamp">1.9.1</span></div>
<pre class="skill-file-body mono"><span class="t-dim"># Metric definitions</span>
<span class="t-dim">Owner: nobody listed</span>

Active customer: paid in the last 30 days.
Running balance: pending refunds stay
included until they settle.  <span class="wrong-tag">← wrong</span></pre>
</div>
<div class="skill-arrow mono" aria-hidden="true">↓ every assistant reads this</div>
<div class="skill-answer">
<div class="xs-txt muted"><strong>Maya asks:</strong> What is October's running balance for self-serve?</div>
<div class="sm-txt"><strong>Assistant:</strong> $418,920, with pending refunds included.</div>
<div class="xs-txt bite-note">Wrong, and everyone else who asks gets the same number.</div>
</div>
<figcaption class="xs-txt muted">Maya, Priya and the numbers on this page are an example.</figcaption>
</figure>
</div>
</div>
</section>

<section class="web-band web-band-alt" aria-labelledby="why-h">
<div class="web-in">
<span class="px-label px-pill">WHY NOW</span>
<h2 id="why-h" class="web-sec-h mt-sm">Why this becomes your problem this year.</h2>
<p class="web-sec-lead">You're already rolling AI out. The moment teams start sharing what AI knows, someone has to own it. Today, almost nobody does.</p>

<div class="pull-grid">
<div class="pull-card"><span class="spec-num">01 · THE PROJECT</span><strong>You're rolling AI out to every team.</strong><p>It only pays off if people act on its answers without double-checking each one. Once teams share skills, one wrong rule answers for everyone.</p></div>
<div class="pull-card"><span class="spec-num">02 · WHY IT CAN'T WAIT</span><strong>Adoption is outrunning ownership.</strong><p>87% of organisations encourage AI agents, but only 47% have governance behind them (<a href="${SRC.onetrust}">OneTrust survey, 1,200 leaders</a>). Only 7% can name who is responsible when an agent acts (<a href="${SRC.gravitee}">Gravitee survey, 750 leaders</a>).</p></div>
<div class="pull-card"><span class="spec-num">03 · WHAT TEAMS TRY</span><strong>Four things, usually all at once.</strong><p>The AI vendor's built-in projects, a wiki page, prompt files in a repo, or one person who keeps it all updated by hand.</p></div>
<div class="pull-card pull-card-bite"><span class="spec-num">04 · WHERE THEY BREAK</span><strong>No owner, no feedback, no checks.</strong><p>Each works for one vendor or one team. None tells the owner an answer was wrong, and none checks that a fix still holds after a model update.</p></div>
</div>

<h3 class="sub-h">How company AI grows up, and where ownership breaks</h3>
<ol class="stage-ladder">
${STAGES.map(([n, h, what, wrong, owner, here]) => `<li class="stage${here ? ' stage-here' : ''}">
<div class="stage-top"><span class="px-label">STAGE ${n}</span>${here ? '<span class="px-label px-pill px-pill-monster">THE TURNING POINT</span>' : ''}</div>
<h3>${h}</h3>
<p>${what}</p>
<dl class="stage-dl"><dt>A wrong answer</dt><dd>${wrong}</dd><dt>Who owns the knowledge</dt><dd>${owner}</dd></dl>
</li>`).join('\n')}
</ol>
<div class="stage-span"><span class="stage-span-line" aria-hidden="true"></span><span class="sm-badge">${tile('guarding', 'm-16-g')}<strong>Skill Monster governs stages 2 and 3</strong></span></div>

<div class="fits-row">
<span class="spec-num">WHERE IT FITS IN YOUR AI SETUP</span>
<ul>
<li><strong>Your AI council or leadership</strong> sets policy and picks which areas matter.</li>
<li><strong>IT</strong> approves the AI tools. Skill Monster uses those, and adds no new vendor.</li>
<li><strong>Skill Monster</strong> gives each knowledge area a named owner, a record of every change and a pass-rate report leadership can read.</li>
</ul>
</div>

<details class="more">
<summary>How the options compare on the six things governance needs</summary>
<div class="more-body">
<div class="alt-grid">
${ALTS.map((a, i) => `<div class="alt-card">
<h3>${a[0]}</h3>
<p>${a[1]}</p>
<div class="alt-punch">${a[2]}</div>
<div class="alt-mob-crit crit-grid">${CMP.map(r => `<div class="crit-item"><span>${r[1]}</span>${stamp(r[2 + i])}</div>`).join('')}</div>
</div>`).join('\n')}
<div class="sm-mob-card"><div class="flex-between"><span class="sm-badge">${tile('guarding', 'm-16-g')}<strong>Skill Monster</strong></span><span class="px-label px-pill px-pill-monster">BUILT FOR ALL 6</span></div><div class="crit-grid">${CMP.map(r => `<div class="crit-item"><span>${r[1]}</span>${stamp(r[6])}</div>`).join('')}</div></div>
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
</details>
</div>
</section>

<section class="web-band" aria-labelledby="how-h">
<div class="web-in">
<span class="px-label px-pill">HOW IT WORKS</span>
<h2 id="how-h" class="web-sec-h mt-sm">How a wrong answer gets eaten.</h2>
<p class="web-sec-lead">Four steps, and the person who spotted the mistake hears back when it's fixed.</p>
<ol class="loop-strip">
<li><span class="m-tile">${m('hungry', 'm-48')}</span><span class="px-label">1 · REPORT</span><strong>Anyone says "that's wrong"</strong><p>From their AI assistant or Slack. Names, passwords and amounts are removed before it goes to the skill's owner.</p></li>
<li><span class="m-tile">${m('chewing', 'm-48')}</span><span class="px-label">2 · REVIEW</span><strong>The owner approves the fix</strong><p>They see the change in plain words and add a test question so the mistake can't come back.</p></li>
<li><span class="m-tile">${m('guarding', 'm-48-g')}</span><span class="px-label">3 · TEST</span><strong>Every model is checked</strong><p>Claude, GPT, Gemini or your own. A model that fails keeps the last version it passed.</p></li>
<li><span class="m-tile">${m('full', 'm-48')}</span><span class="px-label">4 · RELEASE</span><strong>Everyone gets it, on the record</strong><p>Every assistant picks up the fix. Each version is signed: a tamper-proof record of who approved what, and why.</p></li>
</ol>
<details class="more">
<summary>See the example from start to finish</summary>
<div class="more-body">
<div class="problem-grid">
<div class="bite-wrap">
<div class="prob-card bite-corner">
<div class="prob-head prob-head-bite"><span>BEFORE · UNGUARDED</span><span class="mono">NO OWNER · NO TEST</span></div>
<div class="prob-body">
<div class="prob-q">Maya asks: "What is October's running balance for the self-serve tier?"</div>
<div>Through October 28, the self-serve running balance is <strong>$418,920</strong>. <span class="strike-bite">The 31 refunds currently marked pending ($14,260) remain included until settled.</span></div>
<div class="xs-txt muted">Maya fixes the number in her own deck. The assistant keeps giving everyone else the same wrong number.</div>
</div>
</div>
</div>
<div class="prob-card">
<div class="prob-head prob-head-monster"><span>AFTER · GUARDED</span><span class="mono">metric-definitions 1.9.2</span></div>
<div class="prob-body">
<div class="prob-q">Maya says "That's wrong, pending refunds shouldn't count." Priya, the owner, approves the fix.</div>
<div>Through October 28, the self-serve running balance is <strong>$404,660</strong>. <span class="mark-hl">Pending refunds ($14,260) are excluded as soon as issued.</span></div>
<div class="xs-txt muted">Approved and signed by Priya · test question added · checked on Claude, GPT and Gemini.</div>
</div>
</div>
</div>
<div class="beat-quote bite-corner-sm mt-md">
<span class="px-label">MAYA'S RECEIPT · 1.9.2</span>
"Your fix to the running balance rule is live for 38 people, and it works on Claude, GPT and Gemini. The other 5 get it once it passes on their model."
</div>
</div>
</details>
</div>
</section>

<section class="web-band web-band-alt" id="what-it-takes" aria-labelledby="takes-h">
<div class="web-in">
<span class="px-label px-pill">WHAT IT TAKES</span>
<h2 id="takes-h" class="web-sec-h mt-sm">What you'd be signing up for.</h2>
<p class="web-sec-lead">No new data store, and nothing leaves your company. Here's the whole list.</p>
<div class="table-box-brutal">
<table class="takes-table">
<tbody>
<tr><th scope="row">Cost</th><td><strong>A free 60-day pilot, then a yearly licence</strong> from €9,000 for up to 100 people, agreed before the pilot starts. The open-source core stays free for anyone. Running it uses a little of your existing AI usage when it checks a fix. <a href="/pricing/">Pricing →</a></td></tr>
<tr><th scope="row">People</th><td><strong>One owner per skill</strong> (we call them the curator), usually the person colleagues already ask. Approving a fix takes a few minutes in the Desk, a web page that runs on their own laptop.</td></tr>
<tr><th scope="row">IT and security</th><td><strong>No new vendor.</strong> It runs on your laptops and repo, with the AI tools you already approve. No hosted service and no telemetry. <a href="/it-review/">IT review page →</a></td></tr>
<tr><th scope="row">Time</th><td><strong>5 minutes</strong> to try it with no keys. A real first skill in one sitting, starting from a <a href="/starters/">starter</a>.</td></tr>
<tr><th scope="row">AI models</th><td>Claude, GPT, Gemini, or a model your company hosts itself. Each model only gets versions it passed.</td></tr>
<tr><th scope="row">Where knowledge lives</th><td>Where it is today: Git, a shared folder, Notion, Airtable or Confluence.</td></tr>
<tr><th scope="row">What you see</th><td>A pilot report against the goals you agreed, and a counts-only run report: corrections filed, fixes shipped, pass rate per model. Safe to share with leadership.</td></tr>
</tbody>
</table>
</div>
</div>
</section>

<section class="web-band" aria-labelledby="next-h">
<div class="web-in">
<span class="px-label px-pill px-pill-monster">NEXT STEP</span>
<h2 id="next-h" class="web-sec-h mt-sm">What to do next depends on your role.</h2>
${roleTabs()}
<div class="share-line mt-md"><span>Starting points: ${starters.map(s => `<a href="/starters/${s.id}/">${esc(s.title)}</a>`).join(' · ')}</span></div>
</div>
</section>`;
  return layout({ path: '/', title: 'Skill Monster · Your AI is confidently wrong about your company', description: 'Your AI is confidently wrong about your company. Skill Monster fixes it: anyone flags a wrong answer, an owner approves, and the fix is tested on every model. Runs inside your company. Free 60-day pilot, open-source core.', body, full: true });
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
<p class="brand-lead">Probably not a long one. Skill Monster is a free, open-source command-line tool, like <span class="mono">git</span>. It runs on your own computer, has no account and no server, and sends nothing to us. That's true of the free core and the paid edition alike. Everything a reviewer needs is on this page.</p>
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
<div><dt>Licence and cost</dt><dd>The core is Apache-2.0 and free. Companies can buy a paid edition (<a href="/pricing/">pricing</a>); its licence key is checked on your computer, with no network call.</dd></div>
<div><dt>Source code</dt><dd>${src}. It has three dependencies: <span class="mono">@modelcontextprotocol/sdk</span>, <span class="mono">yaml</span> and <span class="mono">zod</span>.</dd></div>
<div><dt>Certifications</dt><dd>No SOC 2, because there's no hosted service to certify. Managed hosting is a future Enterprise option and would get its own review.</dd></div>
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

<div class="it-sec">
<h2 class="web-sec-h">Works councils and data protection</h2>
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
<span class="spec-num">FOR § 87 BETRVG</span>
<strong>A page for your works council</strong>
<p>${config.repoPublic ? `<a href="${config.repoUrl}/blob/main/docs/PRIVACY.md">docs/PRIVACY.md</a>` : 'docs/PRIVACY.md in the package'} lists every record that touches people, in both modes, and points a works council agreement can state.</p>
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

const TIERS = [
  { name: 'Community', price: 'Free', per: 'forever', who: 'Trying it, or one team running it themselves', lic: 'Apache-2.0', items: ['CLI, assistant connector and the local Desk', 'Starter skills and guard tests on every model', 'Signed releases, corrections and receipts', 'Slack app', 'Help from the community on GitHub'], cta: ['Get started', '/install/'] },
  { name: 'Team', price: '€9,000', per: 'a year, up to 100 people', who: 'A company or business unit rolling AI out', lic: 'Commercial licence', featured: true, items: ['Everything in Community', 'Strict privacy mode for works councils and GDPR', 'Pilot and quarterly reports against agreed goals', 'Smart sorting of incoming corrections', 'Microsoft Teams app', 'Email support, next business day'], cta: ['Start a free 60-day pilot', '/pilot/'] },
  { name: 'Enterprise', price: 'From €24,000', per: 'a year, up to 500 people', who: 'Larger or regulated companies', lic: 'Commercial licence and contract', items: ['Everything in Team', 'Single sign-on and user sync', 'Audit log export', 'Managed hosting in the EU', 'Data processing agreement and your security questionnaire, filled in', 'IP indemnity and 99.5% uptime SLA on hosting'], cta: ['Talk to us', null] },
];

function pricing() {
  const card = t => `<div class="spec-item">
<span class="spec-num">${esc(t.name.toUpperCase())}${t.featured ? ' · MOST COMPANIES' : ''}</span>
<strong class="disp">${esc(t.price)}</strong>
<p class="sm-txt muted">${esc(t.per)} · ${esc(t.lic)}</p>
<p>${esc(t.who)}</p>
<ul class="next-list">${t.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>
<div class="flex-row mt-md"><a class="brutal-btn${t.featured ? '' : ' brutal-btn-sec'}" href="${t.cta[1] ?? pilotMail}">${esc(t.cta[0])}</a></div>
</div>`;
  const body = `
<section class="web-band">
<div class="web-in stack-md">
<div class="web-title-rule">
<span class="px-label px-pill">PRICING</span>
<h1 class="brand-h1">Free to try. Paid when your company relies on it.</h1>
<p class="brand-lead">The core is open source and free for anyone. Companies that roll it out across teams buy the paid edition, after a free 60-day pilot with goals you agree up front.</p>
</div>
<div class="spec-grid it-grid">
${TIERS.map(card).join('\n')}
</div>
<p class="sm-txt muted">Prices exclude VAT. Some paid features are still being built: ask what's ready today before you sign, and pay only for what's in your order form.</p>

<div>
<div class="section-label">Add-ons</div>
<div class="table-box-brutal">
<table class="resp-table">
<thead><tr><th>Add-on</th><th>Price</th><th>What you get</th></tr></thead>
<tbody>
<tr><td data-label="Add-on"><strong>Onboarding sprint</strong></td><td data-label="Price">€6,000, fixed</td><td data-label="What you get">Two weeks: three skills built from your real documents, guard tests on your models, and your curators trained.</td></tr>
<tr><td data-label="Add-on"><strong>Partner licence</strong></td><td data-label="Price">Free for consultants</td><td data-label="What you get">A sandbox, a margin on licences you resell, and a clean handover to your client's named curator.</td></tr>
</tbody>
</table>
</div>
</div>

<div>
<div class="section-label">Fair questions</div>
<div class="spec-grid it-grid">
<div class="spec-item"><span class="spec-num">WHY PAY FOR OPEN SOURCE?</span><strong>You pay for what a company needs</strong><p>The free core is enough for one team. The paid edition adds what a whole company needs: privacy mode, reports for leadership, Teams, support, and a vendor who stands behind it.</p></div>
<div class="spec-item"><span class="spec-num">WHAT IF WE STOP PAYING?</span><strong>You keep everything</strong><p>When a licence ends, your workspace runs as Community. No skill, test, release or correction is locked or deleted. Your knowledge stays in your own repo or wiki.</p></div>
<div class="spec-item"><span class="spec-num">WHAT LEAVES OUR COMPANY?</span><strong>Nothing</strong><p>The paid edition runs where the free one does: your laptops, repo or server. The licence key is checked offline. <a href="/it-review/">IT review page →</a></p></div>
</div>
</div>
</div>
</section>`;
  return layout({ path: '/pricing/', title: 'Pricing', description: 'Skill Monster pricing: a free open-source core, Team at €9,000 a year for up to 100 people, Enterprise from €24,000 a year. Every company starts with a free 60-day pilot.', body, note: 'Open-source core (Apache-2.0) · Prices exclude VAT' });
}

function pilot() {
  const body = `
<section class="web-band">
<div class="web-in stack-md">
<div class="web-title-rule">
<span class="px-label px-pill px-pill-monster">FREE 60-DAY PILOT</span>
<h1 class="brand-h1">Prove it on your own AI, in 60 days.</h1>
<p class="brand-lead">You agree what success looks like before you start. Skill Monster measures it for you. If it's met, the price you agreed on day 0 applies; if not, you walk away and keep everything.</p>
</div>
<div class="table-box-brutal">
<table class="resp-table">
<thead><tr><th>When</th><th>What happens</th></tr></thead>
<tbody>
<tr><td data-label="When"><strong>Before day 0</strong></td><td data-label="What happens">A two-page pilot agreement: free evaluation licence, confidentiality, your data stays in your systems, and the price of the paid year written in. We agree three to five success criteria with you.</td></tr>
<tr><td data-label="When"><strong>Week 1</strong></td><td data-label="What happens">Set up inside your company. You name a sponsor and a curator for each skill. Your first skill goes live from a <a href="/starters/">starter</a>.</td></tr>
<tr><td data-label="When"><strong>Weeks 2 to 6</strong></td><td data-label="What happens">People flag wrong answers, curators approve fixes, every model is checked. A 30-minute check-in each week.</td></tr>
<tr><td data-label="When"><strong>Day 45</strong></td><td data-label="What happens"><span class="mono">skill-monster pilot report</span> measures the pilot against your criteria. Counts only, safe to forward.</td></tr>
<tr><td data-label="When"><strong>Day 60</strong></td><td data-label="What happens">Criteria met: the paid year starts at the agreed price unless you cancel in writing. Not met: extend once by 30 days, or part ways and keep everything you built.</td></tr>
</tbody>
</table>
</div>

<div>
<div class="section-label">Typical success criteria</div>
<ul class="next-list">
<li>Three skills live, passing on every AI model you use</li>
<li>At least 25 people using them</li>
<li>Ten or more wrong answers fixed, with a median under five working days</li>
</ul>
</div>

<div class="callout">
<span class="dot dot-ok mt-sm"></span>
<div><strong>German company?</strong> Strict privacy mode is on for pilots, and there's a page for your works council: no record points at a person, and nothing ranks employees. <a href="/it-review/">How it handles data →</a></div>
</div>

<div class="share-line">
<span>Email <a href="${pilotMail}">${esc(config.contactEmail)}</a> with your company, roughly how many people would use it, which AI models you use, and whether you chat in Slack or Teams.</span>
<div class="flex-row"><a class="brutal-btn" href="${pilotMail}">Start a pilot</a><a class="brutal-btn brutal-btn-sec" href="/pricing/">See pricing</a></div>
</div>
</div>
</section>`;
  return layout({ path: '/pilot/', title: 'Start a free 60-day pilot', description: 'Run Skill Monster inside your company for 60 days, free, against success criteria you agree up front. Counts-only pilot report, works-council-ready privacy mode, keep everything you build.', body, note: 'Open-source core (Apache-2.0) · No cookies or tracking scripts' });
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
  const css = [fonts, ...['design.css', 'site.css', 'pages.css'].map(f => fs.readFileSync(path.join(here, 'src', f), 'utf8'))].join('\n');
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
  'pricing/index.html': pricing(),
  'pilot/index.html': pilot(),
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
