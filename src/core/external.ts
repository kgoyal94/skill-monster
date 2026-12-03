import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import type { ModelResult, SkillMeta, TestOutcome } from './types.js';
import type { Workspace } from './workspace.js';
import { loadTests, readContent, renderBundle, trustFooterInstruction } from './skill.js';
import { gradeDeterministic, JUDGE_SYSTEM } from './guard.js';
import { sha256 } from './sign.js';

/**
 * Guard tests answered outside Skill Monster. "test --emit-prompts" writes the system prompt
 * and every question to a file; whoever has model access (an agent on the company's own
 * account, a person in a chat window) fills in each answer and, for rubric tests, a verdict;
 * "test --answers" grades the file. Nothing here calls a model or needs a key.
 */
export interface PromptFile {
  how_to: string;
  skill: string;
  version: string;
  content_hash: string;
  model: string;
  system: string;
  judge_instructions: string;
  tests: { id: string; question: string; rubric?: string; answer: string; verdict?: string }[];
}

export async function contentHash(ws: Workspace, meta: SkillMeta) {
  const { entry, sections } = await readContent(ws, meta);
  const bundle = renderBundle(meta, entry, sections);
  const tests = loadTests(ws, meta.name);
  return { hash: sha256(bundle + '\n' + JSON.stringify(tests)).slice(0, 16), bundle, tests };
}

export const HOW_TO = `Fill in "answer" for every test, then "verdict" for every test that has a "rubric".
1. Answer each question in a FRESH context that sees only "system" as its system prompt and the question as the user message: a new chat or a subagent. Do not answer from your own knowledge of the knowledge base; that defeats the test.
2. Paste the model's reply into "answer" exactly as it came back. Do not edit or improve it.
3. For a test with a "rubric", ask a fresh context with "judge_instructions" as its system prompt and this as the user message: "Rule: <rubric>\\n\\nQuestion: <question>\\n\\nAnswer: <answer>". Put its reply in "verdict" (it starts with PASS or FAIL).
4. Set "model" to the model you used, e.g. "Claude". Change nothing else, then run: skill-monster test <skill> --answers <this file>
The file stays valid for "release --bump" as long as the content and tests don't change: the version number is not part of the check.`;

export async function emitPrompts(ws: Workspace, meta: SkillMeta, model = 'Claude'): Promise<PromptFile> {
  const { hash, bundle, tests } = await contentHash(ws, meta);
  return {
    how_to: HOW_TO,
    skill: meta.name,
    version: meta.version,
    content_hash: hash,
    model,
    system: `${trustFooterInstruction(meta)}\n\n${bundle}`,
    judge_instructions: JUDGE_SYSTEM,
    tests: tests.map(t => ({ id: t.id, question: t.question, ...(t.expect.rubric ? { rubric: t.expect.rubric } : {}), answer: '', ...(t.expect.rubric ? { verdict: '' } : {}) })),
  };
}

export function writePromptFile(file: string, p: PromptFile) {
  fs.writeFileSync(file, YAML.stringify(p, { lineWidth: 0, blockQuote: 'literal' }));
}

/**
 * The same prompts as one file per test, so whoever answers copies nothing between files:
 *   system.md, judge.md          the two system prompts
 *   test-01.question.md          the user message for test-01
 *   test-01.answer.md            write the reply here, exactly as it came back
 *   test-01.judge-prompt.md      written by "test --answers <dir>" once the answer exists (rubric tests only)
 *   test-01.verdict.md           write the judge's reply here
 *   manifest.yaml                skill, version, content hash, model: change only "model"
 */
export const DIR_HOW_TO = `One file per guard test. For each test-NN.question.md:
1. In a FRESH context whose system prompt is exactly system.md, send the question file's text as the user message. Never answer from your own knowledge of the knowledge base.
2. Save the reply, exactly as it came back, as test-NN.answer.md.
Then run: skill-monster test <skill> --answers <this folder>
It grades the answers and writes test-NN.judge-prompt.md for every rubric test that still needs a verdict.
3. For each judge prompt, ask a FRESH context whose system prompt is exactly judge.md, with the judge prompt's text as the user message. Save its reply (it starts with PASS or FAIL) as test-NN.verdict.md.
4. Set "model" in manifest.yaml to the model you used, then run the same test --answers command again, or release with --answers <this folder>.
The folder stays valid until the content or the tests change; then emit a fresh folder.`;

export function writePromptDir(dir: string, p: PromptFile) {
  fs.mkdirSync(dir, { recursive: true });
  const w = (f: string, t: string) => fs.writeFileSync(path.join(dir, f), t.replace(/\s*$/, '') + '\n');
  w('HOW_TO.md', DIR_HOW_TO);
  w('system.md', p.system);
  w('judge.md', p.judge_instructions);
  fs.writeFileSync(path.join(dir, 'manifest.yaml'), YAML.stringify({ skill: p.skill, version: p.version, content_hash: p.content_hash, model: p.model }));
  // Answers from an earlier emit would be graded against new content: start the folder clean.
  for (const f of fs.readdirSync(dir)) if (/\.(question|answer|verdict|judge-prompt)\.md$/.test(f)) fs.rmSync(path.join(dir, f));
  for (const t of p.tests) w(`${t.id}.question.md`, t.question);
}

export const judgePrompt = (rubric: string, question: string, answer: string) => `Rule: ${rubric}\n\nQuestion: ${question}\n\nAnswer: ${answer}`;

function readPromptDir(dir: string): PromptFile {
  const mf = path.join(dir, 'manifest.yaml');
  if (!fs.existsSync(mf)) throw new Error(`${dir} has no manifest.yaml. Make the folder with: skill-monster test <skill> --emit-prompts ${dir}/`);
  const m = YAML.parse(fs.readFileSync(mf, 'utf8')) as Pick<PromptFile, 'skill' | 'version' | 'content_hash' | 'model'>;
  const read = (f: string) => { const x = path.join(dir, f); return fs.existsSync(x) ? fs.readFileSync(x, 'utf8').replace(/\r\n/g, '\n').trim() : ''; };
  const ids = fs.readdirSync(dir).map(f => f.match(/^(.+)\.question\.md$/)?.[1]).filter((x): x is string => !!x).sort();
  return {
    how_to: DIR_HOW_TO, ...m, system: read('system.md'), judge_instructions: read('judge.md'),
    tests: ids.map(id => ({ id, question: read(`${id}.question.md`), answer: read(`${id}.answer.md`), verdict: read(`${id}.verdict.md`) })),
  };
}

export const isPromptDir = (f: string) => /[\\/]$/.test(f) || (fs.existsSync(f) && fs.statSync(f).isDirectory());

export function readPromptFile(file: string): PromptFile {
  if (isPromptDir(file)) return readPromptDir(file);
  const p = YAML.parse(fs.readFileSync(file, 'utf8')) as PromptFile;
  if (!p || !Array.isArray(p.tests)) throw new Error(`${file} is not an answers file from "skill-monster test --emit-prompts".`);
  return p;
}

/** Grades an answers file. Refuses a file made for different content, so stale answers can't pass a new version. */
export async function gradeAnswers(ws: Workspace, meta: SkillMeta, file: string): Promise<ModelResult> {
  const p = readPromptFile(file);
  if (p.skill !== meta.name) throw new Error(`${file} is for skill "${p.skill}", not "${meta.name}".`);
  const { hash, tests } = await contentHash(ws, meta);
  if (p.content_hash !== hash) {
    throw new Error(`The skill or its tests changed since ${file} was made. Run "skill-monster test ${meta.name} --emit-prompts <file>" again and answer the new file.`);
  }
  const asDir = isPromptDir(file);
  const given = new Map(p.tests.map(t => [t.id, t]));
  const outcomes: TestOutcome[] = tests.map(t => {
    const a = given.get(t.id);
    const answer = String(a?.answer ?? '').trim();
    if (!answer) return { id: t.id, pass: false, reason: asDir ? `No answer: save the reply to ${t.id}.question.md as ${t.id}.answer.md` : 'No answer in the file' };
    let g = gradeDeterministic(t, answer, { checks: ws.config.checks, cwd: ws.root, skill: meta.name });
    if (g.pass && t.expect.rubric) {
      const v = String(a?.verdict ?? '').trim();
      if (!v && asDir) {
        fs.writeFileSync(path.join(file, `${t.id}.judge-prompt.md`), judgePrompt(t.expect.rubric, t.question, answer) + '\n');
        g = { pass: false, reason: `Needs a verdict: answer ${t.id}.judge-prompt.md with judge.md as the system prompt, save the reply as ${t.id}.verdict.md` };
      } else if (!v) g = { pass: false, reason: 'Rubric test has no verdict in the file' };
      else if (!/^\s*\**\s*PASS/i.test(v)) g = { pass: false, reason: `Judge: ${v.replace(/^\s*\**\s*FAIL[\s:*-]*/i, '').slice(0, 160)}` };
    }
    return { id: t.id, pass: g.pass, reason: g.reason, answer: answer.slice(0, 800) };
  });
  const model = String(p.model || 'Claude').slice(0, 40);
  // The hash covers the content and the tests, not the version number, so answers made at 0.1.0
  // still count for 0.2.0 when nothing else changed. Only the version in the trust footer differs.
  const note = p.version && p.version !== meta.version ? `Answers were made at ${p.version}; the content and tests are unchanged, so they count for ${meta.version}. Only the version in the "Answered from" line differs.` : undefined;
  return {
    model, provider: 'answers file', outcomes, ...(note ? { note } : {}),
    pass: outcomes.filter(o => o.pass).length, total: outcomes.length,
    failed: outcomes.filter(o => !o.pass).map(o => o.id),
  };
}
