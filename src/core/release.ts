import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import YAML from 'yaml';
import type { ModelResult, ReleaseRecord, SkillMeta } from './types.js';
import { nowIso, readJson, writeJson, type Workspace } from './workspace.js';
import { compareVersions, loadSkill, loadTests, readContent, renderBundle, saveSkill, trustFooterInstruction } from './skill.js';
import { checkSkill, type Finding } from './checkup.js';
import { runTests, type GradeContext } from './guard.js';
import { gradeAnswers } from './external.js';
import { sha256, signRecord, verifyRecord } from './sign.js';
import { openStore } from '../stores/index.js';

export interface ReleaseOptions {
  version?: string;
  changelog?: string;
  corrections?: string[];
  signedBy?: string;
  /** Skip calling models (works-on shows "not tested"). */
  offline?: boolean;
  /** Grade answers from a file (test --emit-prompts) instead of calling that model. */
  answersFile?: string;
  /** false: don't commit or tag, even in a git repository. */
  git?: boolean;
  onProgress?: (msg: string) => void;
}

export interface ReleaseOutcome { record: ReleaseRecord; results: ModelResult[]; findings: Finding[]; git: GitOutcome }

export class BlockedError extends Error { constructor(public findings: Finding[]) { super('Release blocked by check-up'); } }

export function releaseDir(ws: Workspace, skill: string, version?: string) {
  return version ? ws.records('releases', skill, version) : ws.records('releases', skill);
}

export function listReleases(ws: Workspace, skill: string): ReleaseRecord[] {
  const d = releaseDir(ws, skill);
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter(v => fs.existsSync(path.join(d, v, 'release.json')))
    .map(v => readJson<ReleaseRecord>(path.join(d, v, 'release.json')))
    .sort((a, b) => compareVersions(b.version, a.version));
}

export async function testSkill(ws: Workspace, meta: SkillMeta, opts: { offline?: boolean; models?: string[]; answersFile?: string; onProgress?: (m: string) => void } = {}) {
  const { entry, sections } = await readContent(ws, meta);
  const bundle = renderBundle(meta, entry, sections);
  const tests = loadTests(ws, meta.name);
  const graded = opts.answersFile ? await gradeAnswers(ws, meta, opts.answersFile) : undefined;
  const models = ws.config.models.filter(m => !opts.models || opts.models.includes(m.name));
  const results: ModelResult[] = [];
  if (graded && !models.some(m => m.name === graded.model)) results.push(graded);
  for (const m of models) {
    if (graded && m.name === graded.model) { results.push(graded); continue; }
    if (m.provider === 'answers') { results.push({ model: m.name, provider: m.provider, pass: 0, total: tests.length, failed: [], outcomes: [], skipped: 'skipped: needs an answers file (test --emit-prompts, then --answers)' }); continue; }
    if (opts.offline && m.provider !== 'offline') { results.push({ model: m.name, provider: m.provider, pass: 0, total: tests.length, failed: [], outcomes: [], skipped: 'skipped: offline run' }); continue; }
    opts.onProgress?.(`Testing on ${m.name}…`);
    results.push(await runTests(bundle, trustFooterInstruction(meta), tests, m, { grade: gradeContext(ws, meta.name) }));
  }
  return { results, bundle, entry, sections, tests };
}

export async function release(ws: Workspace, name: string, opts: ReleaseOptions = {}): Promise<ReleaseOutcome> {
  const meta = loadSkill(ws, name);
  const findings = await checkSkill(ws, name);
  if (findings.some(f => f.level === 'block')) throw new BlockedError(findings);
  const previous = listReleases(ws, name)[0];
  const version = opts.version ?? meta.version ?? '0.1.0';
  if (previous && compareVersions(version, previous.version) <= 0) throw new Error(`Version ${version} is not newer than the last release ${previous.version}. Bump the version first.`);
  meta.version = version;
  saveSkill(ws, meta);

  const { results, entry, sections } = await testSkill(ws, meta, { offline: opts.offline, answersFile: opts.answersFile, onProgress: opts.onProgress });

  // Snapshot exactly what ships, whatever the store is.
  const dir = releaseDir(ws, name, version);
  const files: Record<string, string> = {};
  const put = (rel: string, content: string) => {
    const f = path.join(dir, 'files', rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, content);
    files[rel] = sha256(content);
  };
  put('SKILL.md', entry);
  for (const [id, md] of Object.entries(sections)) put(`sections/${id}.md`, md);
  for (const t of fs.readdirSync(path.join(ws.skillDir(name), 'tests')).filter(f => f.endsWith('.yaml'))) {
    put(`tests/${t}`, fs.readFileSync(path.join(ws.skillDir(name), 'tests', t), 'utf8'));
  }
  put('skill.yaml', fs.readFileSync(path.join(ws.skillDir(name), 'skill.yaml'), 'utf8'));

  const works_on: ReleaseRecord['works_on'] = {};
  for (const r of results) works_on[r.model] = { pass: r.pass, total: r.total, failed: r.failed, tested: !r.skipped };
  const record = signRecord(ws, {
    skill: name, version, previous: previous?.version,
    changelog: opts.changelog ?? (previous ? 'Update' : 'First release'),
    corrections: opts.corrections ?? [],
    files, works_on, store: openStore(ws).describe(),
    signed_by: opts.signedBy ?? meta.owner ?? ws.config.curator,
    signed_at: nowIso(),
  });
  writeJson(path.join(dir, 'release.json'), record);
  writeJson(path.join(dir, 'results.json'), results);
  const git = opts.git === false ? { done: false, note: 'skipped (--no-git)' } : gitTag(ws, `${name}-v${version}`, `${name} ${version}: ${record.changelog}`);
  return { record, results, findings, git };
}

/** Verify a release: signature, and that the snapshot files still match their hashes. */
export function verifyRelease(ws: Workspace, name: string, version: string) {
  const dir = releaseDir(ws, name, version);
  const rec = readJson<ReleaseRecord>(path.join(dir, 'release.json'));
  const sig = verifyRecord(ws, rec);
  if (!sig.ok) return sig;
  for (const [rel, hash] of Object.entries(rec.files)) {
    const f = path.join(dir, 'files', rel);
    if (!fs.existsSync(f) || sha256(fs.readFileSync(f)) !== hash) return { ok: false, reason: `File ${rel} was changed after signing` };
  }
  return { ok: true, reason: `Signed by ${rec.signed_by} on ${rec.signed_at.slice(0, 10)}. Signature and ${Object.keys(rec.files).length} files check out.` };
}

/**
 * Which version a given model should get: the newest signed release that passed every
 * guard test on that model. A model that fails stays on its last passing version.
 */
export function servedVersion(ws: Workspace, name: string, model?: string): ReleaseRecord | undefined {
  const rels = listReleases(ws, name);
  if (!model) return rels[0];
  for (const r of rels) {
    const w = r.works_on[model];
    if (w && w.tested && w.failed.length === 0) return r;
    if ((!w || !w.tested) && ws.config.allow_untested) return r;
  }
  return undefined;
}

export function readReleasedBundle(ws: Workspace, rec: ReleaseRecord) {
  const dir = path.join(releaseDir(ws, rec.skill, rec.version), 'files');
  const meta = { ...(readYamlSafe(path.join(dir, 'skill.yaml')) as SkillMeta) };
  const entry = fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8');
  const sections: Record<string, string> = {};
  for (const id of meta.sections) {
    const f = path.join(dir, 'sections', `${id}.md`);
    sections[id] = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
  }
  return { meta, text: renderBundle(meta, entry, sections) };
}

function readYamlSafe(f: string) { return YAML.parse(fs.readFileSync(f, 'utf8')); }

/** done: committed and tagged. note: why not, worded for the person; absent when this isn't a git repository. */
export interface GitOutcome { done: boolean; note?: string }

function gitTag(ws: Workspace, tag: string, msg: string): GitOutcome {
  const git = (args: string[]) => execFileSync('git', args, { cwd: ws.root, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  try { git(['rev-parse', '--is-inside-work-tree']); } catch { return { done: false }; }
  const who = (k: string) => { try { return git(['config', k]); } catch { return ''; } };
  if (!who('user.name') || !who('user.email')) {
    return { done: false, note: "Couldn't commit or tag the release: git user.name / user.email aren't set here. The signed record in the folder is complete. Set them (git config user.name …, git config user.email …) or pass --no-git." };
  }
  try {
    const paths = ['skills', '.skill-monster', 'skill-monster.yaml'].filter(p => fs.existsSync(path.join(ws.root, p)));
    git(['add', '-A', '--', ...paths]);
    // Commit only Skill Monster's own paths, never anything else the person has staged.
    git(['commit', '-q', '-m', msg, '--allow-empty', '--', ...paths]);
    git(['tag', '-a', tag, '-m', msg]);
    return { done: true };
  } catch (e) {
    const err = String((e as { stderr?: Buffer }).stderr ?? (e as Error).message).trim().split('\n').pop();
    return { done: false, note: `Couldn't commit or tag the release (${err}). The signed record in the folder is complete.` };
  }
}

export const gradeContext = (ws: Workspace, skill: string): GradeContext => ({ checks: ws.config.checks, cwd: ws.root, skill });
