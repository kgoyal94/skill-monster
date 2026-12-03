import type { Workspace } from './workspace.js';
import type { PilotConfig } from './types.js';
import { listReleases } from './release.js';
import { listCorrections } from './corrections.js';
import { licenseStatus, editionName } from './license.js';

export const DEFAULT_CRITERIA: PilotConfig['criteria'] = {
  skills_live: 3, users: 25, corrections_closed: 10, median_days_to_close: 5, all_models_passing: true,
};

export interface PilotLine { criterion: string; target: string; actual: string; met: boolean }
export interface PilotReport {
  org: string; start: string; end: string; day: number; days: number;
  lines: PilotLine[]; met: number; total: number; all_met: boolean; edition: string;
}

const dayMs = 86_400_000;
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * dayMs).toISOString().slice(0, 10);

/** Working days (Mon to Fri) between two instants, as a decimal. */
export function workingDays(fromIso: string, toIso: string): number {
  const a = Date.parse(fromIso), b = Date.parse(toIso);
  if (!(b > a)) return 0;
  let n = 0;
  for (let t = a; t < b; t += dayMs) {
    const step = Math.min(dayMs, b - t);
    const wd = new Date(t).getUTCDay();
    if (wd !== 0 && wd !== 6) n += step / dayMs;
  }
  return n;
}

const median = (xs: number[]) => {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Measures the pilot against the criteria in skill-monster.yaml (pilot:). Counts only, no content. */
export function buildPilotReport(ws: Workspace, today = new Date().toISOString().slice(0, 10)): PilotReport {
  const pc = ws.config.pilot;
  if (!pc?.start) throw new Error('No pilot set up. Run "skill-monster pilot start" first, then edit the criteria in skill-monster.yaml if you agreed different ones.');
  const days = pc.days ?? 60;
  const crit = pc.criteria ?? {};
  const day = Math.max(0, Math.round((Date.parse(today) - Date.parse(pc.start)) / dayMs));
  const lines: PilotLine[] = [];

  const skills = ws.listSkills();
  const latest = skills.map(n => listReleases(ws, n)[0]).filter(Boolean);
  if (crit.skills_live !== undefined) {
    const live = latest.filter(r => Object.values(r.works_on).some(w => w.tested && !w.failed.length)).length;
    lines.push({ criterion: 'Skills live (released, passing on at least one model)', target: `${crit.skills_live}`, actual: `${live}`, met: live >= crit.skills_live });
  }
  if (crit.users !== undefined) {
    const users = Object.values(ws.config.audience ?? {}).reduce((a, b) => a + b, 0);
    lines.push({ criterion: 'People the skills reach (from audience:)', target: `${crit.users}`, actual: `${users}`, met: users >= crit.users });
  }
  const closed = listCorrections(ws).filter(c => c.status !== 'open' && c.status !== 'snoozed' && c.resolution && c.resolution.decided_at.slice(0, 10) >= pc.start);
  if (crit.corrections_closed !== undefined) {
    lines.push({ criterion: 'Corrections closed since day 0', target: `${crit.corrections_closed}`, actual: `${closed.length}`, met: closed.length >= crit.corrections_closed });
  }
  if (crit.median_days_to_close !== undefined) {
    const med = median(closed.map(c => workingDays(c.created_at, c.resolution!.decided_at)));
    lines.push({ criterion: 'Median working days to close a correction', target: `${crit.median_days_to_close} or fewer`, actual: med === undefined ? 'none closed yet' : med.toFixed(1), met: med !== undefined && med <= crit.median_days_to_close });
  }
  if (crit.all_models_passing) {
    const sick = latest.flatMap(r => Object.entries(r.works_on).filter(([, w]) => w.tested && w.failed.length).map(([m]) => `${r.skill} on ${m}`));
    const untested = latest.length === 0;
    lines.push({ criterion: 'Every latest release passes on every tested model', target: 'yes', actual: untested ? 'no releases yet' : sick.length ? `no: ${sick.join(', ')}` : 'yes', met: !untested && !sick.length });
  }
  const met = lines.filter(l => l.met).length;
  return {
    org: ws.config.org, start: pc.start, end: addDays(pc.start, days), day, days, lines, met, total: lines.length,
    all_met: lines.length > 0 && met === lines.length, edition: editionName(licenseStatus(ws).edition),
  };
}

export function pilotMarkdown(r: PilotReport): string {
  return [
    `# Pilot report: ${r.org}`,
    '',
    `Day ${r.day} of ${r.days} (${r.start} to ${r.end}) · edition: ${r.edition}`,
    '',
    `**${r.met} of ${r.total} success criteria met.**${r.all_met ? ' The pilot has met everything agreed.' : ''}`,
    '',
    '| Criterion | Target | Now | Met |',
    '|---|---|---|---|',
    ...r.lines.map(l => `| ${l.criterion} | ${l.target} | ${l.actual} | ${l.met ? 'yes' : 'not yet'} |`),
    '',
    '_Counts only. No skill content, questions, answers or names._',
    '',
  ].join('\n');
}
