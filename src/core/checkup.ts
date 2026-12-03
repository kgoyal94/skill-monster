import fs from 'node:fs';
import path from 'node:path';
import type { Workspace } from './workspace.js';
import { findBlanks, loadSkill, loadTests, readContent } from './skill.js';
import { findFigures, findSensitive } from './scrub.js';

export interface Finding { level: 'block' | 'warn' | 'ok'; message: string; file?: string; line?: number }

/** The free check-up that runs before every release. Anything at level "block" stops the release. */
export async function checkSkill(ws: Workspace, name: string): Promise<Finding[]> {
  const out: Finding[] = [];
  const meta = loadSkill(ws, name);
  if (!/^\d+\.\d+\.\d+$/.test(meta.version ?? '')) out.push({ level: 'warn', message: `${name} has no version number. It will be set to 0.1.0.` });
  if (!meta.owner) out.push({ level: 'block', message: `${name} has no owner. Set "owner" in skill.yaml so corrections have somewhere to go.` });
  const { entry, sections } = await readContent(ws, meta);
  const files: [string, string][] = [['SKILL.md', entry], ...Object.entries(sections).map(([k, v]) => [`sections/${k}.md`, v] as [string, string])];
  for (const [file, text] of files) {
    text.split('\n').forEach((line, i) => {
      for (const f of findSensitive(line)) out.push({ level: f.severity, message: `${aOrAn(f.kind)} ${f.kind} in ${file}:${i + 1}. Move it out before release.`, file, line: i + 1 });
      for (const kind of findFigures(line)) out.push({ level: 'warn', message: `A ${kind} in ${file}:${i + 1}. If it's a real figure, replace it with a placeholder or a made-up example.`, file, line: i + 1 });
    });
  }
  const tests = loadTests(ws, name);
  if (tests.length === 0) out.push({ level: 'warn', message: `${name} has no guard tests yet. Add at least one so mistakes can't come back.` });
  for (const t of tests) for (const f of findSensitive(JSON.stringify(t))) out.push({ level: 'block', message: `${aOrAn(f.kind)} ${f.kind} in tests/${t.id}.yaml. Guard tests use made-up values only.` });
  for (const t of tests.filter(t => t.expect?.check)) {
    if (!ws.config.checks?.[t.expect.check!]?.length) out.push({ level: 'block', message: `tests/${t.id}.yaml uses check "${t.expect.check}", which is not listed under checks: in skill-monster.yaml.` });
  }
  const blanks = findBlanks(sections);
  for (const t of tests.filter(t => t.blank)) {
    const topic = t.blank!.toLowerCase();
    if (!blanks.some(b => b.what.toLowerCase().includes(topic))) out.push({ level: 'warn', message: `tests/${t.id}.yaml checks that "${t.blank}" is still a blank, but the content now defines it. Point the test at a blank that remains${blanks[0] ? ` (e.g. "${blanks[0].what}")` : ''}, or make it check the new rule.` });
  }
  if (blanks.length) out.push({ level: 'warn', message: `${blanks.length} visible blank${blanks.length > 1 ? 's' : ''} (fine for 0.x; they fill from real questions).` });
  for (const id of meta.sections) if (!(id in sections)) out.push({ level: 'block', message: `Section "${id}" is listed in skill.yaml but missing from the store.` });
  if (!out.some(f => f.level === 'block')) out.push({ level: 'ok', message: `${name} passed structure, owner and secret checks.` });
  return out;
}

/** Check-up for a plain folder of docs before it becomes a workspace (used by init). */
export function scanFolder(dir: string) {
  const files: string[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p); else if (/\.(md|mdx|txt|ya?ml|json)$/i.test(e.name)) files.push(p);
    }
  };
  walk(dir);
  const findings: Finding[] = [];
  for (const f of files) {
    const rel = path.relative(dir, f);
    fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      for (const s of findSensitive(line)) findings.push({ level: s.severity, message: `${aOrAn(s.kind)} ${s.kind} in ${rel}:${i + 1}. Move it out before release.`, file: rel, line: i + 1 });
    });
  }
  return { files, findings };
}

const aOrAn = (w: string) => (/^[aeiou]/i.test(w) ? 'An' : 'A');
