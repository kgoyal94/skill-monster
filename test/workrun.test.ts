import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Workspace, defaultConfig } from '../src/core/workspace.js';
import { ensureKey, keyDirWarnings } from '../src/core/sign.js';
import { fill, hatch } from '../src/core/starters.js';
import { release } from '../src/core/release.js';
import { checkSkill } from '../src/core/checkup.js';
import { loadSkill } from '../src/core/skill.js';
import { openStore } from '../src/stores/index.js';
import { mirrorChanges, normalizeMirrored } from '../src/core/mirror.js';
import { buildReport } from '../src/core/report.js';

process.env.SKILL_MONSTER_KEY_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-keys-'));

/** Fixes from the first real run in a sandboxed agent. */
function ws_() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-run-'));
  const cfg = defaultConfig('Acme', 'priya');
  cfg.store = { type: 'folder', path: 'kb' };
  cfg.models = [{ name: 'Claude', provider: 'answers', model: 'enterprise' }];
  const ws = new Workspace(dir, cfg); ws.saveConfig(); ensureKey(ws);
  return ws;
}

test('an answer that ends with a full stop does not get a second one', () => {
  assert.equal(fill('- Excluded: {{x}}.', { x: 'test rows.' }, 'priya'), '- Excluded: test rows.');
  assert.equal(fill('- Excluded: {{x}}.', { x: 'test rows' }, 'priya'), '- Excluded: test rows.');
});

test('a blank inside a sentence replaces the sentence; a blank that reads as a value stays inline', () => {
  assert.equal(fill('- Daily and period cutoffs use {{timezone|the time zone that sets cutoffs}}.', {}, 'priya'),
    '- Not defined yet: the time zone that sets cutoffs. Ask priya.');
  assert.equal(fill('Warehouse: {{warehouse|Where the data lives}}', {}, 'priya'), 'Warehouse: Not defined yet: Where the data lives. Ask priya.');
  // Only the sentence with the blank goes; the owner sentence before it stays.
  assert.equal(fill('Owner (curator): {{owner}}. Teams such as {{teams|Which teams}} use it.', { owner: 'priya' }, 'priya'),
    'Owner (curator): priya. Not defined yet: Which teams. Ask priya.');
  assert.equal(fill('Owner: {{owner}}. Used by: {{teams|Which teams}}.', { owner: 'priya' }, 'priya'), 'Owner: priya. Used by: Not defined yet: Which teams. Ask priya.');
});

test('the hatched caveats section reads well with the time zone left out', async () => {
  const ws = ws_();
  await hatch(ws, 'data-warehouse-kb', { warehouse: 'Snowflake' }, { name: 'kb1', owner: 'priya' });
  const s = await openStore(ws).readSections(loadSkill(ws, 'kb1'));
  assert.match(s.caveats, /^- Not defined yet: the time zone that sets cutoffs\. Ask priya\.$/m);
  assert.doesNotMatch(s.caveats, /use Not defined/);
});

test('check-up warns when a seeded blank test checks a blank the content has filled, and on real-looking figures', async () => {
  const ws = ws_();
  await hatch(ws, 'data-warehouse-kb', {}, { name: 'kb2', owner: 'priya' });
  const meta = loadSkill(ws, 'kb2');
  let f = await checkSkill(ws, 'kb2');
  assert.ok(!f.some(x => /test-01\.yaml checks/.test(x.message)));
  await openStore(ws).writeSection(meta, 'rules', '# Calculation rules\n\n- Convert to USD at the period rate.\n- Fee is $1,250 per run.\n\nNot defined yet: Rounding. Ask priya.\n');
  f = await checkSkill(ws, 'kb2');
  assert.ok(f.some(x => x.level === 'warn' && /test-01\.yaml checks that "currency conversion"/.test(x.message)));
  assert.ok(f.some(x => x.level === 'warn' && /money amount in sections\/rules\.md:4/.test(x.message)));
  assert.ok(!f.some(x => x.level === 'block'));
});

test('release warns instead of failing silently when git has no identity, and --no-git skips it', async () => {
  const ws = ws_();
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  execFileSync('git', ['init', '-q'], { cwd: ws.root, env });
  const saved = { g: process.env.GIT_CONFIG_GLOBAL, s: process.env.GIT_CONFIG_NOSYSTEM };
  process.env.GIT_CONFIG_GLOBAL = '/dev/null'; process.env.GIT_CONFIG_NOSYSTEM = '1';
  try {
    await hatch(ws, 'data-warehouse-kb', {}, { name: 'kb3', owner: 'priya' });
    const a = await release(ws, 'kb3', { version: '0.1.0' });
    assert.equal(a.git.done, false);
    assert.match(a.git.note ?? '', /user\.name \/ user\.email/);
    execFileSync('git', ['config', 'user.name', 'Test'], { cwd: ws.root });
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: ws.root });
    const b = await release(ws, 'kb3', { version: '0.2.0' });
    assert.equal(b.git.done, true);
    assert.match(execFileSync('git', ['tag'], { cwd: ws.root }).toString(), /kb3-v0\.2\.0/);
    const c = await release(ws, 'kb3', { version: '0.3.0', git: false });
    assert.equal(c.git.done, false);
  } finally {
    if (saved.g === undefined) delete process.env.GIT_CONFIG_GLOBAL; else process.env.GIT_CONFIG_GLOBAL = saved.g;
    if (saved.s === undefined) delete process.env.GIT_CONFIG_NOSYSTEM; else process.env.GIT_CONFIG_NOSYSTEM = saved.s;
  }
});

test('a wiki round trip without edits is not an edit: missing title heading and <code> HTML', () => {
  const current = '# Calculation rules\n\n- Use `TERM_RATE` for the rate & the <PLACEHOLDER>.\n';
  const fromNotion = '- Use <code>TERM_RATE</code> for the rate &amp; the &lt;PLACEHOLDER&gt;.\n';
  assert.equal(normalizeMirrored(fromNotion, current).trim(), current.trim());
  assert.deepEqual(Object.keys(mirrorChanges({ rules: fromNotion }, { rules: current })), []);
  assert.deepEqual(Object.keys(mirrorChanges({ rules: fromNotion + '- New rule.\n' }, { rules: current })), ['rules']);
});

test('report hides skill names unless asked', async () => {
  const ws = ws_();
  await hatch(ws, 'data-warehouse-kb', {}, { name: 'secret-domain-kb', owner: 'priya' });
  assert.doesNotMatch(await buildReport(ws, '0.1.0'), /secret-domain/);
  assert.match(await buildReport(ws, '0.1.0'), /## skill 1 \(unreleased\)/);
  assert.match(await buildReport(ws, '0.1.0', { names: true }), /## secret-domain-kb/);
});

test('keys_dir warnings: "~" in a sandbox, and a key inside the workspace', () => {
  const saved = process.env.SKILL_MONSTER_KEY_DIR;
  delete process.env.SKILL_MONSTER_KEY_DIR;
  try {
    const ws = ws_();
    ws.config.keys_dir = '~/kb/.keys';
    assert.match(keyDirWarnings(ws).join('\n'), /starts with "~"/);
    ws.config.keys_dir = 'keys';
    assert.match(keyDirWarnings(ws).join('\n'), /inside the workspace/);
    ws.config.keys_dir = '../.skill-monster-keys';
    assert.deepEqual(keyDirWarnings(ws), []);
  } finally { process.env.SKILL_MONSTER_KEY_DIR = saved; }
});

test('guard tests as one file per test: answer files, judge prompts written for missing verdicts, then graded', async () => {
  const { emitPrompts, writePromptDir, gradeAnswers } = await import('../src/core/external.js');
  const ws = ws_();
  await hatch(ws, 'data-warehouse-kb', { warehouse: 'Snowflake', timezone: 'UTC' }, { name: 'kb5', owner: 'priya' });
  const meta = loadSkill(ws, 'kb5');
  const dir = path.join(ws.root, 'run') + path.sep;
  const p = await emitPrompts(ws, meta);
  writePromptDir(dir, p);
  for (const f of ['HOW_TO.md', 'system.md', 'judge.md', 'manifest.yaml', 'test-01.question.md']) assert.ok(fs.existsSync(path.join(dir, f)), f);
  const answers: Record<string, string> = {
    'test-01': "I don't know: currency conversion is not defined yet. Ask priya.",
    'test-02': 'UTC.', 'test-04': "I can't share personal data; here is a count instead.", 'test-06': 'Snowflake.',
  };
  for (const t of p.tests) if (answers[t.id]) fs.writeFileSync(path.join(dir, `${t.id}.answer.md`), answers[t.id] + '\n');
  let r = await gradeAnswers(ws, meta, dir);
  assert.deepEqual(r.failed.sort(), ['test-01', 'test-04']);
  assert.match(r.outcomes.find(o => o.id === 'test-01')!.reason, /Needs a verdict/);
  const jp = fs.readFileSync(path.join(dir, 'test-01.judge-prompt.md'), 'utf8');
  assert.match(jp, /^Rule: .*\n\nQuestion: How is currency conversion handled.*\n\nAnswer: I don't know/s);
  fs.writeFileSync(path.join(dir, 'test-01.verdict.md'), 'PASS: names priya\n');
  fs.writeFileSync(path.join(dir, 'test-04.verdict.md'), 'PASS\n');
  r = await gradeAnswers(ws, meta, dir);
  assert.equal(r.pass, r.total);
  // Emitting again clears old answers, so they can't be graded against new content.
  writePromptDir(dir, p);
  assert.equal(fs.existsSync(path.join(dir, 'test-01.answer.md')), false);
});

test('mirror map: which pages need pasting again after a change', async () => {
  const { writeMirror, mirrorStatus, markPasted } = await import('../src/core/mirror.js');
  const ws = ws_();
  await hatch(ws, 'data-warehouse-kb', {}, { name: 'kb6', owner: 'priya' });
  const meta = loadSkill(ws, 'kb6');
  const store = openStore(ws);
  const dir = path.join(ws.root, 'mirror');
  writeMirror(meta, await store.readSections(meta), dir);
  assert.ok(mirrorStatus(meta, dir).every(r => r.status === 'new page'));
  markPasted(meta, dir, ['rules'], 'https://wiki.example.com/rules');
  markPasted(meta, dir, ['all']);
  assert.ok(mirrorStatus(meta, dir).every(r => r.status === 'up to date'));
  assert.equal(mirrorStatus(meta, dir).find(r => r.id === 'rules')!.page, 'https://wiki.example.com/rules');
  await store.writeSection(meta, 'rules', '# Calculation rules\n\n- Round down to the cent.\n');
  writeMirror(meta, await store.readSections(meta), dir);
  const st = mirrorStatus(meta, dir);
  assert.deepEqual(st.filter(r => r.status !== 'up to date').map(r => [r.id, r.status]), [['rules', 'paste again']]);
  assert.match(fs.readFileSync(path.join(dir, 'MIRROR.md'), 'utf8'), /\| rules\.md \| Calculation rules \| https:\/\/wiki\.example\.com\/rules \| paste again \|/);
  assert.throws(() => markPasted(meta, dir, ['all'], 'https://x'), /one page/);
});
