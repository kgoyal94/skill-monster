import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { GuardTest, ModelConfig, ModelResult, TestOutcome } from './types.js';
import { ask, MissingKeyError } from '../providers/index.js';

/** What a guard test may need beyond the answer: the named check programs and where to run them. */
export interface GradeContext { checks?: Record<string, string[]>; cwd?: string; skill?: string }

export const JUDGE_SYSTEM = 'You check answers against a rule. Reply with exactly PASS or FAIL, then a short reason.';

/** Grades one answer against a guard test. Deterministic checks first, then an optional judge. */
export function gradeDeterministic(t: GuardTest, answer: string, ctx: GradeContext = {}): { pass: boolean; reason: string } {
  const subject = t.expect.extract === 'code' ? firstCodeBlock(answer) : answer;
  if (subject === undefined) return { pass: false, reason: 'Expected a fenced code block in the answer, found none' };
  const a = norm(subject);
  for (const group of t.expect.include ?? []) {
    if (!group.some(p => a.includes(norm(p)))) return { pass: false, reason: `Expected the answer to say: ${group.join(' / ')}` };
  }
  for (const bad of t.expect.exclude ?? []) {
    if (a.includes(norm(bad))) return { pass: false, reason: `The answer said "${bad}", which it must not` };
  }
  if (t.expect.golden) {
    if (t.golden_text === undefined) return { pass: false, reason: `Golden file ${t.expect.golden} was not loaded` };
    const diff = firstDifference(t.golden_text, subject);
    if (diff) return { pass: false, reason: `Differs from ${t.expect.golden}: ${diff}` };
  }
  if (t.expect.check) {
    const r = runCheck(t, subject, ctx);
    if (!r.pass) return r;
  }
  return { pass: true, reason: t.expect.check ? `Passed check ${t.expect.check}` : t.expect.golden ? `Matched ${t.expect.golden}` : 'Matched expected answer' };
}

/** The first fenced code block's body, or undefined when the answer has none. */
export function firstCodeBlock(answer: string): string | undefined {
  const m = answer.match(/```[^\n]*\n([\s\S]*?)```/);
  return m ? m[1] : undefined;
}

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Compares ignoring whitespace. Returns a short description of the first difference, or "" if they match. */
export function firstDifference(golden: string, got: string): string {
  const g = squash(golden), a = squash(got);
  if (g === a) return '';
  let i = 0; while (i < g.length && i < a.length && g[i] === a[i]) i++;
  const at = (s: string) => JSON.stringify(s.slice(Math.max(0, i - 20), i + 40) || '(end)');
  return `expected …${at(g)}… but got …${at(a)}…`;
}

/** Runs a check named in skill-monster.yaml with the answer on stdin. Exit 0 passes. */
export function runCheck(t: GuardTest, subject: string, ctx: GradeContext): { pass: boolean; reason: string } {
  const name = t.expect.check!;
  const cmd = ctx.checks?.[name];
  if (!cmd?.length) return { pass: false, reason: `No check called "${name}" under checks: in skill-monster.yaml` };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-check-'));
  try {
    const answerFile = path.join(tmp, 'answer.txt');
    const goldenFile = path.join(tmp, 'golden.txt');
    fs.writeFileSync(answerFile, subject);
    if (t.golden_text !== undefined) fs.writeFileSync(goldenFile, t.golden_text);
    const args = cmd.slice(1).map(x => x.replaceAll('{answer_file}', answerFile).replaceAll('{golden_file}', goldenFile));
    const r = spawnSync(cmd[0], args, {
      input: subject, cwd: ctx.cwd, encoding: 'utf8', timeout: 120_000, maxBuffer: 4 * 1024 * 1024,
      env: { ...process.env, SKILL_MONSTER_TEST_ID: t.id, SKILL_MONSTER_SKILL: ctx.skill ?? '' },
    });
    if (r.error) return { pass: false, reason: `Check ${name} could not run: ${r.error.message}` };
    if (r.status === 0) return { pass: true, reason: `Passed check ${name}` };
    const last = `${r.stderr ?? ''}\n${r.stdout ?? ''}`.split('\n').map(l => l.trim()).filter(Boolean).pop();
    return { pass: false, reason: `Check ${name} failed${last ? `: ${last.slice(0, 200)}` : ` (exit ${r.status ?? r.signal})`}` };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ');

export async function runTests(bundle: string, system: string, tests: GuardTest[], m: ModelConfig, opts: { concurrency?: number; grade?: GradeContext } = {}): Promise<ModelResult> {
  const outcomes: TestOutcome[] = new Array(tests.length);
  try {
    let i = 0;
    const worker = async () => {
      while (i < tests.length) {
        const k = i++; const t = tests[k];
        const answer = await ask(m, { system: `${system}\n\n${bundle}`, user: t.question });
        let g = gradeDeterministic(t, answer, opts.grade);
        if (g.pass && t.expect.rubric) {
          const verdict = await ask(m, {
            system: JUDGE_SYSTEM,
            user: `Rule: ${t.expect.rubric}\n\nQuestion: ${t.question}\n\nAnswer: ${answer}`, maxTokens: 80,
          });
          g = /^\s*PASS/i.test(verdict) ? g : { pass: false, reason: `Judge: ${verdict.replace(/^\s*FAIL[:\s-]*/i, '').slice(0, 160)}` };
        }
        outcomes[k] = { id: t.id, pass: g.pass, reason: g.reason, answer: answer.slice(0, 800) };
      }
    };
    await Promise.all(Array.from({ length: Math.min(opts.concurrency ?? 3, tests.length) }, worker));
  } catch (e) {
    const skipped = e instanceof MissingKeyError ? `skipped: ${e.message}` : `error: ${(e as Error).message}`;
    return { model: m.name, provider: m.provider, pass: 0, total: tests.length, failed: [], outcomes: [], skipped };
  }
  return {
    model: m.name, provider: m.provider, outcomes,
    pass: outcomes.filter(o => o.pass).length, total: tests.length,
    failed: outcomes.filter(o => !o.pass).map(o => o.id),
  };
}
