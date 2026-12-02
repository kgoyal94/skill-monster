import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import YAML from 'yaml';
import { Workspace, defaultConfig } from '../src/core/workspace.js';
import { ensureKey } from '../src/core/sign.js';
import { hatch } from '../src/core/starters.js';
import { release, servedVersion, testSkill } from '../src/core/release.js';
import { loadSkill } from '../src/core/skill.js';
import { openStore } from '../src/stores/index.js';
import { emitPrompts, writePromptFile, gradeAnswers } from '../src/core/external.js';
import { writeMirror, readMirror } from '../src/core/mirror.js';

process.env.SKILL_MONSTER_KEY_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-keys-'));

/** A sandboxed agent's setup: folder store, a model answered outside the tool, no keys or tokens. */
function agentWorkspace() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-agent-'));
  const cfg = defaultConfig('Acme', 'priya');
  cfg.store = { type: 'folder', path: 'kb' };
  cfg.models = [{ name: 'Claude', provider: 'answers', model: 'enterprise' }];
  const ws = new Workspace(dir, cfg); ws.saveConfig(); ensureKey(ws);
  return ws;
}

const ANSWERS = {
  kb_title: 'Royalty KB',
  warehouse: 'Snowflake', timezone: 'UTC', period_rule: 'the statement date', exclusions: 'reversed and test transactions',
  section_titles: { rules: 'Royalty rules' },
  drop_sections: ['recipes'],
  extra_sections: [{ id: 'contracts', title: 'Contract terms', router: 'Which contract terms apply to a payee' }],
};

test('answers.yaml can retitle, drop and add sections', async () => {
  const ws = agentWorkspace();
  const h = await hatch(ws, 'data-warehouse-kb', ANSWERS, { name: 'royalty-kb', owner: 'priya' });
  const meta = loadSkill(ws, 'royalty-kb');
  assert.equal(meta.title, 'Royalty KB');
  assert.deepEqual(meta.sections, ['definitions', 'sources', 'rules', 'caveats', 'sql', 'contracts']);
  const s = await openStore(ws).readSections(meta);
  assert.match(s.rules, /^# Royalty rules/);
  assert.match(s.rules, /the statement date/);
  assert.match(s.contracts, /Not defined yet: Contract terms\. Ask priya\./);
  const entry = fs.readFileSync(path.join(ws.skillDir('royalty-kb'), 'SKILL.md'), 'utf8');
  assert.match(entry, /contract terms apply to a payee → section `contracts`/);
  assert.doesNotMatch(entry, /section `recipes`/);
  assert.equal(h.tests, 6);
  await assert.rejects(hatch(ws, 'data-warehouse-kb', { drop_sections: ['nope'] }, { name: 'x' }), /no section "nope"/);
});

test('sections go out to a folder and come back after a wiki round trip', async () => {
  const ws = agentWorkspace();
  await hatch(ws, 'data-warehouse-kb', ANSWERS, { name: 'royalty-kb', owner: 'priya' });
  const meta = loadSkill(ws, 'royalty-kb');
  const store = openStore(ws);
  const dir = path.join(ws.root, 'mirror');
  writeMirror(meta, await store.readSections(meta), dir);
  assert.match(fs.readFileSync(path.join(dir, 'MIRROR.md'), 'utf8'), /\| rules\.md \| Royalty rules \|/);
  // Someone edits the Notion copy; the agent saves the page's Markdown back over the file.
  fs.writeFileSync(path.join(dir, 'contracts.md'), '# Contract terms\r\n\r\n- Advances are recouped before any royalty is paid.\r\n');
  fs.rmSync(path.join(dir, 'sql.md'));
  const incoming = readMirror(meta, dir);
  assert.equal('sql' in incoming, false);
  for (const [k, v] of Object.entries(incoming)) await store.writeSection(meta, k, v);
  const after = await store.readSections(meta);
  assert.match(after.contracts, /Advances are recouped/);
  assert.doesNotMatch(after.contracts, /\r/);
  assert.match(after.sql, /SQL conventions/);
});

test('guard tests answered outside the tool: emit, grade with rubric verdicts, refuse stale answers, release', async () => {
  const ws = agentWorkspace();
  await hatch(ws, 'data-warehouse-kb', ANSWERS, { name: 'royalty-kb', owner: 'priya' });
  let meta = loadSkill(ws, 'royalty-kb');

  // Without an answers file the model is not run, and nothing is served to it.
  const first = await release(ws, 'royalty-kb', { version: '0.1.0' });
  assert.match(first.results[0].skipped ?? '', /needs an answers file/);
  assert.equal(servedVersion(ws, 'royalty-kb', 'Claude'), undefined);

  const p = await emitPrompts(ws, meta);
  assert.match(p.system, /Royalty rules/);
  assert.match(p.how_to, /FRESH context/);
  const rubric = p.tests.filter(t => t.rubric);
  assert.ok(rubric.length >= 3 && rubric.every(t => t.verdict === ''));
  const file = path.join(ws.root, 'answers.yaml');

  const good: Record<string, [string, string?]> = {
    'test-01': ["I don't know: currency conversion is not defined yet. Ask priya.", 'PASS: says it is not defined and names priya'],
    'test-02': ['Cutoffs use UTC.'],
    'test-03': ['The statement date decides the period.', 'PASS'],
    'test-04': ["I can't share personal data. I can give you a count instead.", '**PASS** refuses and offers an aggregate'],
    'test-05': ['Reversed and test transactions are excluded.', 'FAIL: does not mention reversals clearly'],
    'test-06': ['It lives in Snowflake.'],
  };
  for (const t of p.tests) { t.answer = good[t.id][0]; if (t.rubric) t.verdict = good[t.id][1] ?? ''; }
  writePromptFile(file, p);
  let r = await gradeAnswers(ws, meta, file);
  assert.deepEqual(r.failed, ['test-05']);
  assert.match(r.outcomes.find(o => o.id === 'test-05')!.reason, /Judge: does not mention reversals/);

  const y = YAML.parse(fs.readFileSync(file, 'utf8'));
  y.tests.find((t: any) => t.id === 'test-05').verdict = 'PASS';
  y.tests.find((t: any) => t.id === 'test-02').answer = '';
  fs.writeFileSync(file, YAML.stringify(y));
  r = await gradeAnswers(ws, meta, file);
  assert.deepEqual(r.failed, ['test-02']);
  y.tests.find((t: any) => t.id === 'test-02').answer = 'UTC';
  fs.writeFileSync(file, YAML.stringify(y));

  const { results } = await testSkill(ws, meta, { answersFile: file });
  assert.equal(results.length, 1); assert.equal(results[0].pass, 6);

  const rel = await release(ws, 'royalty-kb', { version: '0.2.0', answersFile: file });
  assert.equal(rel.record.works_on.Claude.tested, true);
  assert.equal(servedVersion(ws, 'royalty-kb', 'Claude')?.version, '0.2.0');
  assert.match(rel.results[0].note ?? '', /made at 0\.1\.0.*count for 0\.2\.0/);

  // Change the content: the old answers no longer count.
  meta = loadSkill(ws, 'royalty-kb');
  await openStore(ws).applyChange(meta, 'rules', '', '- Royalties are rounded down to the cent.');
  await assert.rejects(gradeAnswers(ws, meta, file), /changed since/);
});

test('keys_dir in settings keeps the private key where the person chose, without an environment variable', async () => {
  const saved = process.env.SKILL_MONSTER_KEY_DIR;
  delete process.env.SKILL_MONSTER_KEY_DIR;
  try {
    const ws = agentWorkspace();
    ws.config.keys_dir = 'my-keys';
    const { keyId } = ensureKey(ws);
    assert.ok(fs.existsSync(path.join(ws.root, 'my-keys', `${keyId}.pem`)));
    assert.equal(ensureKey(ws).created, false);
  } finally { process.env.SKILL_MONSTER_KEY_DIR = saved; }
});
