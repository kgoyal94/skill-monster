import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { Workspace, defaultConfig } from '../src/core/workspace.js';
import { ensureKey } from '../src/core/sign.js';
import { hatch } from '../src/core/starters.js';
import { release, verifyRelease } from '../src/core/release.js';
import { loadSkill } from '../src/core/skill.js';
import { openStore } from '../src/stores/index.js';
import { parseConfluenceLink, replaceInStorage } from '../src/stores/confluence.js';
import { markdownToStorage, storageToMarkdown } from '../src/stores/confluence-format.js';
import { writeMirror, readMirror, mirrorChanges, mirrorStatus } from '../src/core/mirror.js';
import { buildReport } from '../src/core/report.js';
import { scrub } from '../src/core/scrub.js';

process.env.SKILL_MONSTER_KEY_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-keys-'));
process.env.CONFLUENCE_TOKEN = 'test-token';
process.env.CONFLUENCE_EMAIL = 'curator@example.com';
const AUTH = 'Basic ' + Buffer.from('curator@example.com:test-token').toString('base64');

/**
 * A small in-memory stand-in for the Confluence Cloud REST API v2: spaces, pages looked up by
 * title, unique titles per space, version numbers that must go up by one, and one 429.
 */
function fakeConfluence() {
  const pages = new Map<string, any>();
  let n = 1000, threw429 = false;
  const stats = { requests: 0, rateLimited: 0, conflicts: 0, puts: 0 };
  const hooks: { beforePut?: (id: string) => void } = {};
  const SPACE = { id: '98304', key: 'KB', homepageId: '1000' };
  pages.set('1000', { id: '1000', title: 'KB Home', spaceId: SPACE.id, version: { number: 1 }, body: '<p>Home</p>' });
  const view = (p: any, withBody: boolean) => ({ id: p.id, title: p.title, spaceId: p.spaceId, parentId: p.parentId, status: 'current', version: { number: p.version.number }, ...(withBody ? { body: { storage: { representation: 'storage', value: p.body } } } : {}) });
  const server = http.createServer(async (req, res) => {
    stats.requests++;
    let body = ''; for await (const ch of req) body += ch;
    const send = (code: number, data: any, headers: Record<string, string> = {}) => { res.writeHead(code, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(data)); };
    if (req.headers.authorization !== AUTH) return send(401, { message: 'Unauthorized' });
    if (!threw429 && stats.requests > 4) { threw429 = true; stats.rateLimited++; return send(429, { message: 'Rate limited' }, { 'retry-after': '0' }); }
    const u = new URL(req.url!, 'http://x');
    const p = u.pathname.replace(/^\/wiki\/api\/v2/, '');
    let m;
    if (req.method === 'GET' && p === '/spaces') return send(200, { results: u.searchParams.get('keys') === SPACE.key ? [SPACE] : [] });
    if (req.method === 'GET' && p === '/pages') {
      const all = [...pages.values()].filter(x => x.spaceId === u.searchParams.get('space-id') && (!u.searchParams.has('title') || x.title === u.searchParams.get('title')));
      return send(200, { results: all.map(x => view(x, u.searchParams.get('body-format') === 'storage')), _links: {} });
    }
    if (req.method === 'POST' && p === '/pages') {
      const j = JSON.parse(body);
      if (j.spaceId !== SPACE.id) return send(404, { message: 'space not found' });
      if (j.parentId && !pages.has(j.parentId)) return send(404, { message: 'parent not found' });
      if ([...pages.values()].some(x => x.spaceId === j.spaceId && x.title === j.title)) return send(400, { message: 'A page with this title already exists' });
      if (j.body?.representation !== 'storage') return send(400, { message: 'unsupported representation' });
      const pg = { id: String(++n), title: j.title, spaceId: j.spaceId, parentId: j.parentId, version: { number: 1 }, body: j.body.value };
      pages.set(pg.id, pg);
      return send(200, view(pg, true));
    }
    if ((m = p.match(/^\/pages\/(\d+)$/))) {
      const pg = pages.get(m[1]);
      if (!pg) return send(404, { message: 'not found' });
      if (req.method === 'GET') return send(200, view(pg, u.searchParams.get('body-format') === 'storage'));
      if (req.method === 'PUT') {
        stats.puts++;
        hooks.beforePut?.(pg.id);
        const j = JSON.parse(body);
        if (j.version?.number !== pg.version.number + 1) { stats.conflicts++; return send(409, { message: 'Version conflict' }); }
        Object.assign(pg, { title: j.title, body: j.body.value, version: { number: j.version.number } });
        return send(200, view(pg, true));
      }
    }
    send(404, { message: 'not found' });
  });
  return { server, pages, stats, hooks, SPACE };
}

const fake = fakeConfluence();
await new Promise<void>(r => fake.server.listen(0, '127.0.0.1', r));
const SITE = `http://127.0.0.1:${(fake.server.address() as any).port}`;
after(() => fake.server.close());

function confluenceWorkspace(store: any) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-confluence-'));
  const cfg = defaultConfig('Acme', 'priya');
  cfg.store = store;
  cfg.models = [{ name: 'Claude', provider: 'offline', model: 'a' }];
  const ws = new Workspace(dir, cfg); ws.saveConfig(); ensureKey(ws);
  return ws;
}
const byTitle = (t: string) => [...fake.pages.values()].find(p => p.title === t);

test('Confluence site and page links resolve to site, space and parent page', () => {
  assert.deepEqual(parseConfluenceLink('https://acme.atlassian.net/wiki/spaces/KB/pages/123456789/Analytics+KB'), { site: 'https://acme.atlassian.net', space: 'KB', page: '123456789' });
  assert.deepEqual(parseConfluenceLink('acme.atlassian.net'), { site: 'https://acme.atlassian.net', space: undefined, page: undefined });
  assert.equal(parseConfluenceLink('https://acme.atlassian.net/wiki/pages/viewpage.action?pageId=42').page, '42');
  assert.throws(() => parseConfluenceLink('http://acme.atlassian.net/wiki'), /https/);
});

test('hatch, edit in Confluence, apply a fix, release and verify against a fake Confluence', async () => {
  const ws = confluenceWorkspace({ type: 'confluence', site: `${SITE}/wiki/spaces/KB/pages/1000/KB+Home`, space: '' });
  const h = await hatch(ws, 'product-analytics-kb', { warehouse: 'Snowflake', timezone: 'UTC', top_metrics: ['Weekly active users', 'Activation rate'], teams: ['Product', 'Growth'] }, { owner: 'priya' });
  assert.equal(h.tests, 4);
  assert.ok(fake.stats.rateLimited >= 1, 'the fake should have rate limited once');
  const meta = loadSkill(ws, h.meta.name);

  // Layout: home page → skill page → one page per section, titled "<skill>: <section>".
  const skillPage = byTitle(meta.name);
  assert.equal(skillPage.parentId, '1000');
  for (const id of meta.sections) assert.equal(byTitle(`${meta.name}: ${id}`)?.parentId, skillPage.id, `section page ${id}`);

  const store = openStore(ws);
  assert.match(store.describe(), /space KB, under page 1000/);
  let s = await store.readSections(meta);
  assert.match(s.events, /Source: Snowflake/);
  assert.match(s.metrics, /- Weekly active users/);

  // A curator edits the page by hand in Confluence: an info panel, a diagram macro, a task list and a table.
  const metricsPage = byTitle(`${meta.name}: metrics`);
  metricsPage.body += '<ac:structured-macro ac:name="info" ac:schema-version="1"><ac:parameter ac:name="title">Heads up</ac:parameter>'
    + '<ac:rich-text-body><p>WAU counts users with 1+ session in 7 days.</p></ac:rich-text-body></ac:structured-macro>'
    + '<ac:structured-macro ac:name="gliffy" ac:schema-version="1"><ac:parameter ac:name="name">funnel</ac:parameter></ac:structured-macro>'
    + '<ac:task-list><ac:task><ac:task-id>1</ac:task-id><ac:task-status>complete</ac:task-status><ac:task-body>Owner signed off</ac:task-body></ac:task></ac:task-list>'
    + '<table><tbody><tr><th><p>Metric</p></th><th><p>Owner</p></th></tr><tr><td><p>Activation rate</p></td><td><p>Growth</p></td></tr></tbody></table>';
  metricsPage.version.number++;
  s = await store.readSections(meta);
  assert.match(s.metrics, /> \*\*Heads up\*\*\n>\n> WAU counts users with 1\+ session in 7 days\./);
  assert.match(s.metrics, /Confluence macro "gliffy" is not read/);
  assert.match(s.metrics, /- \[x\] Owner signed off/);
  assert.match(s.metrics, /\| Metric \| Owner \|\n\| --- \| --- \|\n\| Activation rate \| Growth \|/);

  // Long SQL with characters that need escaping survives the round trip in a code macro.
  const longSql = 'select ' + Array.from({ length: 400 }, (_, i) => `col_${i}`).join(', ') + " from analytics.events where a < b and c = 'x & y' -- ]]>";
  await store.writeSection(meta, 'recipes', `# Tested recipes\n\n\`\`\`sql\n${longSql}\n\`\`\`\n`);
  assert.match(byTitle(`${meta.name}: recipes`).body, /<ac:structured-macro ac:name="code"><ac:parameter ac:name="language">sql/);
  s = await store.readSections(meta);
  assert.ok(s.recipes.includes(longSql), 'long SQL should survive the round trip');

  // An approved fix inside the panel changes only that paragraph; the panel and the diagram stay.
  // Someone saves the page while the fix is being written: the store re-reads and retries.
  let raced = false;
  fake.hooks.beforePut = id => { if (!raced && id === metricsPage.id) { raced = true; metricsPage.version.number++; } };
  await store.applyChange(meta, 'metrics', 'WAU counts users with 1+ session in 7 days.', 'WAU counts users with 1+ session in the last 7 full days.');
  fake.hooks.beforePut = undefined;
  assert.ok(fake.stats.conflicts >= 1, 'a version conflict should have been retried');
  assert.match(metricsPage.body, /<ac:structured-macro ac:name="info"[^>]*><ac:parameter ac:name="title">Heads up<\/ac:parameter><ac:rich-text-body><p>WAU counts users with 1\+ session in the last 7 full days\.<\/p>/);
  assert.match(metricsPage.body, /ac:name="gliffy"/);
  assert.match((await store.readSections(meta)).metrics, /last 7 full days/);

  // Text with formatting is fixed one block at a time.
  await store.applyChange(meta, 'metrics', '| Activation rate | Growth |', '| Activation rate | Product |');
  assert.match(metricsPage.body, /<td>Product<\/td>/);
  // A fix inside a macro Skill Monster can't rewrite is refused, and nothing changes.
  const before = metricsPage.body;
  await assert.rejects(store.applyChange(meta, 'metrics', 'Confluence macro "gliffy"', 'x'), /Could not find|can't rewrite/);
  assert.equal(metricsPage.body, before);
  // Appending keeps everything that was there.
  await store.applyChange(meta, 'metrics', '', '- Revenue excludes refunds.');
  assert.match(metricsPage.body, /ac:name="gliffy".*<ul><li>Revenue excludes refunds\.<\/li><\/ul>$/s);

  const { record } = await release(ws, h.meta.name, { version: '0.1.0' });
  assert.equal(verifyRelease(ws, h.meta.name, '0.1.0').ok, true);
  assert.ok(record.files['sections/metrics.md']);

  const report = await buildReport(ws, '0.1.0');
  assert.match(report, /Store type: confluence/);
  for (const secret of ['Snowflake', 'Weekly active users', 'select', 'priya', SITE, '127.0.0.1', ws.root]) assert.ok(!report.includes(secret), `report must not include ${secret}`);
});

test('clear fixes for a missing token, a wrong space, a wrong token and plain http', async () => {
  const ws = confluenceWorkspace({ type: 'confluence', site: SITE, space: 'NOPE' });
  await assert.rejects(hatch(ws, 'product-analytics-kb', {}, { owner: 'priya' }), /no space "NOPE"/);
  assert.equal(fs.existsSync(ws.skillDir('metric-definitions')), false, 'a failed hatch leaves nothing behind');

  const ws2 = confluenceWorkspace({ type: 'confluence', site: SITE, space: 'KB', token_env: 'SM_TEST_NO_SUCH_TOKEN' });
  await assert.rejects(openStore(ws2).readSections({ name: 'x', title: 'x', version: '0.1.0', owner: 'p', description: '', sections: ['a'] }), /Set SM_TEST_NO_SUCH_TOKEN.*--wiki confluence/s);

  process.env.SM_TEST_BAD_TOKEN = 'wrong';
  const ws3 = confluenceWorkspace({ type: 'confluence', site: SITE, space: 'KB', token_env: 'SM_TEST_BAD_TOKEN' });
  await assert.rejects(openStore(ws3).readSections({ name: 'x', title: 'x', version: '0.1.0', owner: 'p', description: '', sections: ['a'] }), /rejected the sign-in \(401\)/);

  assert.throws(() => openStore(confluenceWorkspace({ type: 'confluence', site: 'http://wiki.example.com', space: 'KB' })), /https/);
});

test('init --store confluence:<page link> fills site, space and parent page', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-init-'));
  const cli = path.resolve('src/cli/index.ts');
  execFileSync(process.execPath, ['--import', 'tsx', cli, 'init', dir, '--store', 'confluence:https://acme.atlassian.net/wiki/spaces/KB/pages/123456/Skills', '--org', 'Acme', '--curator', 'priya'], { stdio: 'pipe' });
  const yaml = fs.readFileSync(path.join(dir, 'skill-monster.yaml'), 'utf8');
  assert.match(yaml, /type: confluence/); assert.match(yaml, /site: https:\/\/acme\.atlassian\.net/); assert.match(yaml, /space: KB/); assert.match(yaml, /parent_page: "?123456"?/);
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-init-'));
  execFileSync(process.execPath, ['--import', 'tsx', cli, 'init', dir2, '--store', 'confluence:acme.atlassian.net/ANALYTICS', '--org', 'Acme', '--curator', 'priya'], { stdio: 'pipe' });
  assert.match(fs.readFileSync(path.join(dir2, 'skill-monster.yaml'), 'utf8'), /space: ANALYTICS/);
});

test('mirror to Confluence through a connector: unique titles, storage copies, and storage coming back', async () => {
  const dir0 = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-mirror-'));
  const cfg = defaultConfig('Acme', 'priya');
  cfg.store = { type: 'folder', path: 'kb' };
  cfg.models = [{ name: 'Claude', provider: 'answers', model: 'enterprise' }];
  const ws = new Workspace(dir0, cfg); ws.saveConfig(); ensureKey(ws);
  await hatch(ws, 'data-warehouse-kb', {}, { name: 'kb7', owner: 'priya' });
  const meta = loadSkill(ws, 'kb7');
  const store = openStore(ws);
  await store.writeSection(meta, 'rules', '# Calculation rules\n\n- Round down to the **cent**.\n- Use `net_amount`, never *gross*.\n\n| Rate | Value |\n|---|---|\n| Base | 10% |\n');
  const dir = path.join(ws.root, 'confluence-mirror');
  writeMirror(meta, await store.readSections(meta), dir, 'confluence');
  const mirror = fs.readFileSync(path.join(dir, 'MIRROR.md'), 'utf8');
  assert.match(mirror, /unique in a space/);
  assert.match(mirror, new RegExp(`\\| rules\\.md \\| ${meta.title}: Calculation rules \\|`));
  const html = fs.readFileSync(path.join(dir, 'confluence', 'rules.html'), 'utf8');
  assert.ok(!html.includes('<h1>'), 'the title heading is left out: the page title holds it');
  assert.match(html, /<li>Use <code>net_amount<\/code>, never <em>gross<\/em>\.<\/li>/);

  // The next read remembers the wiki.
  writeMirror(meta, await store.readSections(meta), dir);
  assert.ok(fs.existsSync(path.join(dir, 'confluence', 'rules.html')));
  assert.match(fs.readFileSync(path.join(dir, 'mirror.yaml'), 'utf8'), /wiki: confluence/);

  // The connector hands back storage format: saved over the .md file, unchanged pages are not edits.
  const current = await store.readSections(meta);
  for (const id of meta.sections) fs.writeFileSync(path.join(dir, `${id}.md`), fs.readFileSync(path.join(dir, 'confluence', `${id}.html`), 'utf8'));
  assert.deepEqual(Object.keys(mirrorChanges(readMirror(meta, dir), current)), []);
  // A real edit made in Confluence is found and comes back as Markdown.
  fs.writeFileSync(path.join(dir, 'rules.md'), html.replace('Round down to the <strong>cent</strong>.', 'Round half up to the <strong>cent</strong>.'));
  const diff = mirrorChanges(readMirror(meta, dir), current);
  assert.deepEqual(Object.keys(diff), ['rules']);
  assert.match(diff.rules, /^# Calculation rules\n\n- Round half up to the \*\*cent\*\*\./);
  assert.match(diff.rules, /\| Base \| 10% \|/);
  assert.equal(mirrorStatus(meta, dir).find(r => r.id === 'rules')!.status, 'new page');
});

test('storage format round trip: nested lists, tasks, quotes, code and escaping', () => {
  const md = '# Metrics\n\nCount **paid** seats, see [doc](https://x.example/a?b=1&c=2) and `dim_users`.\n\n- Activation\n  - Day 7 window\n- WAU < 5 & > 2\n\n1. first\n1. second\n\n- [x] done\n- [ ] open\n\n> Refunds lag 2 days\n\n```sql\nselect 1\n```\n\n---\n';
  const st = markdownToStorage(md);
  assert.match(st, /<ul><li>Activation<ul><li>Day 7 window<\/li><\/ul><\/li><li>WAU &lt; 5 &amp; &gt; 2<\/li><\/ul>/);
  assert.match(st, /<a href="https:\/\/x\.example\/a\?b=1&amp;c=2">doc<\/a>/);
  assert.equal(storageToMarkdown(st), md);
  assert.equal(replaceInStorage('<p>Price is $5</p>', 'Price is $5', 'Price is $& more'), '<p>Price is $&amp; more</p>');
});

test('Atlassian API tokens are scrubbed', () => {
  const r = scrub('token for the wiki ATATT3xFfGF0abcdefghijklmnopqrstuvwxyz0123456789 ok');
  assert.ok(!r.text.includes('ATATT3x'));
});
