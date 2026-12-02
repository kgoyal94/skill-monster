import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import type { SkillMeta } from './types.js';
import { sha256 } from './sign.js';
import { looksLikeStorage, markdownToStorage, storageToMarkdown } from '../stores/confluence-format.js';

export type Wiki = 'notion' | 'confluence';

/**
 * Agent-pushed mirroring. "read --dir" writes one Markdown file per section; anything that can
 * reach the team's wiki (an agent with a Notion or Confluence connector, a person) copies them
 * across and back; "write --dir" takes the edited files in. Skill Monster needs no token for it.
 */
export function writeMirror(meta: SkillMeta, sections: Record<string, string>, dir: string, wikiArg?: Wiki) {
  fs.mkdirSync(dir, { recursive: true });
  const st = loadMirrorState(dir);
  const wiki = wikiArg ?? st.wiki;
  if (wikiArg && wikiArg !== st.wiki) saveMirrorState(dir, { ...st, wiki: wikiArg });
  const files: string[] = [];
  for (const id of meta.sections) {
    const f = path.join(dir, `${id}.md`);
    fs.writeFileSync(f, (sections[id] ?? '').replace(/\s*$/, '') + '\n');
    files.push(f);
  }
  if (wiki === 'confluence') {
    // For connectors that only take Confluence storage format (XHTML). Title heading left out: the page title holds it.
    const sdir = path.join(dir, 'confluence');
    fs.mkdirSync(sdir, { recursive: true });
    for (const id of meta.sections) fs.writeFileSync(path.join(sdir, `${id}.html`), markdownToStorage((sections[id] ?? '').replace(/^\s*#\s+[^\n]*\n/, '')) + '\n');
  }
  const heading = (id: string) => (sections[id] ?? '').match(/^#\s+(.+)$/m)?.[1]?.trim() ?? id;
  // Confluence titles must be unique in a space, so they start with the skill's title.
  const title = (id: string) => (wiki === 'confluence' ? `${meta.title ?? meta.name}: ${heading(id)}` : heading(id));
  const rows = mirrorStatus(meta, dir);
  const intro = wiki === 'confluence' ? [
    'One file per section. To mirror into Confluence, pick one parent page in the space (a new, empty one for a test),',
    'make one child page per file, titled exactly as below (Confluence titles must be unique in a space), and give it the file\'s Markdown.',
    'Leave out the first line (the "# " heading): the page title holds it. If your connector asks for a body format, choose Markdown.',
    'If it only takes storage format (XHTML), use confluence/<file id>.html instead: the same content, already converted.',
  ] : [
    'One file per section. To mirror into a wiki such as Notion, make one page per file under the skill\'s page,',
    'titled as below, and paste the file\'s Markdown. You can leave out the first line (the "# " heading): the page title holds it.',
  ];
  fs.writeFileSync(path.join(dir, 'MIRROR.md'), [
    `# ${meta.title ?? meta.name} ${meta.version}: mirror`,
    '',
    ...intro,
    `After pasting, record it: skill-monster mirror ${meta.name} --dir <this folder> --pasted <file id or all> [--page <link>]`,
    'Then the Status column shows which pages need pasting again after the next release.',
    '',
    'To bring edits back, save each page\'s Markdown over its file and run:',
    `skill-monster write ${meta.name} --dir <this folder>          (add --dry-run to only list what differs)`,
    'A missing title heading and the HTML some connectors return (<code>, <br>, &amp;) are not counted as edits.',
    ...(wiki === 'confluence' ? ['A page\'s storage format (XHTML) saved into the .md file works too: it is converted back to Markdown.'] : []),
    '',
    '| File | Page title | Page | Status |',
    '|---|---|---|---|',
    ...rows.map(r => `| ${r.id}.md | ${title(r.id).replace(/\|/g, '\\|')} | ${r.page ?? '–'} | ${r.status} |`),
    '',
  ].join('\n'));
  return files;
}

/**
 * mirror.yaml in the mirror folder remembers which wiki page holds each section and a hash of
 * what was last pasted there, so a re-run lists only the pages that need pasting again.
 * It holds page links, so it stays in the company with the rest of the folder.
 */
export interface MirrorState { pages: Record<string, string>; pasted: Record<string, string>; wiki?: Wiki }
const STATE = 'mirror.yaml';

export function loadMirrorState(dir: string): MirrorState {
  const f = path.join(dir, STATE);
  const raw = fs.existsSync(f) ? (YAML.parse(fs.readFileSync(f, 'utf8')) ?? {}) : {};
  return { pages: raw.pages ?? {}, pasted: raw.pasted ?? {}, ...(raw.wiki ? { wiki: raw.wiki } : {}) };
}

export function saveMirrorState(dir: string, st: MirrorState) {
  fs.writeFileSync(path.join(dir, STATE), '# Which page holds each section, and a hash of what was last pasted there. Written by skill-monster mirror.\n' + YAML.stringify(st));
}

const fileHash = (dir: string, id: string) => {
  const f = path.join(dir, `${id}.md`);
  return fs.existsSync(f) ? sha256(fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n').trim()).slice(0, 16) : undefined;
};

export type MirrorRowStatus = 'up to date' | 'paste again' | 'new page' | 'no file';
export function mirrorStatus(meta: SkillMeta, dir: string) {
  const st = loadMirrorState(dir);
  return meta.sections.map(id => {
    const h = fileHash(dir, id);
    const status: MirrorRowStatus = !h ? 'no file' : !st.pasted[id] ? 'new page' : st.pasted[id] === h ? 'up to date' : 'paste again';
    return { id, page: st.pages[id], status };
  });
}

/** Record that these sections' files were pasted into their pages (and, optionally, which page). */
export function markPasted(meta: SkillMeta, dir: string, ids: string[], page?: string) {
  const st = loadMirrorState(dir);
  const all = ids.includes('all') ? meta.sections : ids;
  if (page && all.length !== 1) throw new Error('--page names one page, so give one section with --pasted.');
  for (const id of all) {
    if (!meta.sections.includes(id)) throw new Error(`No section "${id}". Sections: ${meta.sections.join(', ')}`);
    const h = fileHash(dir, id);
    if (!h) throw new Error(`No ${id}.md in ${dir}. Run: skill-monster read ${meta.name} --dir ${dir}`);
    st.pasted[id] = h;
    if (page) st.pages[id] = page;
  }
  saveMirrorState(dir, st);
  return all;
}

export function readMirror(meta: SkillMeta, dir: string): Record<string, string> {
  if (!fs.existsSync(dir)) throw new Error(`No folder ${dir}. Make it with: skill-monster read ${meta.name} --dir ${dir}`);
  const out: Record<string, string> = {};
  for (const id of meta.sections) {
    const f = path.join(dir, `${id}.md`);
    if (fs.existsSync(f)) out[id] = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
  }
  return out;
}

/**
 * Undo what a wiki round trip does to Markdown that nobody edited: the page title holds the
 * section heading, so the pasted text may lack it; connectors may return inline code as
 * <code>…</code>, line breaks as <br>, and escape &, < and >.
 */
export function normalizeMirrored(incoming: string, current: string) {
  let t = incoming.replace(/\r\n/g, '\n');
  if (looksLikeStorage(t)) t = storageToMarkdown(t);
  t = t
    .replace(/<code>([\s\S]*?)<\/code>/g, (_m, x: string) => '`' + x + '`')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  const heading = current.match(/^\s*(#\s+[^\n]+)\n/)?.[1];
  if (heading && !/^\s*#\s/.test(t)) t = `${heading}\n\n${t.replace(/^\s+/, '')}`;
  return t;
}

/** Sections whose mirror file differs from the store, after normalizing. */
export function mirrorChanges(incoming: Record<string, string>, current: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(incoming)) {
    const cur = current[k] ?? '';
    const n = normalizeMirrored(v, cur);
    if (canon(n) === canon(cur)) continue;
    // Storage format comes back in the converter's own Markdown style (_italic_, blank lines between blocks),
    // so compare it with the current text after the same round trip.
    if (looksLikeStorage(v.trim()) && canon(n) === canon(normalizeMirrored(storageToMarkdown(markdownToStorage(cur)), cur))) continue;
    out[k] = n;
  }
  return out;
}

/** Text compared for "did anyone edit this": trailing spaces, blank lines and the bullet marker don't count. */
const canon = (s: string) => s.replace(/\r\n/g, '\n').split('\n').map(l => l.replace(/\s+$/, '').replace(/^(\s*)\* /, '$1- ')).filter(Boolean).join('\n');
