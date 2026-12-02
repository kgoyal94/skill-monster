import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import type { GuardTest, SkillMeta } from './types.js';
import { saveSkill, saveTest } from './skill.js';
import type { Workspace } from './workspace.js';
import { openStore } from '../stores/index.js';

export interface InterviewQuestion { key: string; question: string; hint?: string; list?: boolean }
export interface StarterSection { id: string; title: string; template: string }
export interface StarterDef {
  id: string; title: string; tagline: string; for: string; curator_hint: string;
  default_skill: string; sections: StarterSection[];
  interview: InterviewQuestion[];
  router: Record<string, string>;
  tests: (GuardTest & { needs?: string })[];
}

export function startersDir() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  for (const c of [path.resolve(here, '../../starters'), path.resolve(here, '../../../starters')]) if (fs.existsSync(c)) return c;
  throw new Error('Starters folder not found');
}

export function listStarters(): StarterDef[] {
  const d = startersDir();
  return fs.readdirSync(d).filter(n => !n.startsWith('_') && fs.existsSync(path.join(d, n, 'starter.yaml'))).map(loadStarter)
    .sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
}
const ORDER = ['product-analytics-kb', 'data-warehouse-kb', 'customer-support-answers', 'pricing-and-packaging', 'engineering-house-rules', 'security-questionnaire-answers', 'people-policies'];

export function loadStarter(id: string): StarterDef {
  const f = path.join(startersDir(), id, 'starter.yaml');
  if (!fs.existsSync(f)) throw new Error(`No starter "${id}". Starters: ${ORDER.join(', ')}`);
  return { id, ...YAML.parse(fs.readFileSync(f, 'utf8')) };
}

const PLACEHOLDER = /\{\{(\w+)(?:\|([^}]+))?\}\}/g;
const blankText = (k: string, label: string | undefined, owner: string) => `Not defined yet: ${label ?? k.replace(/_/g, ' ')}. Ask ${owner}.`;

/**
 * A blank in the middle of a sentence ("Cutoffs use {{timezone}}.") would read as
 * "Cutoffs use Not defined yet: …". Such a sentence becomes the blank sentence instead.
 * A blank that reads as a value ("Warehouse: {{warehouse}}", or on a line of its own) stays inline.
 */
function blankOutSentences(line: string, missing: (k: string) => boolean, owner: string) {
  const lead = line.match(/^\s*(?:[-*]\s+|\d+\.\s+)?/)![0];
  for (let guard = 0; guard < 20; guard++) {
    let hit: { start: number; end: number; text: string } | undefined;
    for (const m of line.matchAll(PLACEHOLDER)) {
      if (!missing(m[1])) continue;
      const at = m.index!, after = at + m[0].length;
      const stop = line.lastIndexOf('. ', at - 1);
      const start = stop >= lead.length ? stop + 2 : lead.length;
      const dot = line.indexOf('.', after);
      const end = dot < 0 ? line.length : dot + 1;
      const before = line.slice(start, at).trim(), rest = line.slice(after, end).trim();
      if ((!before || before.endsWith(':')) && /^\.?$/.test(rest)) continue;
      const blanks = [...line.slice(start, end).matchAll(PLACEHOLDER)].filter(x => missing(x[1])).map(x => blankText(x[1], x[2], owner));
      hit = { start, end, text: blanks.join(' ') };
      break;
    }
    if (!hit) return line;
    line = line.slice(0, hit.start) + hit.text + line.slice(hit.end);
  }
  return line;
}

/** Fills {{key}} or {{key|Label}}. Missing values become visible blanks, never invented text. */
export function fill(tpl: string, vars: Record<string, string | undefined>, owner: string) {
  const missing = (k: string) => !(vars[k] && vars[k]!.trim());
  tpl = tpl.split('\n').map(l => blankOutSentences(l, missing, owner)).join('\n');
  return tpl.replace(/\{\{(\w+)(?:\|([^}]+))?\}\}(\.?)/g, (_m, k: string, label: string | undefined, dot: string, at: number) => {
    const v = vars[k];
    if (v && v.trim()) {
      const val = v.trim();
      const lineStart = tpl.lastIndexOf('\n', at - 1) + 1;
      const before = tpl.slice(lineStart, at);
      // A list answer placed mid-line becomes an indented sub-list, so the Markdown stays valid.
      if (val.includes('\n') && before.trim()) return '\n' + val.split('\n').map(l => `${' '.repeat(before.search(/\S|$/) + 2)}${l}`).join('\n');
      // A one-item list placed mid-line reads as plain text, not "- item".
      const text = before.trim() && val.startsWith('- ') ? val.slice(2) : val;
      // An answer that already ends a sentence doesn't get the template's full stop too.
      return text + (/[.!?]$/.test(text) ? '' : dot);
    }
    return blankText(k, label, owner);
  });
}

const asList = (v?: string) => v ? v.split(/\n|;|,(?![^(]*\))/).map(s => s.trim()).filter(Boolean).map(s => `- ${s}`).join('\n') : undefined;

/** Answers files may use YAML lists, numbers or blocks. Turn every answer into trimmed text; drop empty ones. */
export function normalizeAnswers(raw: Record<string, unknown> | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw ?? {})) {
    const s = Array.isArray(v) ? v.map(x => String(x ?? '').trim()).filter(Boolean).join('\n')
      : v === null || v === undefined ? '' : typeof v === 'object' ? '' : String(v).trim();
    if (s) out[k] = s;
  }
  return out;
}

const SECTION_ID = /^[a-z0-9][a-z0-9-]{0,40}$/;

/**
 * Lets an answers file fit the starter to the team's KB without forking it:
 *   kb_title: Royalty KB
 *   section_titles: { metrics: Royalty rules }          # rename a section (its id stays)
 *   drop_sections: [dashboards]                          # leave a section out
 *   extra_sections:                                      # add sections
 *     - { id: contracts, title: Contract terms, router: Which contract terms apply, content: "optional Markdown" }
 */
export function shapeStarter(st: StarterDef, raw: Record<string, unknown>): StarterDef {
  const out: StarterDef = { ...st, sections: st.sections.map(s => ({ ...s })), router: { ...st.router } };
  const titles = (raw.section_titles ?? {}) as Record<string, unknown>;
  if (titles && typeof titles === 'object') for (const [id, t] of Object.entries(titles)) {
    const sec = out.sections.find(s => s.id === id);
    if (!sec) throw new Error(`section_titles: no section "${id}" in ${st.id}. Sections: ${st.sections.map(s => s.id).join(', ')}`);
    if (t) sec.title = String(t).trim();
  }
  const drop = Array.isArray(raw.drop_sections) ? raw.drop_sections.map(String) : [];
  for (const id of drop) {
    if (!out.sections.some(s => s.id === id)) throw new Error(`drop_sections: no section "${id}" in ${st.id}.`);
    out.sections = out.sections.filter(s => s.id !== id); delete out.router[id];
  }
  const extra = Array.isArray(raw.extra_sections) ? raw.extra_sections as Record<string, unknown>[] : [];
  for (const x of extra) {
    const id = String(x?.id ?? '').trim();
    if (!SECTION_ID.test(id)) throw new Error(`extra_sections: "${id}" is not a usable id. Use lowercase letters, digits and dashes, e.g. contract-terms.`);
    if (out.sections.some(s => s.id === id)) throw new Error(`extra_sections: "${id}" already exists. Rename it with section_titles instead.`);
    const title = String(x.title ?? id).trim();
    const content = typeof x.content === 'string' && x.content.trim() ? x.content.trim() : `Not defined yet: ${title}. Ask {{owner}}.`;
    out.sections.push({ id, title, template: content });
    out.router[id] = String(x.router ?? title).trim();
  }
  if (!out.sections.length) throw new Error('Every section was dropped. Keep at least one.');
  return out;
}

export interface HatchResult { meta: SkillMeta; blanks: number; filled: number; tests: number }

/** Creates a skill from a starter and interview answers. Unanswered questions stay visible blanks. */
export async function hatch(ws: Workspace, starterId: string, rawAnswers: Record<string, unknown>, opts: { name?: string; owner?: string } = {}): Promise<HatchResult> {
  const st = shapeStarter(loadStarter(starterId), rawAnswers ?? {});
  const { section_titles: _t, drop_sections: _d, extra_sections: _e, ...plain } = rawAnswers ?? {};
  const answers = normalizeAnswers(plain);
  if (answers.kb_title) st.title = answers.kb_title;
  const name = opts.name ?? st.default_skill;
  if (fs.existsSync(path.join(ws.skillDir(name), 'skill.yaml'))) throw new Error(`A skill called "${name}" already exists here.`);
  const owner = opts.owner ?? answers.owner ?? ws.config.curator;
  const vars: Record<string, string | undefined> = { ...answers, owner, org: ws.config.org, skill: name, title: st.title };
  for (const q of st.interview) if (q.list && answers[q.key]) vars[q.key] = asList(answers[q.key]);
  vars.router = Object.entries(st.router).map(([sec, when]) => `- ${when} → section \`${sec}\``).join('\n');
  vars.description = `${st.tagline} Curated by ${owner} at ${ws.config.org}. Use it for questions about ${st.title.toLowerCase()}.`;

  const meta: SkillMeta = { name, title: st.title, version: '0.1.0', owner, description: vars.description!, starter: st.id, sections: st.sections.map(s => s.id), teams: answers.teams ? answers.teams.split(/,|;|\n/).map(s => s.trim()).filter(Boolean) : undefined };
  fs.mkdirSync(ws.skillDir(name), { recursive: true });
  const core = fs.readFileSync(path.join(startersDir(), '_core', 'SKILL.md'), 'utf8');
  fs.writeFileSync(path.join(ws.skillDir(name), 'SKILL.md'), fill(core, vars, owner));
  saveSkill(ws, meta);
  const store = openStore(ws);
  let blanks = 0, filled = 0;
  try {
    for (const s of st.sections) {
      const md = fill(`# ${s.title}\n\n${s.template.trim()}\n`, vars, owner);
      const n = (md.match(/Not defined yet:/g) ?? []).length; blanks += n;
      if (n === 0) filled++;
      await store.writeSection(meta, s.id, md);
    }
  } catch (e) {
    // Leave nothing half made, so the same command can simply be run again once the store is fixed.
    fs.rmSync(ws.skillDir(name), { recursive: true, force: true });
    throw e;
  }
  let tests = 0;
  for (const t of st.tests) {
    if (t.needs && !answers[t.needs]) continue;
    const { needs, ...test } = t;
    const deep = (v: any): any => typeof v === 'string' ? fill(v, vars, owner) : Array.isArray(v) ? v.map(deep) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x)])) : v;
    const filledTest = deep(test) as GuardTest;
    saveTest(ws, name, { ...filledTest, seeded: true, verified_on: new Date().toISOString().slice(0, 10) });
    tests++;
  }
  return { meta, blanks, filled, tests };
}
