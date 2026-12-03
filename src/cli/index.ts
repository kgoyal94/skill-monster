#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { c, ok, warn, bad, fail, banner, table, chew, mascot } from './ui.js';
import { Workspace, defaultConfig, readYaml, writeYaml, RECORDS_DIR } from '../core/workspace.js';
import { ensureKey, keyHome, keyDirWarnings } from '../core/sign.js';
import { checkSkill, scanFolder } from '../core/checkup.js';
import { hatch, listStarters, loadStarter, normalizeAnswers, shapeStarter } from '../core/starters.js';
import { release, listReleases, verifyRelease, testSkill, BlockedError } from '../core/release.js';
import { loadSkill, saveSkill, bumpVersion, findBlanks } from '../core/skill.js';
import { fileCorrection, listCorrections, clusters, approve, decline, getCorrection } from '../core/corrections.js';
import { buildDigest, postDigest } from '../core/digest.js';
import { exportSkill } from '../core/export.js';
import { openStore } from '../stores/index.js';
import { parseConfluenceLink } from '../stores/confluence.js';
import { activateLicense, licenseStatus, editionName, LICENSE_FILE } from '../core/license.js';
import { privacyWarning } from '../core/privacy.js';
import { buildPilotReport, pilotMarkdown, DEFAULT_CRITERIA } from '../core/pilot.js';
import { loadExtension, type Extension } from '../core/extension.js';
import type { ModelResult, ReleaseRecord } from '../core/types.js';

import { VERSION, versionLine } from '../core/version.js';
const argv = process.argv.slice(2);
const cmd = argv[0];

const { values: o, positionals: pos } = parseArgs({
  args: argv.slice(1), allowPositionals: true, strict: false,
  options: {
    org: { type: 'string' }, curator: { type: 'string' }, name: { type: 'string' }, owner: { type: 'string' },
    store: { type: 'string' }, answers: { type: 'string' }, yes: { type: 'boolean', short: 'y' },
    offline: { type: 'boolean' }, version: { type: 'string' }, bump: { type: 'string' }, model: { type: 'string' },
    question: { type: 'string' }, pasted: { type: 'string' }, page: { type: 'string' }, answer: { type: 'string' }, wrong: { type: 'string' }, rule: { type: 'string' }, role: { type: 'string' },
    section: { type: 'string' }, old: { type: 'string' }, new: { type: 'string' }, test: { type: 'string' }, expect: { type: 'string' }, exclude: { type: 'string' },
    reason: { type: 'string' }, post: { type: 'boolean' }, format: { type: 'string' }, out: { type: 'string' }, port: { type: 'string' },
    date: { type: 'string' }, 'no-release': { type: 'boolean' }, file: { type: 'string' }, dir: { type: 'string' }, 'keys-dir': { type: 'string' }, 'emit-prompts': { type: 'string' }, 'no-git': { type: 'boolean' }, 'dry-run': { type: 'boolean' }, wiki: { type: 'string' }, names: { type: 'boolean' }, json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
  },
});
const str = (k: string) => (typeof o[k] === 'string' ? (o[k] as string) : undefined);

function worksOnTable(results: ModelResult[] | ReleaseRecord['works_on'], version: string) {
  const rows = (Array.isArray(results) ? results.map(r => [r.model, { pass: r.pass, total: r.total, failed: r.failed, tested: !r.skipped, note: r.skipped }] as const)
    : Object.entries(results).map(([m, w]) => [m, { ...w, note: undefined as string | undefined }] as const));
  return table(rows.map(([m, w]) => {
    if (!w.tested) return [m, c.dim('– NOT RUN'), c.dim(`– / ${w.total}`), c.dim(w.note?.replace(/^skipped: /, '') ?? 'not tested')];
    const good = w.failed.length === 0;
    return [m, good ? c.monster('✓ GUARDING') : c.bite('✗ SICK'), `${w.pass} / ${w.total}`, good ? version : c.bite(`held · ${w.failed[0]}`)];
  }), ['MODEL', 'STATUS', 'TESTS', 'RELEASE']);
}

async function prompt(q: string, hint?: string): Promise<string> {
  if (!process.stdin.isTTY || o.yes) return '';
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const a = await rl.question(`${q}${hint ? c.dim(` (${hint})`) : ''}\n  ${c.monster('→')} `);
  rl.close();
  return a.trim();
}

function printFindings(fs_: { level: string; message: string }[]) {
  for (const f of fs_) console.log(f.level === 'block' ? bad(f.message) : f.level === 'warn' ? warn(f.message) : ok(f.message));
}

async function doRelease(ws: Workspace, name: string, version?: string) {
  const stop = chew(`Testing ${name} on ${ws.config.models.map(m => m.name).join(', ')}`);
  try {
    const { record, results, git } = await release(ws, name, { version, offline: !!o.offline, answersFile: cmd === 'release' ? str('answers') : undefined, git: !o['no-git'] });
    stop();
    for (const r of results.filter(r => r.note)) console.log(c.dim(`  ${r.model}: ${r.note}`));
    console.log(`\n${c.hi('Works-on check')} ${c.dim(`(${results[0]?.total ?? 0} guard tests)`)}:`);
    console.log(worksOnTable(results, record.version));
    for (const r of results.filter(r => !r.skipped && r.failed.length)) console.log(bad(`${r.model} users don't get ${record.version} until ${r.failed.join(', ')} pass${r.failed.length > 1 ? '' : 'es'}.`));
    const tested = results.filter(r => !r.skipped), live = tested.filter(r => !r.failed.length);
    const head = !tested.length ? `${name} ${record.version} signed. Not tested on any model yet, so nobody gets it until it passes.`
      : !live.length ? `${name} ${record.version} signed, but held on every model until the guard tests pass.`
      : `${name} ${record.version} signed and released for ${live.map(r => r.model).join(', ')}`;
    const m = mascot(live.length ? 'full' : 'sick');
    console.log(`\n  ${m[2]}   ${live.length ? ok(c.hi(head)) : warn(c.hi(head))}\n  ${m[3]}   ${c.dim(`Key ${record.key_id} · ${Object.keys(record.files).length} files${git.done ? ` · committed and tagged ${name}-v${record.version}` : ''} · nothing was sent anywhere.`)}\n`);
    if (git.note && !o['no-git']) console.log(warn(git.note));
    return record;
  } catch (e) {
    stop();
    if (e instanceof BlockedError) { console.log(c.hi('\nCheck-up:')); printFindings(e.findings); console.log(c.bite('\nRelease blocked. Fix the items above, then run release again.')); process.exitCode = 1; return; }
    throw e;
  }
}

const HELP = `${banner(VERSION)}
${c.hi('Start')}
  init [folder]            Set up Skill Monster in a folder (check-up, signing key, settings)
                           [--store folder:kb|notion:<link>|confluence:<page link>] [--keys-dir ../.skill-monster-keys]
  starters                 List the starter skills
  new <starter>            Hatch a starter: short interview, visible blanks, seeded guard tests, signed 0.1.0
${c.hi('Every day')}
  check [skill]            Free check-up: passwords, personal data, versions, owner
  test [skill] [--out f.md] Run guard tests on every configured model (your keys)
  test <skill> --emit-prompts f.yaml   Write the questions for answering elsewhere (no keys)
  test <skill> --emit-prompts dir/     The same, one file per test (answers saved as test-NN.answer.md)
  test <skill> --answers f.yaml|dir/   Grade those answers, rubric verdicts included
  release <skill> [--answers f.yaml] [--bump patch|minor] [--no-git]
                           Check, test, sign and release the next version (commits and tags in a git repo)
  verify <skill> [ver]     Check a release's signature and files
  status                   Skills, versions, open corrections, blanks
  read <skill> [--section id] [--dir d] [--wiki confluence]  Print sections, or write one .md per section to a folder
                           (--wiki confluence: page titles unique in a space, plus storage-format copies)
  mirror <skill> --dir d [--pasted ids|all] [--page link]  Which wiki pages need pasting again; record a paste
  write <skill> --dir d [--dry-run]  Take edited sections back from that folder (e.g. after a Notion or Confluence round trip);
                           --dry-run only lists the sections that differ (mirror status)
  write <skill> --section id --file f.md  Replace one section
  report [--out f.md] [--names]  Counts-only run report, safe to share outside the company (skills shown as skill 1, 2…)
${c.hi('Corrections')}
  correct <skill> --question "…" --wrong "…" [--rule "…"] [--role Growth]
  inbox                    Open corrections, grouped when they look like the same problem
  approve <COR…> --section <id> [--old "…"] --new "…" --test "question" --expect "a|b;c"
  decline <COR> --reason "…"
  digest [--post]          Monday digest (posts to SKILL_MONSTER_CHAT_WEBHOOK with --post)
${c.hi('Slack')} ${c.dim('(your own app, on your own server; nothing is sent to Skill Monster)')}
  slack manifest [--out d] The app manifest your org registers, plus the monster icon
  slack check              Check tokens and slack: settings
  slack run [--offline]    Run the app (Socket Mode): flag wrong answers, receipts, digest, approvals
  slack note <skill> [--post]  Draft the release note; --post sends it to slack.release_channel or the webhook
${c.hi('Licence and pilot')} ${c.dim('(checked offline; nothing is sent anywhere)')}
  license status           Which edition this workspace runs: Community (free), Pilot, Team or Enterprise
  license activate <key>   Check a licence key and save it to ${LICENSE_FILE} (or set SKILL_MONSTER_LICENSE)
  pilot start [--date YYYY-MM-DD]  Record day 0 and the default success criteria in skill-monster.yaml
  pilot report [--out f.md] [--json]  Measure the pilot against its agreed criteria (counts only)
${c.hi('Surfaces')}
  desk [--port 4747]       Open the Desk in your browser (runs on this machine)
  mcp                      Run the assistant connector (MCP, stdio)
  export <skill> --format agent-skill|agents-md|instructions --out <dir> [--model Claude]

Flags: --offline skips model calls · --yes accepts defaults · NO_COLOR=1 for plain output`;

/** The paid edition's commands, when @skill-monster/enterprise is installed. Never fatal. */
async function extension(): Promise<Extension | undefined> {
  try { return await loadExtension([process.cwd()]); }
  catch (e) { console.error(warn(`Paid edition not loaded: ${(e as Error).message}`)); return undefined; }
}

function extensionHelp(ext?: Extension) {
  if (!ext) return `\n${c.hi('Paid edition')} ${c.dim('(not installed)')}\n  ${c.dim('Smart sorting of corrections, Microsoft Teams app, quarterly reports: skillmonster.ai/pricing')}`;
  return `\n${c.hi('Paid edition')} ${c.dim(`(${ext.name} ${ext.version})`)}\n${Object.values(ext.commands).map(x => `  ${x.help}`).join('\n')}`;
}

async function main() {
  if (!cmd || cmd === 'help' || o.help || cmd === '--help' || cmd === '-h') { console.log(HELP + extensionHelp(await extension())); return; }
  if (cmd === '--version' || cmd === '-v') { console.log(versionLine()); return; }

  if (cmd === 'init') {
    const dir = path.resolve(pos[0] ?? '.');
    fs.mkdirSync(dir, { recursive: true });
    console.log(banner(VERSION));
    if (Workspace.exists(dir)) { console.log(ok(`Already set up in ${dir}.`)); return; }
    const scan = scanFolder(dir);
    const mdDocs = scan.files.filter(f => /\.mdx?$/i.test(f));
    const cfg = defaultConfig(str('org') ?? path.basename(path.dirname(dir)), str('curator') ?? process.env.USER ?? 'Curator');
    if (str('store')) cfg.store = parseStore(str('store')!);
    if (str('keys-dir')) cfg.keys_dir = str('keys-dir');
    writeYaml(path.join(dir, 'skill-monster.yaml'), cfg);
    const ws = Workspace.find(dir);
    fs.mkdirSync(ws.records('corrections'), { recursive: true });
    const key = ensureKey(ws);
    console.log(ok(`Scanning ${path.basename(dir)} ... found ${scan.files.length} files${mdDocs.length ? `, ${mdDocs.length} docs` : ''}`));
    console.log(ok(`Initialised skill-monster.yaml (rung 0: local, store: ${cfg.store.type})`));
    const home = path.resolve(keyHome(ws));
    console.log(ok(`Signing key ${key.keyId} ${key.created ? 'created' : 'found'}. Private half stays in ${home.startsWith(os.homedir() + path.sep) ? '~' + home.slice(os.homedir().length) : home}.`));
    for (const w of keyDirWarnings(ws)) console.log(warn(w));
    if (scan.findings.length) { console.log(c.hi('\nCheck-up:')); printFindings(scan.findings); }
    if (mdDocs.length && !o['no-release']) {
      const name = str('name') ?? `${path.basename(dir).replace(/[^a-z0-9]+/gi, '-').toLowerCase().replace(/-docs?$/, '')}-playbook`;
      const meta = { name, title: name, version: '0.1.0', owner: cfg.curator, description: `Team playbook from ${path.basename(dir)}.`, sections: [] as string[] };
      fs.mkdirSync(ws.skillDir(name), { recursive: true });
      for (const f of mdDocs.slice(0, 50)) {
        const id = path.relative(dir, f).replace(/\.mdx?$/i, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase();
        meta.sections.push(id);
        fs.mkdirSync(path.join(ws.skillDir(name), 'sections'), { recursive: true });
        fs.copyFileSync(f, path.join(ws.skillDir(name), 'sections', `${id}.md`));
      }
      fs.writeFileSync(path.join(ws.skillDir(name), 'SKILL.md'), `---\nname: ${name}\ndescription: Team playbook from ${path.basename(dir)}.\n---\n# ${name}\n\nAnswer from the sections below. If something is not written here, say you don't know and name ${cfg.curator}. End with "Answered from ${name} <version>".\n`);
      saveSkill(ws, meta);
      const findings = await checkSkill(ws, name);
      if (findings.some(f => f.level === 'block')) {
        console.log(c.hi(`\nSkill ${name} created from ${mdDocs.length} docs, not released yet:`));
        printFindings(findings.filter(f => f.level === 'block'));
        console.log(c.dim(`\nFix those, then run: skill-monster release ${name}`));
      } else {
        const yes = o.yes || !process.stdin.isTTY ? true : /^(y|yes|)$/i.test(await prompt(`Sign and release ${name} 1.0.0? (Y/n)`));
        if (yes) await doRelease(ws, name, '1.0.0');
      }
    }
    console.log(`${c.dim('Next:')} ${c.monster('skill-monster starters')} ${c.dim('then')} ${c.monster('skill-monster new <starter>')} ${c.dim('or')} ${c.monster('skill-monster desk')} ${c.dim('to open the Desk at')} ${c.hi('http://localhost:4747')}`);
    return;
  }

  if (cmd === 'starters') {
    console.log(`\n${c.inv('EGGS')} ${c.hi('Starter skills')} ${c.dim('· one engine, seven content packs')}\n`);
    console.log(table(listStarters().map((s, i) => [c.monster(s.id), s.title + (i === 0 ? c.dim(' (featured)') : ''), c.dim(s.for)])));
    console.log(c.dim(`\nHatch one: skill-monster new <starter>`));
    return;
  }

  const ws = Workspace.find();

  if (cmd === 'new') {
    const id = pos[0];
    if (!id) { console.log(bad('Which starter? Run "skill-monster starters" to see them.')); process.exitCode = 1; return; }
    const raw: Record<string, unknown> = (str('answers') ? readYaml<Record<string, unknown>>(str('answers')!) : null) ?? {};
    // Count the sections that will really be made: extra_sections added, drop_sections left out.
    const st = shapeStarter(loadStarter(id), raw);
    const name = str('name') ?? st.default_skill;
    console.log(`\n${c.inv('EGGS')} ${c.hi(st.id)} ${c.dim(`· ${st.sections.length} sections · seeded guard tests`)}\n`);
    const { section_titles, drop_sections, extra_sections, ...plain } = raw;
    let answers: Record<string, string> = normalizeAnswers(plain);
    const asked = st.interview.filter(q => answers[q.key] === undefined);
    for (const [i, q] of asked.entries()) {
      const a = await prompt(`${c.dim(`[${i + 1}/${asked.length}]`)} ${q.question}`, q.hint ?? 'Enter to skip; it stays a visible blank');
      if (a) answers[q.key] = a;
    }
    const stop = chew('Chewing through your answers');
    const res = await hatch(ws, id, { ...answers, section_titles, drop_sections, extra_sections }, { name, owner: str('owner') });
    stop(ok(c.hi(`${res.meta.sections.length} sections, ${res.filled} filled, ${res.blanks} blanks marked. ${res.tests} guard tests seeded.`)));
    console.log(c.dim('  Blanks are snacks for week one.'));
    if (!o['no-release']) await doRelease(ws, name, '0.1.0');
    console.log(c.dim(`Run skill-monster desk to fill blanks · nothing was sent anywhere.`));
    return;
  }

  if (cmd === 'check') {
    const names = pos[0] ? [pos[0]] : ws.listSkills();
    let blocked = false;
    for (const w of keyDirWarnings(ws)) console.log(warn(w));
    for (const n of names) { console.log(c.hi(`\n${n}`)); const f = await checkSkill(ws, n); printFindings(f); blocked ||= f.some(x => x.level === 'block'); }
    if (blocked) process.exitCode = 1;
    return;
  }

  if (cmd === 'test' && str('emit-prompts')) {
    const n = pos[0] ?? (ws.listSkills().length === 1 ? ws.listSkills()[0] : undefined);
    if (!n) throw new Error('Which skill? skill-monster test <skill> --emit-prompts <file>');
    const { emitPrompts, writePromptFile, writePromptDir, isPromptDir } = await import('../core/external.js');
    const p = await emitPrompts(ws, loadSkill(ws, n), str('model') ?? 'Claude');
    const target = str('emit-prompts')!;
    const dir = isPromptDir(target);
    if (dir) writePromptDir(target, p); else writePromptFile(target, p);
    console.log(ok(`${p.tests.length} guard-test questions for ${n} written to ${target}${dir ? ', one file per test' : ''}.`) + c.dim(` ${p.tests.filter(t => t.rubric).length} also need a verdict.`));
    console.log(c.dim(`  Answer each in a fresh context (see ${dir ? 'HOW_TO.md in the folder' : 'how_to in the file'}), then: skill-monster test ${n} --answers ${target}`));
    return;
  }

  if (cmd === 'test') {
    const md: string[] = ['### 👾 Skill Monster works-on check', '', '| Skill | Model | Status | Tests | Failing |', '|---|---|---|---|---|'];
    for (const n of pos[0] ? [pos[0]] : ws.listSkills()) {
      const meta = loadSkill(ws, n);
      const stop = chew(`Testing ${n}`);
      const { results } = await testSkill(ws, meta, { offline: !!o.offline, answersFile: str('answers'), models: str('model') ? [str('model')!] : undefined });
      stop();
      console.log(`\n${c.hi(n)} ${c.dim(meta.version)}`);
      console.log(worksOnTable(results, meta.version));
      for (const r of results) for (const x of r.outcomes.filter(x => !x.pass)) console.log(fail(`${r.model} ${x.id}: ${x.reason}`));
      for (const r of results.filter(r => r.note)) console.log(c.dim(`  ${r.model}: ${r.note}`));
      if (results.some(r => r.failed.length)) process.exitCode = 1;
      for (const r of results) md.push(`| ${n} ${meta.version} | ${r.model} | ${r.skipped ? 'not run' : r.failed.length ? '✗ sick' : '✓ guarding'} | ${r.skipped ? '–' : `${r.pass} / ${r.total}`} | ${r.skipped ? r.skipped.replace(/^skipped: /, '') : r.failed.join(', ') || '–'} |`);
    }
    if (str('out')) {
      md.push('', '_A model that fails stays on its last passing version. Nothing was sent anywhere except to your own model providers._');
      fs.writeFileSync(str('out')!, md.join('\n') + '\n');
    }
    return;
  }

  if (cmd === 'release') {
    const n = pos[0] ?? (ws.listSkills().length === 1 ? ws.listSkills()[0] : undefined);
    if (!n) throw new Error('Which skill? skill-monster release <skill>');
    const meta = loadSkill(ws, n);
    const prev = listReleases(ws, n)[0];
    let v = str('version') ?? meta.version;
    if (!str('version') && prev && prev.version === meta.version) v = bumpVersion(meta.version, (str('bump') as any) ?? 'patch');
    await doRelease(ws, n, v);
    return;
  }

  if (cmd === 'verify') {
    const n = pos[0]; if (!n) throw new Error('skill-monster verify <skill> [version]');
    const vs = pos[1] ? [pos[1]] : listReleases(ws, n).map(r => r.version);
    for (const v of vs) { const r = verifyRelease(ws, n, v); console.log(r.ok ? ok(`${n} ${v}: ${r.reason}`) : bad(`${n} ${v}: ${r.reason}`)); if (!r.ok) process.exitCode = 1; }
    return;
  }

  if (cmd === 'status') {
    const open = listCorrections(ws, 'open');
    console.log(banner(VERSION, [c.dim(`${ws.config.org} · ${editionName(licenseStatus(ws).edition)} edition · rung ${ws.config.rung} · store: ${openStore(ws).describe()}`)]));
    const pw = privacyWarning(ws); if (pw) console.log(warn(pw));
    const rows: string[][] = [];
    for (const n of ws.listSkills()) {
      const m = loadSkill(ws, n); const rel = listReleases(ws, n)[0];
      let blanks = '–';
      try { blanks = String(findBlanks(await openStore(ws).readSections(m)).length); } catch { /* store offline */ }
      rows.push([c.monster(n), rel?.version ?? c.dim('unreleased'), m.owner, String(open.filter(x => x.skill === n).length), blanks]);
    }
    console.log(rows.length ? table(rows, ['SKILL', 'RELEASED', 'OWNER', 'OPEN', 'BLANKS']) : c.dim('No skills yet. Run skill-monster starters, then skill-monster new <starter>.'));
    return;
  }

  if (cmd === 'license') {
    const sub = pos[0] ?? 'status';
    if (sub === 'activate') {
      const key = pos[1] ?? (str('file') ? fs.readFileSync(str('file')!, 'utf8') : undefined);
      if (!key) throw new Error('skill-monster license activate <key>   (or --file key.txt)');
      const p = activateLicense(ws, key);
      console.log(ok(`${editionName(p.edition)} licence for ${p.org} activated, up to ${p.users} people, valid until ${p.expires}.`));
      console.log(c.dim(`  Saved to ${LICENSE_FILE}. Checked on this machine; nothing was sent anywhere.`));
      return;
    }
    if (sub === 'status') {
      const st = licenseStatus(ws);
      if (o.json) { console.log(JSON.stringify(st, null, 2)); return; }
      console.log(st.valid ? ok(st.reason) : warn(st.reason));
      if (st.edition === 'community') console.log(c.dim('  Everything in the open-source core keeps working. Pricing and pilots: https://skillmonster.ai/pricing/'));
      else if ((st.days_left ?? 99) <= 14) console.log(warn(`Ends in ${st.days_left} days. After that the workspace runs as Community; nothing is locked or deleted.`));
      const pw = privacyWarning(ws); if (pw) console.log(warn(pw));
      return;
    }
    throw new Error('skill-monster license status|activate <key>');
  }

  if (cmd === 'pilot') {
    const sub = pos[0] ?? 'report';
    if (sub === 'start') {
      const start = str('date') ?? new Date().toISOString().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) throw new Error('--date should look like 2026-12-07');
      if (ws.config.pilot && !o.yes) throw new Error(`A pilot already started on ${ws.config.pilot.start}. Add --yes to start over.`);
      ws.config.pilot = { start, days: 60, criteria: { ...DEFAULT_CRITERIA } };
      ws.saveConfig();
      console.log(ok(`Pilot day 0 is ${start}. Default success criteria written to skill-monster.yaml (pilot:).`));
      console.log(c.dim('  Change them to match what you agreed in writing, and set audience: so "people reached" counts. Then run skill-monster pilot report.'));
      return;
    }
    if (sub === 'report') {
      const r = buildPilotReport(ws);
      if (o.json) { console.log(JSON.stringify(r, null, 2)); return; }
      const md = pilotMarkdown(r);
      if (str('out')) { fs.writeFileSync(str('out')!, md); console.log(ok(`Wrote ${str('out')}`)); }
      console.log(banner(VERSION, [`${c.hi('Pilot report')} ${c.dim(`${r.org} · day ${r.day} of ${r.days}`)}`]));
      console.log(table(r.lines.map(l => [l.criterion, l.target, l.actual, l.met ? c.monster('✓ MET') : c.bite('NOT YET')]), ['CRITERION', 'TARGET', 'NOW', '']));
      console.log(`\n  ${r.all_met ? ok(c.hi(`All ${r.total} criteria met.`)) : warn(`${r.met} of ${r.total} criteria met.`)}`);
      return;
    }
    throw new Error('skill-monster pilot start|report');
  }

  if (cmd === 'read') {
    const n = pos[0]; if (!n) throw new Error('skill-monster read <skill> [--section <id>] [--dir <folder>]');
    const meta = loadSkill(ws, n);
    const sections = await openStore(ws).readSections(meta);
    if (str('dir')) {
      const { writeMirror } = await import('../core/mirror.js');
      const wiki = str('wiki');
      if (wiki && wiki !== 'confluence' && wiki !== 'notion') throw new Error('--wiki takes notion or confluence.');
      const files = writeMirror(meta, sections, path.resolve(str('dir')!), wiki as 'notion' | 'confluence' | undefined);
      console.log(ok(`${files.length} sections of ${n} written to ${str('dir')}, one Markdown file each, plus MIRROR.md.`));
      return;
    }
    const ids = str('section') ? [str('section')!] : meta.sections;
    for (const id of ids) {
      if (!(id in sections)) throw new Error(`No section "${id}". Sections: ${meta.sections.join(', ')}`);
      console.log(`<!-- section: ${id} -->\n${sections[id].trim()}\n`);
    }
    return;
  }

  if (cmd === 'write') {
    const n = pos[0], id = str('section'), file = str('file');
    if (n && str('dir')) {
      const { readMirror, mirrorChanges } = await import('../core/mirror.js');
      const meta = loadSkill(ws, n);
      const store = openStore(ws);
      const current = await store.readSections(meta);
      const incoming = readMirror(meta, path.resolve(str('dir')!));
      const diff = mirrorChanges(incoming, current);
      const changed = Object.keys(diff);
      const dry = !!o['dry-run'];
      if (!dry) for (const k of changed) await store.writeSection(meta, k, diff[k]);
      const missing = meta.sections.filter(k => !(k in incoming));
      const s_ = changed.length > 1 ? 's' : '';
      console.log(ok(!changed.length ? `No changes: every section in ${str('dir')} matches the store.`
        : dry ? `${changed.length} section${s_} of ${n} differ from the store: ${changed.join(', ')}. Nothing was written.`
        : `Updated ${changed.length} section${s_} of ${n}: ${changed.join(', ')}.`)
        + (missing.length ? c.dim(` Not in the folder, left as they were: ${missing.join(', ')}.`) : ''));
      return;
    }
    if (!n || !id || !file) throw new Error('skill-monster write <skill> --section <id> --file <markdown file>, or write <skill> --dir <folder>');
    const meta = loadSkill(ws, n);
    if (!meta.sections.includes(id)) throw new Error(`No section "${id}". Sections: ${meta.sections.join(', ')}`);
    await openStore(ws).writeSection(meta, id, fs.readFileSync(file, 'utf8'));
    console.log(ok(`Section ${id} of ${n} replaced in ${openStore(ws).describe()}.`) + c.dim(' Run skill-monster check, then release.'));
    return;
  }

  if (cmd === 'mirror') {
    const n = pos[0], d = str('dir');
    if (!n || !d) throw new Error('skill-monster mirror <skill> --dir <folder> [--pasted <section,…|all> [--page <link>]]');
    const { mirrorStatus, markPasted } = await import('../core/mirror.js');
    const meta = loadSkill(ws, n), dir = path.resolve(d);
    if (str('pasted')) {
      const done = markPasted(meta, dir, str('pasted')!.split(',').map(x => x.trim()).filter(Boolean), str('page'));
      console.log(ok(`Recorded ${done.length} section${done.length > 1 ? 's' : ''} as pasted: ${done.join(', ')}.`));
    }
    const rows = mirrorStatus(meta, dir);
    console.log(table(rows.map(r => [r.id, r.page ?? c.dim('–'), r.status === 'up to date' ? c.monster(r.status) : c.warn(r.status)]), ['SECTION', 'PAGE', 'STATUS']));
    const todo = rows.filter(r => r.status === 'paste again' || r.status === 'new page');
    if (todo.length) console.log(c.dim(`  ${todo.length} to paste: ${todo.map(r => r.id).join(', ')}. After pasting: skill-monster mirror ${n} --dir ${d} --pasted <ids>`));
    return;
  }

  if (cmd === 'report') {
    const { buildReport } = await import('../core/report.js');
    const r = await buildReport(ws, versionLine(), { names: !!o.names });
    if (str('out')) { fs.writeFileSync(str('out')!, r); console.log(ok(`Report written to ${str('out')}. It holds counts only; read it before you share it.`)); }
    else console.log(r);
    return;
  }

  if (cmd === 'correct') {
    const n = pos[0]; if (!n || !str('question') || !str('wrong')) throw new Error('skill-monster correct <skill> --question "…" --wrong "…" [--rule "…"] [--role Growth]');
    const cor = fileCorrection(ws, { skill: n, question: str('question')!, answer: str('answer'), what_was_wrong: str('wrong')!, suggested_rule: str('rule'), reporter_role: str('role') });
    console.log(ok(`Correction ${c.hi(cor.id)} filed for ${loadSkill(ws, n).owner}.`) + (cor.removed.length ? c.dim(` Removed: ${cor.removed.join(', ')}.`) : ''));
    console.log(c.dim(`  Receipt token: ${cor.receipt_token}`));
    return;
  }

  if (cmd === 'inbox') {
    const open = listCorrections(ws, 'open');
    if (!open.length) { const m = mascot('full'); console.log(`\n  ${m[2]}   ${c.hi('Inbox zero. The monster is full.')}\n  ${m[3]}\n`); return; }
    const groups = clusters(open);
    const same = groups.filter(g => g.length > 1).reduce((n, g) => n + g.length, 0);
    console.log(`\n${c.hi(`${open.length} open`)}${same ? c.dim(` · ${same} look like the same problem`) : ''}\n`);
    for (const g of groups) {
      console.log(`${c.monster(g.map(x => x.id).join(' + '))}  ${c.dim(`${g[0].skill} ${g[0].version} · ${[...new Set(g.map(x => x.reporter_role))].join(', ')}`)}${g.length > 1 ? '  ' + c.inv(`${g.length} SIMILAR`) : ''}`);
      console.log(`  ${g[0].what_was_wrong}${g[0].suggested_rule ? c.dim(`\n  Suggested: ${g[0].suggested_rule}`) : ''}\n`);
    }
    return;
  }

  if (cmd === 'approve') {
    if (!pos.length || !str('section') || !str('new') || !str('test') || !str('expect')) throw new Error('skill-monster approve <COR…> --section <id> [--old "…"] --new "…" --test "question" --expect "a|b;c" [--exclude "x;y"]');
    const include = str('expect')!.split(';').map(g => g.split('|').map(s => s.trim()).filter(Boolean)).filter(g => g.length);
    const stop = chew('Changing the rule, adding the guard test, testing on every model');
    const out = await approve(ws, { ids: pos, section: str('section')!, old_text: str('old'), new_text: str('new')!, test: { question: str('test')!, include, exclude: str('exclude')?.split(';').map(s => s.trim()) }, curator: str('curator') ?? ws.config.curator, offline: !!o.offline });
    stop();
    console.log(worksOnTable(out.results, out.record.version));
    console.log(ok(c.hi(`${out.record.skill} ${out.record.version} signed and released.`)) + c.dim(' The monster ate the old rule.'));
    for (const r of out.receipts) console.log(c.dim(`  Receipt for ${r.correction}: ${r.message}`));
    return;
  }

  if (cmd === 'decline') {
    const cor = decline(ws, pos[0], str('curator') ?? ws.config.curator, str('reason') ?? 'Declined');
    console.log(ok(`${cor.id} declined. The reporter will see: "${cor.resolution?.note}"`));
    return;
  }

  if (cmd === 'digest') {
    const d = await buildDigest(ws);
    console.log(d.text);
    if (o.post) {
      const hook = process.env.SKILL_MONSTER_CHAT_WEBHOOK;
      if (!hook) throw new Error('Set SKILL_MONSTER_CHAT_WEBHOOK to your team chat incoming webhook to post the digest.');
      await postDigest(hook, d); console.log(ok('Posted to team chat.'));
    }
    return;
  }

  if (cmd === 'export') {
    const n = pos[0]; if (!n) throw new Error('skill-monster export <skill> --format agent-skill|agents-md|instructions --out <dir>');
    const out = exportSkill(ws, n, (str('format') as any) ?? 'agent-skill', path.resolve(str('out') ?? 'export'), str('model'));
    console.log(ok(`Exported to ${out}`));
    return;
  }

  if (cmd === 'slack') {
    await slackCommand(ws);
    return;
  }

  if (cmd === 'desk') {
    const { startDesk } = await import('../desk/server.js');
    const port = Number(str('port') ?? 4747);
    await startDesk(ws, port);
    console.log(banner(VERSION, [`${c.hi('The Desk')} is open at ${c.monster(`http://localhost:${port}`)}`, c.dim('Runs on this machine. Nothing leaves it. Ctrl+C to stop.')]));
    return;
  }

  if (cmd === 'mcp') {
    const { runMcp } = await import('../mcp/server.js');
    await runMcp(ws);
    return;
  }

  const ext = await extension();
  const xc = ext?.commands[cmd];
  if (xc) { await xc.run({ workspace: () => ws, args: argv.slice(1), coreVersion: VERSION }); return; }

  console.log(bad(`Unknown command "${cmd}".`) + c.dim(' Run skill-monster help.'));
  process.exitCode = 1;
}

async function slackCommand(ws: Workspace) {
  const sub = pos[0];
  const { slackManifest, monsterIcon } = await import('../slack/manifest.js');
  const { SlackApp, parseDigestAt, storeLabel } = await import('../slack/app.js');
  const { slackApi } = await import('../slack/api.js');
  const { releaseNote } = await import('../slack/messages.js');
  const bot = process.env.SLACK_BOT_TOKEN, appToken = process.env.SLACK_APP_TOKEN;

  if (sub === 'manifest') {
    const m = JSON.stringify(slackManifest(ws.config.org), null, 2);
    if (!str('out')) { console.log(m); return; }
    const dir = path.resolve(str('out')!);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'slack-manifest.json'), m + '\n');
    fs.writeFileSync(path.join(dir, 'skill-monster-icon.png'), monsterIcon());
    console.log(ok(`Wrote slack-manifest.json and skill-monster-icon.png to ${dir}`));
    console.log(c.dim('  Create the app at api.slack.com/apps → From an app manifest, upload the icon, turn on an app-level token (connections:write),\n  install it to your workspace, then set SLACK_BOT_TOKEN and SLACK_APP_TOKEN where the app runs.'));
    return;
  }

  if (sub === 'check') {
    const s = ws.config.slack ?? {};
    let good = true;
    const say = (pass: boolean, msg: string) => { console.log(pass ? ok(msg) : bad(msg)); if (!pass) good = false; };
    if (bot) {
      try { const a = await slackApi(bot)('auth.test'); say(true, `Bot token works: ${a.team} as @${a.user}.`); if (s.team_id && a.team_id !== s.team_id) say(false, `slack.team_id is ${s.team_id} but the token is for ${a.team_id}.`); }
      catch (e) { say(false, `SLACK_BOT_TOKEN: ${(e as Error).message}`); }
    } else say(false, 'SLACK_BOT_TOKEN is not set (xoxb-…).');
    if (appToken) {
      const { openConnection } = await import('../slack/socket.js');
      try { await openConnection(appToken); say(true, 'App token works (Socket Mode).'); } catch (e) { say(false, (e as Error).message); }
    } else say(false, 'SLACK_APP_TOKEN is not set (xapp-…, with connections:write).');
    const n = Object.keys(s.curators ?? {}).length;
    if (n) console.log(ok(`${n} curator${n === 1 ? '' : 's'} can approve from Slack.`));
    else console.log(warn('No slack.curators yet, so nobody can approve or decline from Slack. Flagging and receipts still work.'));
    try { const d = parseDigestAt(s.digest_at); console.log(ok(d ? `Digest goes ${s.digest_at ?? 'mon 09:00'} (server time) to ${s.digest_channel ? `channel ${s.digest_channel}` : 'each curator by DM'}.` : 'Scheduled digest is off.')); }
    catch (e) { say(false, (e as Error).message); }
    console.log(s.release_channel ? ok(`Release notes can go to channel ${s.release_channel}.`) : c.dim('  No slack.release_channel: release notes are drafts to paste.'));
    if (!s.desk_url) console.log(warn('No slack.desk_url: Review buttons point at http://localhost:4747, which only works on the curator\'s own machine.'));
    if (!good) process.exitCode = 1;
    return;
  }

  if (sub === 'note') {
    const name = pos[1]; if (!name) throw new Error('skill-monster slack note <skill> [--post]');
    const rec = listReleases(ws, name)[0];
    if (!rec) throw new Error(`${name} has no release yet. Release it first.`);
    const note = releaseNote(ws.config, loadSkill(ws, name), rec, storeLabel(ws.config.store));
    console.log(note.text);
    if (!o.post) { console.log(c.dim('\n  Draft only. Add --post to send it, or paste it yourself.')); return; }
    const ch = ws.config.slack?.release_channel, hook = process.env.SKILL_MONSTER_CHAT_WEBHOOK;
    if (bot && ch) { await slackApi(bot)('chat.postMessage', { channel: ch, text: note.text, blocks: note.blocks, unfurl_links: false }); console.log(ok(`Posted to channel ${ch}.`)); }
    else if (hook) { await postDigest(hook, note); console.log(ok('Posted to team chat.')); }
    else throw new Error('To post, set SLACK_BOT_TOKEN and slack.release_channel, or SKILL_MONSTER_CHAT_WEBHOOK.');
    return;
  }

  if (sub === 'run') {
    if (!bot || !appToken) throw new Error('Set SLACK_BOT_TOKEN (xoxb-…) and SLACK_APP_TOKEN (xapp-…). Run "skill-monster slack manifest" to create the app first.');
    const { runSocketMode } = await import('../slack/socket.js');
    const log = (m: string) => console.log(`${c.dim(new Date().toISOString().slice(11, 19))} ${m}`);
    const call = slackApi(bot);
    const app = new SlackApp(ws, {
      call, log, offline: !!o.offline,
      respond: async (url, body) => {
        if (!/^https:\/\/hooks\.slack\.com\//.test(url)) throw new Error('Refused a response URL outside hooks.slack.com.');
        await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      },
    });
    parseDigestAt(ws.config.slack?.digest_at);
    if (!Object.keys(ws.config.slack?.curators ?? {}).length) console.log(warn('No slack.curators: nobody can approve from Slack yet.'));
    console.log(banner(VERSION, [`${c.hi('Slack app')} running for ${ws.config.org} (Socket Mode)`, c.dim('Talks only to slack.com with your tokens. Nothing is sent to Skill Monster. Ctrl+C to stop.')]));
    const timer = setInterval(() => { void app.tick(); }, 60_000);
    void app.tick();
    try { await runSocketMode({ appToken, handle: (t, p) => app.handle(t, p), log }); }
    finally { clearInterval(timer); }
    return;
  }

  throw new Error('skill-monster slack manifest|check|run|note. See skill-monster help.');
}

function parseStore(s: string) {
  const [type, a, b] = s.split(':');
  if (type === 'notion') return { type: 'notion' as const, root_page: s.slice('notion:'.length) };
  if (type === 'confluence') {
    // confluence:<page or space link>, or confluence:<site>/<SPACE>[/<parent page id>]
    const rest = s.slice('confluence:'.length);
    const short = rest.match(/^([^/]+\.[^/]+)\/([^/]+)(?:\/(\d+))?$/);
    const p = short ? { site: short[1], space: short[2], page: short[3] } : parseConfluenceLink(rest);
    if (!p.space) throw new Error('Give the space too: --store confluence:<link to the parent page>, or confluence:acme.atlassian.net/KB');
    return { type: 'confluence' as const, site: parseConfluenceLink(p.site).site, space: p.space, ...(p.page ? { parent_page: p.page } : {}) };
  }
  if (type === 'airtable') return { type: 'airtable' as const, base: a, table: b ?? 'Knowledge' };
  if (type === 'folder') return { type: 'folder' as const, path: a };
  return { type: 'git' as const };
}

main().catch(e => { console.error(bad(e.message ?? String(e))); process.exitCode = 1; });
void getCorrection; void RECORDS_DIR;
