import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Correction, GuardTest, Receipt } from './types.js';
import { nowIso, readYaml, writeJson, writeYaml, readJson, type Workspace } from './workspace.js';
import { scrub } from './scrub.js';
import { bumpVersion, loadSkill, nextTestId, saveSkill, saveTest } from './skill.js';
import { openStore } from '../stores/index.js';
import { release, type ReleaseOutcome } from './release.js';
import { strictPrivacy } from './privacy.js';

export interface CorrectionInput {
  skill: string; version?: string; question: string; answer?: string;
  what_was_wrong: string; suggested_rule?: string; reporter_role?: string;
}

/** Builds the scrubbed correction exactly as it would be written. Writes nothing. */
export function previewCorrection(ws: Workspace, input: CorrectionInput): Omit<Correction, 'id' | 'receipt_token' | 'created_at'> {
  const meta = loadSkill(ws, input.skill);
  const o = { names: ws.config.scrub.names, extra: ws.config.scrub.extra_patterns };
  const removed = new Set<string>();
  const s = (t = '') => { const r = scrub(t, o); r.removed.forEach(x => removed.add(x)); return r.text; };
  const strict = strictPrivacy(ws);
  return {
    skill: input.skill,
    version: input.version ?? meta.version,
    question: s(input.question),
    answer_excerpt: s((input.answer ?? '').slice(0, 600)),
    what_was_wrong: s(input.what_was_wrong),
    suggested_rule: s(input.suggested_rule ?? ''),
    reporter_role: strict ? 'Colleague' : (input.reporter_role ?? 'Colleague').replace(/[^A-Za-z &/-]/g, '').slice(0, 40) || 'Colleague',
    status: 'open', removed: [...removed], votes: [],
  };
}

export function fileCorrection(ws: Workspace, input: CorrectionInput): Correction {
  const c: Correction = { ...previewCorrection(ws, input), id: nextCorrectionId(ws), receipt_token: crypto.randomBytes(12).toString('hex'), created_at: strictPrivacy(ws) ? `${nowIso().slice(0, 10)}T00:00:00.000Z` : nowIso() };
  writeYaml(ws.records('corrections', `${c.id}.yaml`), c);
  return c;
}

function nextCorrectionId(ws: Workspace) {
  const d = ws.records('corrections');
  const n = fs.existsSync(d) ? fs.readdirSync(d).map(f => Number(f.match(/COR-(\d+)/)?.[1] ?? 0)) : [];
  return `COR-${String((n.length ? Math.max(...n) : 0) + 1).padStart(3, '0')}`;
}

export function listCorrections(ws: Workspace, status?: Correction['status']): Correction[] {
  const d = ws.records('corrections');
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter(f => f.endsWith('.yaml')).map(f => readYaml<Correction>(path.join(d, f)))
    .filter(c => !status || c.status === status).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function getCorrection(ws: Workspace, id: string): Correction {
  const f = ws.records('corrections', `${id}.yaml`);
  if (!fs.existsSync(f)) throw new Error(`No correction ${id}`);
  return readYaml<Correction>(f);
}

export function saveCorrection(ws: Workspace, c: Correction) { writeYaml(ws.records('corrections', `${c.id}.yaml`), c); }

/** Groups open corrections that look like the same problem (same skill, overlapping words). */
export function clusters(list: Correction[]) {
  const key = (c: Correction) => new Set((c.what_was_wrong + ' ' + c.suggested_rule).toLowerCase().match(/[a-z]{5,}/g) ?? []);
  const groups: Correction[][] = [];
  for (const c of list) {
    const k = key(c);
    const g = groups.find(g => g[0].skill === c.skill && overlap(key(g[0]), k) >= 0.5);
    if (g) g.push(c); else groups.push([c]);
  }
  return groups;
}
const overlap = (a: Set<string>, b: Set<string>) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n / Math.max(1, Math.min(a.size, b.size)); };

export function vote(ws: Workspace, id: string, role: string, v: 1 | -1, note?: string) {
  const c = getCorrection(ws, id);
  c.votes = c.votes.filter(x => x.role !== role).concat({ role, vote: v, note });
  saveCorrection(ws, c);
  return c;
}

export interface ApproveInput {
  ids: string[];
  section: string;
  old_text?: string;
  new_text: string;
  test: { question: string; include: string[][]; exclude?: string[]; rubric?: string; check?: string; golden?: string; extract?: 'code' };
  curator: string;
  bump?: 'patch' | 'minor';
  offline?: boolean;
  onProgress?: (m: string) => void;
}

/**
 * The curator's approve: changes the rule in the knowledge store, adds a guard test so the
 * mistake can't come back, signs and releases the next version, and writes receipts.
 */
export async function approve(ws: Workspace, input: ApproveInput): Promise<ReleaseOutcome & { receipts: Receipt[] }> {
  const cors = input.ids.map(id => getCorrection(ws, id));
  const skill = cors[0].skill;
  if (!input.test.include.length && !input.test.check && !input.test.golden && !input.test.rubric) throw new Error('The new guard test needs something to check: expected phrases, a check, a golden file or a rubric.');
  if (input.test.check && !ws.config.checks?.[input.test.check]) throw new Error(`No check called "${input.test.check}" under checks: in skill-monster.yaml.`);
  if (input.test.golden && !fs.existsSync(path.join(ws.skillDir(skill), 'tests', input.test.golden))) throw new Error(`Put the golden file in skills/${skill}/tests/${input.test.golden} first.`);
  if (cors.some(c => c.skill !== skill)) throw new Error('All corrections in one approval must be for the same skill.');
  const meta = loadSkill(ws, skill);
  if (!meta.sections.includes(input.section)) throw new Error(`Section "${input.section}" is not in ${skill}.`);
  await openStore(ws).applyChange(meta, input.section, input.old_text ?? '', input.new_text);
  const test: GuardTest = {
    id: nextTestId(ws, skill), question: input.test.question,
    expect: Object.fromEntries(Object.entries({
      include: input.test.include.length ? input.test.include : undefined, exclude: input.test.exclude, rubric: input.test.rubric,
      extract: input.test.extract, golden: input.test.golden, check: input.test.check,
    }).filter(([, v]) => v !== undefined)) as GuardTest['expect'],
    added_from: cors.map(c => c.id).join(', '), verified_on: nowIso().slice(0, 10),
  };
  saveTest(ws, skill, test);
  meta.version = bumpVersion(meta.version, input.bump ?? 'patch');
  saveSkill(ws, meta);
  const out = await release(ws, skill, {
    version: meta.version, corrections: cors.map(c => c.id), signedBy: input.curator, offline: input.offline,
    changelog: `${input.new_text.split('\n')[0].slice(0, 120)} (${cors.map(c => c.id).join(', ')})`, onProgress: input.onProgress,
  });
  for (const c of cors) {
    c.status = 'approved';
    c.resolution = { version: meta.version, decided_at: nowIso(), decided_by: input.curator };
    saveCorrection(ws, c);
  }
  const receipts = cors.map(c => makeReceipt(ws, c, out.record));
  return { ...out, receipts };
}

export function decline(ws: Workspace, id: string, curator: string, note: string) {
  const c = getCorrection(ws, id);
  c.status = 'declined'; c.resolution = { note, decided_at: nowIso(), decided_by: curator };
  saveCorrection(ws, c);
  return c;
}

export function makeReceipt(ws: Workspace, c: Correction, rec: { skill: string; version: string; works_on: Record<string, { tested: boolean; failed: string[] }> }): Receipt {
  const ok = Object.entries(rec.works_on).filter(([, w]) => w.tested && w.failed.length === 0).map(([m]) => m);
  const held = Object.entries(rec.works_on).filter(([, w]) => w.tested && w.failed.length > 0).map(([m]) => m);
  const aud = ws.config.audience ?? {};
  const live = ok.reduce((n, m) => n + (aud[m] ?? 0), 0);
  const total = Object.values(aud).reduce((a, b) => a + b, 0);
  const waiting = total ? total - live : undefined;
  const subject = rec.skill;
  const list = (xs: string[]) => xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
  let message: string;
  if (ok.length === 0) message = `Your fix to ${subject} is approved in ${rec.skill} ${rec.version}. It goes live on each model once it passes the guard test there.`;
  else if (total) message = `Your fix to ${subject} is live for ${live} people, and it works on ${list(ok)}.` + (waiting ? ` The other ${waiting} get it once it passes on their model.` : '');
  else message = `Your fix to ${subject} is live in ${rec.skill} ${rec.version}, and it works on ${list(ok)}.` + (held.length ? ` People on ${list(held)} get it once it passes there.` : '');
  const r: Receipt = { correction: c.id, receipt_token: c.receipt_token, skill: rec.skill, version: rec.version, message, works_on: ok, held, live_for: total ? live : undefined, waiting, created_at: nowIso() };
  writeJson(ws.records('receipts', `${c.id}.json`), r);
  return r;
}

export function receiptsFor(ws: Workspace, tokens: string[]): Receipt[] {
  const d = ws.records('receipts');
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).map(f => readJson<Receipt>(path.join(d, f))).filter(r => tokens.includes(r.receipt_token));
}
