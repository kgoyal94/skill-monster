import fs from 'node:fs';
import os from 'node:os';
import type { Workspace } from './workspace.js';
import { findBlanks, loadSkill, loadTests } from './skill.js';
import { listReleases, verifyRelease } from './release.js';
import { listCorrections } from './corrections.js';
import { checkSkill } from './checkup.js';
import { openStore } from '../stores/index.js';

/**
 * A run report that is safe to send outside the company: counts, versions, model names,
 * provider types and test ids only. It never includes skill content, questions, answers,
 * test expectations, error text, names, page ids or paths.
 */
export async function buildReport(ws: Workspace, toolVersion: string, opts: { names?: boolean } = {}) {
  const lines: string[] = [
    '# Skill Monster run report',
    '',
    '_Counts only. No knowledge-base content, questions, answers, names, page ids or paths._',
    '',
    `- Skill Monster ${toolVersion} · Node ${process.version} · ${os.platform()}`,
    `- Store type: ${ws.config.store.type}`,
    `- Models: ${ws.config.models.map(m => `${m.name} (${m.provider})`).join(', ') || 'none'}`,
    `- allow_untested: ${!!ws.config.allow_untested}`,
  ];
  let storeOk = true;
  for (const [i, n] of ws.listSkills().entries()) {
    // A skill's name can reveal the domain, so it's shown only when asked for (report --names).
    const label = opts.names ? n : `skill ${i + 1}`;
    const meta = loadSkill(ws, n);
    const tests = loadTests(ws, n);
    const rels = listReleases(ws, n);
    const latest = rels[0];
    let blanks = '?', chars = '?', emptySections = '?', findings = '?';
    try {
      const sections = await openStore(ws).readSections(meta);
      blanks = String(findBlanks(sections).length);
      chars = String(Object.values(sections).reduce((a, s) => a + s.length, 0));
      emptySections = String(Object.values(sections).filter(s => !s.trim()).length);
      const f = await checkSkill(ws, n);
      findings = `${f.filter(x => x.level === 'block').length} block, ${f.filter(x => x.level === 'warn').length} warn`;
    } catch { storeOk = false; }
    const verified = rels.filter(r => { try { return verifyRelease(ws, n, r.version).ok; } catch { return false; } }).length;
    lines.push('', `## ${label}${rels.length ? "" : " (unreleased)"} · starter: ${meta.starter ?? "none"}`, '',
      `- Sections: ${meta.sections.length} (${emptySections} empty) · content size: ${chars} characters · visible blanks: ${blanks}`,
      `- Guard tests: ${tests.length} (${tests.filter(t => t.seeded).length} seeded, ${tests.filter(t => !t.seeded).length} added)`,
      `- Check-up: ${findings}`,
      `- Releases: ${rels.length} (${verified} verify) · latest: ${latest?.version ?? 'none'}`);
    if (latest) {
      lines.push('', '| Model | Tested | Passed | Failing test ids |', '|---|---|---|---|');
      for (const [m, w] of Object.entries(latest.works_on)) lines.push(`| ${m} | ${w.tested ? 'yes' : 'no'} | ${w.tested ? `${w.pass} / ${w.total}` : '–'} | ${w.failed.join(', ') || '–'} |`);
    }
    const cors = listCorrections(ws).filter(c => c.skill === n);
    lines.push('', `- Corrections: ${cors.length} (${['open', 'approved', 'declined', 'snoozed'].map(s => `${cors.filter(c => c.status === s).length} ${s}`).join(', ')})`);
  }
  if (!ws.listSkills().length) lines.push('', 'No skills yet.');
  if (!storeOk) lines.push('', '- The store could not be read when this report ran (counts marked "?").');
  return lines.join('\n') + '\n';
}

export function writeReport(file: string, text: string) { fs.writeFileSync(file, text); }
