// Guard tests for code and config skills: code extraction, golden files, named checks, input files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Workspace, defaultConfig } from '../src/core/workspace.js';
import { gradeDeterministic, firstCodeBlock, firstDifference } from '../src/core/guard.js';
import { ensureKey } from '../src/core/sign.js';
import { hatch } from '../src/core/starters.js';
import { testSkill } from '../src/core/release.js';
import { checkSkill } from '../src/core/checkup.js';
import { loadSkill, loadTests } from '../src/core/skill.js';
import type { GuardTest } from '../src/core/types.js';

process.env.SKILL_MONSTER_KEY_DIR ??= fs.mkdtempSync(path.join(os.tmpdir(), 'sm-keys-'));

const node = process.execPath;
// A check that passes when the answer has no MySQL backticks, like a dialect validator would.
const NO_BACKTICKS = [node, '-e', "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{if(s.includes('`')){console.error('backtick quoting is MySQL, not Snowflake');process.exit(1)}})"];

const t = (expect: GuardTest['expect'], extra: Partial<GuardTest> = {}): GuardTest => ({ id: 'test-01', question: 'Translate', expect, ...extra });

test('extract: code grades only the first fenced block', () => {
  assert.equal(firstCodeBlock('Here:\n```sql\nSELECT 1\n```\nAnswered from x 1.0.0'), 'SELECT 1\n');
  assert.equal(firstCodeBlock('no code'), undefined);
  assert.equal(gradeDeterministic(t({ extract: 'code', exclude: ['answered'] }), '```sql\nSELECT 1\n```\nAnswered from x').pass, true);
  assert.match(gradeDeterministic(t({ extract: 'code' }), 'no code').reason, /code block/);
});

test('golden files match ignoring whitespace and report the first difference', () => {
  assert.equal(firstDifference('SELECT a,\n  b FROM t', 'SELECT a, b  FROM t\n'), '');
  const golden = t({ extract: 'code', golden: 'step1.sql' }, { golden_text: 'SELECT IFF(x, 1, 0) FROM t' });
  assert.equal(gradeDeterministic(golden, '```\nSELECT IFF(x, 1, 0)\nFROM t\n```').pass, true);
  const r = gradeDeterministic(golden, '```\nSELECT IF(x, 1, 0) FROM t\n```');
  assert.equal(r.pass, false);
  assert.match(r.reason, /Differs from step1\.sql: expected .*IFF/);
});

test('named checks run with the answer on stdin; unknown names fail closed', () => {
  const ctx = { checks: { dialect: NO_BACKTICKS } };
  assert.equal(gradeDeterministic(t({ check: 'dialect' }), 'SELECT "a" FROM t', ctx).pass, true);
  const r = gradeDeterministic(t({ check: 'dialect' }), 'SELECT `a` FROM t', ctx);
  assert.equal(r.pass, false);
  assert.match(r.reason, /Check dialect failed: backtick quoting is MySQL/);
  assert.match(gradeDeterministic(t({ check: 'rm-rf' }), 'x', ctx).reason, /No check called "rm-rf"/);
  // {answer_file} is replaced with a path holding the answer
  const viaFile = { checks: { f: [node, '-e', "process.exit(require('fs').readFileSync(process.argv[1],'utf8')==='ok'?0:3)", '{answer_file}'] } };
  assert.equal(gradeDeterministic(t({ check: 'f' }), 'ok', viaFile).pass, true);
  assert.match(gradeDeterministic(t({ check: 'f' }), 'no', viaFile).reason, /exit 3/);
});

test('a translation skill: input files, golden output and a validator, end to end on a command model', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-pipe-'));
  const cfg = defaultConfig('Acme', 'priya');
  // A stand-in "model" that always returns the same translation in a code block.
  cfg.models = [{ name: 'Coder', provider: 'command', model: 'stub', command: [node, '-e', "process.stdout.write('Translated:\\n```sql\\nSELECT IFF(paid, 1, 0) AS is_paid FROM sales\\n```\\n')"] }];
  cfg.checks = { dialect: NO_BACKTICKS };
  const ws = new Workspace(dir, cfg);
  ws.saveConfig();
  ensureKey(ws);
  cfg.models.push({ name: 'Offline', provider: 'offline', model: 'x' });
  await hatch(ws, 'product-analytics-kb', { warehouse: 'Snowflake', timezone: 'UTC', top_metrics: ['Weekly active users'], teams: ['Data'] }, { owner: 'priya', name: 'sql-migration' });
  cfg.models.pop();
  const tdir = path.join(ws.skillDir('sql-migration'), 'tests');
  for (const f of fs.readdirSync(tdir)) fs.rmSync(path.join(tdir, f));
  fs.writeFileSync(path.join(tdir, 'step1.mysql.sql'), 'SELECT IF(paid, 1, 0) AS is_paid FROM `sales`');
  fs.writeFileSync(path.join(tdir, 'step1.snowflake.sql'), 'SELECT IFF(paid, 1, 0) AS is_paid\nFROM sales\n');
  fs.writeFileSync(path.join(tdir, 'test-01.yaml'), 'id: test-01\nquestion_file: step1.mysql.sql\nexpect:\n  extract: code\n  golden: step1.snowflake.sql\n  check: dialect\n');
  fs.writeFileSync(path.join(tdir, 'test-02.yaml'), 'id: test-02\nquestion: Translate SELECT 1\nexpect:\n  extract: code\n  include: [["IF("]]\n');

  const tests = loadTests(ws, 'sql-migration');
  assert.match(tests[0].question, /FROM `sales`/);
  assert.match(tests[0].golden_text!, /IFF/);
  const { results } = await testSkill(ws, loadSkill(ws, 'sql-migration'), { models: ['Coder'] });
  assert.equal(results[0].pass, 1);
  assert.deepEqual(results[0].failed, ['test-02']);

  // The check-up blocks a test that names a check nobody configured.
  fs.writeFileSync(path.join(tdir, 'test-03.yaml'), 'id: test-03\nquestion: x\nexpect:\n  check: sqlfluff\n');
  assert.ok((await checkSkill(ws, 'sql-migration')).some(f => f.level === 'block' && /sqlfluff/.test(f.message)));

  // Input files must stay inside the tests folder.
  fs.writeFileSync(path.join(tdir, 'test-03.yaml'), 'id: test-03\nquestion_file: ../../../skill-monster.yaml\nexpect:\n  include: [["x"]]\n');
  assert.throws(() => loadTests(ws, 'sql-migration'), /inside the skill's tests folder/);
});
