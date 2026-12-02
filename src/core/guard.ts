import type { GuardTest, ModelConfig, ModelResult, TestOutcome } from './types.js';
import { ask, MissingKeyError } from '../providers/index.js';

export const JUDGE_SYSTEM = 'You check answers against a rule. Reply with exactly PASS or FAIL, then a short reason.';

/** Grades one answer against a guard test. Deterministic checks first, then an optional judge. */
export function gradeDeterministic(t: GuardTest, answer: string): { pass: boolean; reason: string } {
  const a = norm(answer);
  for (const group of t.expect.include ?? []) {
    if (!group.some(p => a.includes(norm(p)))) return { pass: false, reason: `Expected the answer to say: ${group.join(' / ')}` };
  }
  for (const bad of t.expect.exclude ?? []) {
    if (a.includes(norm(bad))) return { pass: false, reason: `The answer said "${bad}", which it must not` };
  }
  return { pass: true, reason: 'Matched expected answer' };
}

const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ');

export async function runTests(bundle: string, system: string, tests: GuardTest[], m: ModelConfig, opts: { concurrency?: number } = {}): Promise<ModelResult> {
  const outcomes: TestOutcome[] = new Array(tests.length);
  try {
    let i = 0;
    const worker = async () => {
      while (i < tests.length) {
        const k = i++; const t = tests[k];
        const answer = await ask(m, { system: `${system}\n\n${bundle}`, user: t.question });
        let g = gradeDeterministic(t, answer);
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
