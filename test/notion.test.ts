import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { Workspace, defaultConfig } from '../src/core/workspace.js';
import { ensureKey } from '../src/core/sign.js';
import { hatch, normalizeAnswers } from '../src/core/starters.js';
import { release, verifyRelease } from '../src/core/release.js';
import { loadSkill } from '../src/core/skill.js';
import { openStore } from '../src/stores/index.js';
import { parseNotionPageId, blocksToMarkdown, markdownToBlocks } from '../src/stores/notion.js';
import { ask } from '../src/providers/index.js';
import { buildReport } from '../src/core/report.js';

process.env.SKILL_MONSTER_KEY_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-keys-'));
process.env.NOTION_TOKEN = 'test-token';

/** A small in-memory stand-in for the Notion API: pages, block children, pagination, limits and one 429. */
function fakeNotion(rootId: string) {
  const blocks = new Map<string, any>();
  const kids = new Map<string, string[]>();
  let n = 0, threw429 = false;
  const stats = { requests: 0, rateLimited: 0 };
  const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  blocks.set(rootId, { id: rootId, type: 'child_page', child_page: { title: 'Root' } }); kids.set(rootId, []);
  const add = (parent: string, b: any) => {
    const nb = { ...b, id: id() };
    const inner = nb[nb.type]?.children; if (inner) delete nb[nb.type].children;
    for (const rt of Object.values(nb[nb.type] ?? {}).filter(Array.isArray) as any[][]) {
      if (rt.length > 100 || rt.some((t: any) => (t.text?.content ?? '').length > 2000)) throw new Error('rich text over limit');
    }
    for (const c of nb.table_row?.cells ?? []) if (c.some((t: any) => t.text.content.length > 2000)) throw new Error('cell over limit');
    blocks.set(nb.id, nb); kids.set(nb.id, []); kids.get(parent)!.push(nb.id);
    for (const c of inner ?? []) add(nb.id, c);
    return nb;
  };
  const view = (b: any) => {
    const v = JSON.parse(JSON.stringify(b));
    for (const rt of Object.values(v[v.type] ?? {}).filter(Array.isArray) as any[][]) for (const t of rt) if (t.text) t.plain_text = t.text.content;
    for (const c of v.table_row?.cells ?? []) for (const t of c) t.plain_text = t.text.content;
    v.has_children = (kids.get(b.id) ?? []).length > 0;
    return v;
  };
  const server = http.createServer(async (req, res) => {
    stats.requests++;
    let body = ''; for await (const ch of req) body += ch;
    const send = (code: number, data: any, headers: Record<string, string> = {}) => { res.writeHead(code, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(data)); };
    if (req.headers.authorization !== 'Bearer test-token') return send(401, { code: 'unauthorized' });
    if (!threw429 && stats.requests > 3) { threw429 = true; stats.rateLimited++; return send(429, { code: 'rate_limited' }, { 'retry-after': '0' }); }
    const u = new URL(req.url!, 'http://x');
    let m;
    try {
      if (req.method === 'GET' && (m = u.pathname.match(/^\/pages\/(.+)$/))) return blocks.has(m[1]) ? send(200, { id: m[1] }) : send(404, { code: 'object_not_found' });
      if (req.method === 'POST' && u.pathname === '/pages') {
        const j = JSON.parse(body); const parent = j.parent.page_id;
        if (!blocks.has(parent)) return send(404, { code: 'object_not_found' });
        const b = add(parent, { type: 'child_page', child_page: { title: j.properties.title.title[0].text.content } });
        return send(200, { id: b.id });
      }
      if ((m = u.pathname.match(/^\/blocks\/([^/]+)\/children$/))) {
        if (!blocks.has(m[1])) return send(404, { code: 'object_not_found' });
        if (req.method === 'GET') {
          const all = kids.get(m[1])!; const start = Number(u.searchParams.get('start_cursor') ?? 0); const size = 3;
          return send(200, { results: all.slice(start, start + size).map(k => view(blocks.get(k))), has_more: start + size < all.length, next_cursor: String(start + size) });
        }
        if (req.method === 'PATCH') { for (const c of JSON.parse(body).children) add(m[1], c); return send(200, {}); }
      }
      if ((m = u.pathname.match(/^\/blocks\/([^/]+)$/))) {
        if (req.method === 'DELETE') { for (const l of kids.values()) { const i = l.indexOf(m[1]); if (i >= 0) l.splice(i, 1); } blocks.delete(m[1]); return send(200, {}); }
        if (req.method === 'PATCH') { const b = blocks.get(m[1]); Object.assign(b[b.type], JSON.parse(body)[b.type]); return send(200, {}); }
      }
      send(404, { code: 'object_not_found' });
    } catch (e) { send(400, { code: 'validation_error', message: (e as Error).message }); }
  });
  return { server, blocks, kids, stats, add };
}

const ROOT = '1a2b3c4d-5e6f-4a1b-8c2d-3e4f5a6b7c8d';
const fake = fakeNotion(ROOT);
await new Promise<void>(r => fake.server.listen(0, '127.0.0.1', r));
process.env.SKILL_MONSTER_NOTION_API = `http://127.0.0.1:${(fake.server.address() as any).port}`;
after(() => fake.server.close());

function notionWorkspace(root: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-notion-'));
  const cfg = defaultConfig('Acme', 'priya');
  cfg.store = { type: 'notion', root_page: root };
  cfg.models = [{ name: 'Claude', provider: 'offline', model: 'a' }];
  const ws = new Workspace(dir, cfg); ws.saveConfig(); ensureKey(ws);
  return ws;
}

test('Notion page links and ids both resolve to the page id', () => {
  assert.equal(parseNotionPageId('https://www.notion.so/acme/Metrics-KB-1a2b3c4d5e6f4a1b8c2d3e4f5a6b7c8d?pvs=4'), ROOT);
  assert.equal(parseNotionPageId('1a2b3c4d5e6f4a1b8c2d3e4f5a6b7c8d'), ROOT);
  assert.equal(parseNotionPageId(ROOT), ROOT);
  assert.throws(() => parseNotionPageId('my kb'), /not a Notion page id/);
});

test('answers files may use YAML lists and numbers', () => {
  assert.deepEqual(normalizeAnswers({ top_metrics: ['WAU', ' Activation '], teams: ['Product', 'Growth'], timezone: 'UTC', n: 5, empty: '', none: null }),
    { top_metrics: 'WAU\nActivation', teams: 'Product\nGrowth', timezone: 'UTC', n: '5' });
});

test('hatch, edit in Notion, release and verify against a fake Notion, through a rate limit', async () => {
  const ws = notionWorkspace(`https://www.notion.so/acme/KB-${ROOT.replace(/-/g, '')}`);
  const h = await hatch(ws, 'product-analytics-kb', { warehouse: 'Snowflake', timezone: 'UTC', top_metrics: ['Weekly active users', 'Activation rate'], teams: ['Product', 'Growth'] }, { owner: 'priya' });
  assert.equal(h.tests, 4);
  assert.ok(fake.stats.rateLimited >= 1, 'the fake should have rate limited once');
  const meta = loadSkill(ws, h.meta.name);
  assert.deepEqual(meta.teams, ['Product', 'Growth']);
  const store = openStore(ws);
  let s = await store.readSections(meta);
  assert.match(s.events, /Source: Snowflake/);
  assert.match(s.metrics, /- Weekly active users/);

  // A curator edits the page by hand in Notion: a toggle with nested bullets and a table.
  const skillPage = fake.kids.get(ROOT)!.find(k => fake.blocks.get(k).child_page?.title === h.meta.name)!;
  const metricsPage = fake.kids.get(skillPage)!.find(k => fake.blocks.get(k).child_page?.title === 'metrics')!;
  const rt = (s: string) => [{ type: 'text', text: { content: s } }];
  fake.add(metricsPage, { type: 'toggle', toggle: { rich_text: rt('Weekly active users'), children: [{ type: 'bulleted_list_item', bulleted_list_item: { rich_text: rt('Counts users with 1+ session in 7 days') } }] } });
  fake.add(metricsPage, { type: 'table', table: { table_width: 2, has_column_header: true, children: [
    { type: 'table_row', table_row: { cells: [rt('Metric'), rt('Owner')] } },
    { type: 'table_row', table_row: { cells: [rt('Activation rate'), rt('Growth')] } }] } });
  s = await store.readSections(meta);
  assert.match(s.metrics, /- Weekly active users\n {2}- Counts users with 1\+ session in 7 days/);
  assert.match(s.metrics, /\| Metric \| Owner \|\n\| --- \| --- \|\n\| Activation rate \| Growth \|/);

  // Long SQL is split across rich text items instead of being cut off.
  const longSql = 'select ' + Array.from({ length: 400 }, (_, i) => `col_${i}`).join(', ') + ' from analytics.events';
  await store.writeSection(meta, 'recipes', `# Tested recipes\n\n\`\`\`sql\n${longSql}\n\`\`\`\n`);
  s = await store.readSections(meta);
  assert.ok(s.recipes.includes(longSql), 'long SQL should survive the round trip');

  await store.applyChange(meta, 'metrics', 'Counts users with 1+ session in 7 days', 'Counts users with 1+ session in the last 7 full days');
  assert.match((await store.readSections(meta)).metrics, /last 7 full days/);

  const { record } = await release(ws, h.meta.name, { version: '0.1.0' });
  assert.equal(verifyRelease(ws, h.meta.name, '0.1.0').ok, true);
  assert.ok(record.files['sections/metrics.md']);

  const report = await buildReport(ws, '0.1.0');
  assert.match(report, /Guard tests: 4/);
  for (const secret of ['Snowflake', 'Weekly active users', 'select', 'priya', ROOT, ws.root]) assert.ok(!report.includes(secret), `report must not include ${secret}`);
});

test('a root page the integration cannot see gives a clear fix', async () => {
  const ws = notionWorkspace('ffffffffffffffffffffffffffffffff');
  await assert.rejects(hatch(ws, 'product-analytics-kb', {}, { owner: 'priya' }), /Share the root page with your integration/);
  assert.equal(fs.existsSync(ws.skillDir('metric-definitions')), false, 'a failed hatch leaves nothing behind, so it can be re-run');
});

test('markdown tables and to-dos become Notion blocks', () => {
  const b = markdownToBlocks('| a | b |\n|---|---|\n| 1 | 2 |\n- [x] done');
  assert.equal(b[0].type, 'table'); assert.equal(b[0].table.children.length, 2); assert.equal(b[1].type, 'to_do');
  assert.equal(blocksToMarkdown([{ type: 'divider', divider: {} }]), '---\n');
});

test('the command provider runs a local program with the system prompt in a file', async () => {
  const script = "const fs=require('fs');const sys=fs.readFileSync(process.argv[1],'utf8');let q='';process.stdin.on('data',d=>q+=d).on('end',()=>console.log(sys.trim()+' | '+q.trim()))";
  const out = await ask({ name: 'Local', provider: 'command', model: 'x', command: [process.execPath, '-e', script, '{system_file}'] }, { system: 'RULES', user: 'question?' });
  assert.equal(out, 'RULES | question?');
  const plain = await ask({ name: 'Local', provider: 'command', model: 'x', command: [process.execPath, '-e', "let q='';process.stdin.on('data',d=>q+=d).on('end',()=>console.log(q.length>0))"] }, { system: 'RULES', user: 'q' });
  assert.equal(plain, 'true');
  await assert.rejects(ask({ name: 'Bad', provider: 'command', model: 'x', command: [process.execPath, '-e', 'process.exit(3)'] }, { system: '', user: '' }), /exited with 3/);
});
