import fs from 'node:fs';
import path from 'node:path';
import type { GuardTest, SkillMeta } from './types.js';
import { readYaml, writeYaml, type Workspace } from './workspace.js';
import { openStore } from '../stores/index.js';

export const BLANK_RE = /Not defined yet:\s*([^\n.]+)\.?(?:\s*Ask ([^\n.]+)\.)?/g;

export function loadSkill(ws: Workspace, name: string): SkillMeta {
  const f = path.join(ws.skillDir(name), 'skill.yaml');
  if (!fs.existsSync(f)) throw new Error(`No skill called "${name}". Skills here: ${ws.listSkills().join(', ') || 'none yet'}.`);
  return readYaml<SkillMeta>(f);
}

export function saveSkill(ws: Workspace, meta: SkillMeta) {
  writeYaml(path.join(ws.skillDir(meta.name), 'skill.yaml'), meta);
}

export function loadTests(ws: Workspace, name: string): GuardTest[] {
  const d = path.join(ws.skillDir(name), 'tests');
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter(f => f.endsWith('.yaml')).sort().map(f => {
    const t = readYaml<GuardTest>(path.join(d, f));
    const file = (rel: string) => {
      const p = path.resolve(d, rel);
      if (path.relative(d, p).startsWith('..')) throw new Error(`tests/${f}: "${rel}" must be inside the skill's tests folder.`);
      if (!fs.existsSync(p)) throw new Error(`tests/${f}: "${rel}" is missing from the skill's tests folder.`);
      return fs.readFileSync(p, 'utf8');
    };
    if (t.question_file && !t.question) t.question = file(t.question_file);
    if (t.expect?.golden) t.golden_text = file(t.expect.golden);
    return t;
  });
}

export function saveTest(ws: Workspace, skill: string, t: GuardTest) {
  const { golden_text: _g, ...rest } = t;
  t = rest as GuardTest;
  writeYaml(path.join(ws.skillDir(skill), 'tests', `${t.id}.yaml`), t);
}

export function nextTestId(ws: Workspace, skill: string) {
  const ids = loadTests(ws, skill).map(t => Number(t.id.replace(/\D/g, '')) || 0);
  return `test-${String((ids.length ? Math.max(...ids) : 0) + 1).padStart(2, '0')}`;
}

export function bumpVersion(v: string, kind: 'patch' | 'minor' | 'major' = 'patch') {
  const [a, b, c] = v.split('.').map(Number);
  if (kind === 'major') return `${a + 1}.0.0`;
  if (kind === 'minor') return `${a}.${b + 1}.0`;
  return `${a}.${b}.${c + 1}`;
}

export function compareVersions(a: string, b: string) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

export async function readContent(ws: Workspace, meta: SkillMeta) {
  const entry = fs.readFileSync(path.join(ws.skillDir(meta.name), 'SKILL.md'), 'utf8');
  const sections = await openStore(ws).readSections(meta);
  return { entry, sections };
}

/** One text bundle a model reads before answering. Sections follow the entry file's router. */
export function renderBundle(meta: SkillMeta, entry: string, sections: Record<string, string>) {
  const body = meta.sections.map(id => `\n\n<!-- section: ${id} -->\n${(sections[id] ?? '').trim()}`).join('');
  return `${stripFrontmatter(entry).trim()}${body}\n`;
}

export function stripFrontmatter(md: string) { return md.replace(/^---\n[\s\S]*?\n---\n/, ''); }

export function findBlanks(sections: Record<string, string>) {
  const out: { section: string; what: string; ask?: string }[] = [];
  for (const [section, md] of Object.entries(sections)) {
    for (const m of md.matchAll(BLANK_RE)) out.push({ section, what: m[1].trim(), ask: m[2]?.trim() });
    if (!md.trim()) out.push({ section, what: `the whole "${section}" section` });
  }
  return out;
}

export function trustFooterInstruction(meta: { name: string; version: string }) {
  return `When you answer from this skill, end with one line: "Answered from ${meta.name} ${meta.version}". ` +
    `If the skill marks something "Not defined yet", say you don't know and name who to ask. Never invent a definition, price, policy or rule. ` +
    `If the user says your answer is wrong, offer to send a correction to the skill's owner with the skill-monster tool.`;
}
