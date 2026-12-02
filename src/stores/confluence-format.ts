/**
 * Confluence storage format (XHTML plus ac:/ri: macros) to Markdown and back.
 * Used by the Confluence store, and by "write --dir" when a connector hands back a page's
 * storage format instead of Markdown. Small and tolerant on purpose: it reads what people
 * actually put on KB pages (headings, lists, tasks, tables, code, panels, links) and says
 * so in the text when it meets a macro it can't read, instead of dropping it silently.
 */

export type HNode =
  | { tag: '#text'; text: string; cdata?: boolean; start: number; end: number }
  | { tag: string; attrs: Record<string, string>; children: HNode[]; start: number; end: number };
type El = Extract<HNode, { attrs: any }>;

const VOID = new Set(['br', 'hr', 'img', 'col', 'meta', 'input', 'wbr']);
const ENT: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”',
  ndash: '–', mdash: '—', hellip: '…', middot: '·', bull: '•', rarr: '→', larr: '←', times: '×',
  le: '≤', ge: '≥', ne: '≠', copy: '©', reg: '®', trade: '™', euro: '€', pound: '£', deg: '°',
};
export const decodeEntities = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
  return ENT[e.toLowerCase()] ?? m;
}).replace(/ /g, ' ');
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Parses storage format into a tree. Each node keeps its source offsets, so one block can be rewritten in place. */
export function parseStorage(src: string): HNode[] {
  const root: El = { tag: '#root', attrs: {}, children: [], start: 0, end: src.length };
  const stack: El[] = [root];
  const top = () => stack[stack.length - 1];
  let i = 0;
  const TAG = /^<([A-Za-z][\w:.-]*)((?:\s+[\w:.-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>/;
  while (i < src.length) {
    if (src.startsWith('<![CDATA[', i)) {
      const e = src.indexOf(']]>', i); const end = e < 0 ? src.length : e + 3;
      top().children.push({ tag: '#text', text: src.slice(i + 9, e < 0 ? src.length : e), cdata: true, start: i, end });
      i = end; continue;
    }
    if (src.startsWith('<!--', i)) { const e = src.indexOf('-->', i); i = e < 0 ? src.length : e + 3; continue; }
    if (src.startsWith('</', i)) {
      const m = src.slice(i).match(/^<\/([A-Za-z][\w:.-]*)\s*>/);
      if (m) {
        const name = m[1].toLowerCase();
        const at = stack.map(s => s.tag).lastIndexOf(name);
        if (at > 0) { while (stack.length > at) { const el = stack.pop()!; el.end = i + m[0].length; } }
        i += m[0].length; continue;
      }
    }
    if (src[i] === '<') {
      const m = src.slice(i).match(TAG);
      if (m) {
        const attrs: Record<string, string> = {};
        for (const a of m[2].matchAll(/([\w:.-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) attrs[a[1].toLowerCase()] = decodeEntities(a[2] ?? a[3] ?? a[4] ?? '');
        const el: El = { tag: m[1].toLowerCase(), attrs, children: [], start: i, end: i + m[0].length };
        top().children.push(el);
        if (!m[3] && !VOID.has(el.tag)) stack.push(el);
        i += m[0].length; continue;
      }
    }
    const next = src.indexOf('<', i + 1);
    const end = next < 0 ? src.length : next;
    top().children.push({ tag: '#text', text: decodeEntities(src.slice(i, end)), start: i, end });
    i = end;
  }
  return root.children;
}

const isEl = (n: HNode): n is El => n.tag !== '#text';
const kids = (n: HNode) => (isEl(n) ? n.children : []);
const find = (n: HNode, tag: string): El | undefined => kids(n).find(c => c.tag === tag) as El | undefined;
const param = (n: HNode, name: string) => {
  const p = kids(n).find(c => isEl(c) && c.tag === 'ac:parameter' && c.attrs['ac:name'] === name);
  return p ? rawText(p).trim() : undefined;
};
const rawText = (n: HNode): string => (n.tag === '#text' ? (n as any).text : kids(n).map(rawText).join(''));

const BLOCK = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'table', 'pre', 'blockquote', 'hr', 'div', 'section',
  'ac:task-list', 'ac:layout', 'ac:layout-section', 'ac:layout-cell', 'ac:rich-text-body', 'tbody', 'thead', 'li']);
const PANELS = new Set(['info', 'note', 'warning', 'tip', 'panel', 'success', 'error']);
const SKIP_MACROS = new Set(['toc', 'children', 'pagetree', 'recently-updated', 'anchor', 'contributors', 'page-index', 'livesearch', 'create-from-template']);
const isBlockMacro = (n: HNode) => isEl(n) && n.tag === 'ac:structured-macro' && !['status', 'jira', 'anchor'].includes(n.attrs['ac:name']);
const isBlock = (n: HNode) => isEl(n) && (BLOCK.has(n.tag) || isBlockMacro(n));

function inline(nodes: HNode[]): string {
  let s = '';
  for (const n of nodes) {
    if (n.tag === '#text') { s += (n as any).cdata ? (n as any).text : (n as any).text.replace(/\s+/g, ' '); continue; }
    const el = n as El; const inner = () => inline(el.children);
    const wrap = (mark: string) => { const t = inner(); return t.trim() ? t.replace(/^(\s*)(.*?)(\s*)$/s, `$1${mark}$2${mark}$3`) : t; };
    switch (el.tag) {
      case 'strong': case 'b': s += wrap('**'); break;
      case 'em': case 'i': s += wrap('_'); break;
      case 'code': s += '`' + rawText(el) + '`'; break;
      case 'br': s += '\n'; break;
      case 'a': { const t = inner().trim(); s += el.attrs.href ? `[${t || el.attrs.href}](${el.attrs.href})` : t; break; }
      case 'ac:link': {
        const body = find(el, 'ac:plain-text-link-body') ?? find(el, 'ac:link-body');
        const page = find(el, 'ri:page'), user = find(el, 'ri:user');
        s += body ? inline(body.children).trim() : page ? page.attrs['ri:content-title'] ?? '' : user ? '@user' : ''; break;
      }
      case 'ac:structured-macro': {
        const name = el.attrs['ac:name'];
        if (name === 'status') s += `[${param(el, 'title') ?? ''}]`;
        else if (name === 'jira') s += `(Jira ${param(el, 'key') ?? 'issues'})`;
        else if (name === 'anchor') s += '';
        else s += inline(el.children.filter(c => isEl(c) && (c.tag === 'ac:rich-text-body' || c.tag === 'ac:plain-text-body')));
        break;
      }
      case 'ac:parameter': case 'ac:task-id': case 'ac:emoticon': case 'ac:image': case 'img': break;
      case 'time': s += el.attrs.datetime ?? inner(); break;
      default: s += inner();
    }
  }
  return s;
}

const cleanLine = (s: string) => s.split('\n').map(l => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean).join('\n');

/** One cell or list item: its inline text, with paragraphs inside it joined by a space. */
function flat(nodes: HNode[]): string {
  const parts: string[] = []; let run: HNode[] = [];
  const flush = () => { if (run.length) parts.push(inline(run)); run = []; };
  for (const n of nodes) {
    if (isEl(n) && (n.tag === 'p' || n.tag === 'div')) { flush(); parts.push(inline(n.children)); }
    else if (isBlock(n)) flush();
    else run.push(n);
  }
  flush();
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function listItems(el: El, indent: string): string[] {
  const out: string[] = [];
  const ordered = el.tag === 'ol';
  for (const li of el.children) {
    if (!isEl(li) || li.tag !== 'li') continue;
    const own = li.children.filter(c => !(isEl(c) && ['ul', 'ol', 'ac:task-list'].includes(c.tag)));
    out.push(`${indent}${ordered ? '1.' : '-'} ${flat(own)}`);
    for (const c of li.children) {
      if (isEl(c) && (c.tag === 'ul' || c.tag === 'ol')) out.push(...listItems(c, indent + (ordered ? '   ' : '  ')));
      if (isEl(c) && c.tag === 'ac:task-list') out.push(...taskItems(c, indent + (ordered ? '   ' : '  ')));
    }
  }
  return out;
}

function taskItems(el: El, indent: string): string[] {
  const out: string[] = [];
  for (const t of el.children) {
    if (!isEl(t) || t.tag !== 'ac:task') continue;
    const done = (find(t, 'ac:task-status') ? rawText(find(t, 'ac:task-status')!) : '').trim() === 'complete';
    const body = find(t, 'ac:task-body');
    const own = body ? body.children.filter(c => !(isEl(c) && ['ul', 'ol', 'ac:task-list'].includes(c.tag))) : [];
    out.push(`${indent}- [${done ? 'x' : ' '}] ${flat(own)}`);
    for (const c of body?.children ?? []) {
      if (isEl(c) && (c.tag === 'ul' || c.tag === 'ol')) out.push(...listItems(c, indent + '  '));
      if (isEl(c) && c.tag === 'ac:task-list') out.push(...taskItems(c, indent + '  '));
    }
  }
  return out;
}

function table(el: El): string {
  const rows: string[][] = [];
  const walk = (n: HNode) => {
    if (!isEl(n)) return;
    if (n.tag === 'tr') rows.push(n.children.filter(c => isEl(c) && (c.tag === 'th' || c.tag === 'td')).map(c => flat(kids(c)).replace(/\|/g, '\\|')));
    else if (n.tag !== 'table' || n === el) n.children.forEach(walk);
  };
  walk(el);
  if (!rows.length) return '';
  const w = Math.max(...rows.map(r => r.length));
  const fmt = (r: string[]) => `| ${Array.from({ length: w }, (_, i) => r[i] ?? '').join(' | ')} |`;
  return [fmt(rows[0]), `|${' --- |'.repeat(w)}`, ...rows.slice(1).map(fmt)].join('\n');
}

const quote = (md: string) => md.split('\n').map(l => (l ? `> ${l}` : '>')).join('\n');

function macro(el: El): string {
  const name = el.attrs['ac:name'];
  const rich = find(el, 'ac:rich-text-body');
  if (name === 'code' || name === 'noformat') {
    const lang = name === 'code' ? param(el, 'language') ?? '' : '';
    const body = find(el, 'ac:plain-text-body');
    return '```' + lang + '\n' + (body ? rawText(body) : '').replace(/\n$/, '') + '\n```';
  }
  if (PANELS.has(name)) {
    const title = param(el, 'title');
    return quote([title ? `**${title}**` : '', rich ? blocks(rich.children) : ''].filter(Boolean).join('\n\n'));
  }
  if (['expand', 'excerpt', 'section', 'column', 'details', 'ui-expand', 'div'].includes(name)) {
    const title = param(el, 'title');
    return [title ? `**${title}**` : '', rich ? blocks(rich.children) : ''].filter(Boolean).join('\n\n');
  }
  if (SKIP_MACROS.has(name)) return '';
  if (name === 'status' || name === 'jira') return inline([el]);
  return `> (Confluence macro "${name}" is not read. Copy what it shows into the page as text or a table.)`;
}

/** Renders a list of block nodes as Markdown, blocks separated by blank lines. */
export function blocks(nodes: HNode[]): string {
  const parts: string[] = [];
  let run: HNode[] = [];
  const flush = () => { const t = cleanLine(inline(run)); if (t) parts.push(t); run = []; };
  for (const n of nodes) {
    if (!isBlock(n)) { run.push(n); continue; }
    flush();
    const el = n as El;
    switch (el.tag) {
      case 'h1': case 'h2': case 'h3': case 'h4': case 'h5': case 'h6':
        parts.push(`${'#'.repeat(Number(el.tag[1]))} ${cleanLine(inline(el.children)).replace(/\n/g, ' ')}`); break;
      case 'p': { const t = cleanLine(inline(el.children)); if (t) parts.push(t); break; }
      case 'ul': case 'ol': parts.push(listItems(el, '').join('\n')); break;
      case 'ac:task-list': parts.push(taskItems(el, '').join('\n')); break;
      case 'table': { const t = table(el); if (t) parts.push(t); break; }
      case 'pre': parts.push('```\n' + rawText(el).replace(/\n$/, '') + '\n```'); break;
      case 'blockquote': parts.push(quote(blocks(el.children))); break;
      case 'hr': parts.push('---'); break;
      case 'ac:structured-macro': { const t = macro(el); if (t) parts.push(t); break; }
      default: { const t = blocks(el.children); if (t.trim()) parts.push(t.replace(/\n$/, '')); }
    }
  }
  flush();
  return parts.filter(p => p.trim()).join('\n\n');
}

export function storageToMarkdown(xhtml: string): string {
  const md = blocks(parseStorage(xhtml ?? '')).replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '');
  return md ? md + '\n' : '';
}

/** True when a string looks like Confluence storage format or HTML rather than Markdown. */
export function looksLikeStorage(s: string) {
  return /^\s*<(p|h[1-6]|ul|ol|table|blockquote|pre|hr|div|ac:[\w-]+|section)[\s>/]/i.test(s);
}

// ---------- Markdown to storage ----------

/** Inline Markdown (code, bold, italic, links) to storage format. */
export function inlineToStorage(s: string): string {
  return s.split(/(`[^`\n]+`)/).map(part => {
    if (/^`[^`]+`$/.test(part)) return `<code>${esc(part.slice(1, -1))}</code>`;
    let t = esc(part);
    t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, txt: string, url: string) => `<a href="${url}">${txt}</a>`);
    t = t.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>').replace(/(^|[^\w*])__(?=\S)([\s\S]*?\S)__(?![\w])/g, '$1<strong>$2</strong>');
    t = t.replace(/(^|[^\w*])\*(?=\S)([^*]*?\S)\*(?![\w*])/g, '$1<em>$2</em>').replace(/(^|[^\w])_(?=\S)([^_]*?\S)_(?![\w])/g, '$1<em>$2</em>');
    return t;
  }).join('');
}

const cdata = (s: string) => `<![CDATA[${s.replace(/]]>/g, ']]]]><![CDATA[>')}]]>`;
const LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const ROW = /^\s*\|.*\|\s*$/;

interface Item { indent: number; ordered: boolean; task?: boolean; checked?: boolean; text: string; kids: Item[] }

function renderItems(items: Item[]): string {
  let out = '';
  for (let i = 0; i < items.length;) {
    const kind = (it: Item) => (it.task ? 'task' : it.ordered ? 'ol' : 'ul');
    const k = kind(items[i]); const group: Item[] = [];
    while (i < items.length && kind(items[i]) === k) group.push(items[i++]);
    if (k === 'task') {
      out += '<ac:task-list>' + group.map(it => `<ac:task><ac:task-status>${it.checked ? 'complete' : 'incomplete'}</ac:task-status><ac:task-body>${inlineToStorage(it.text)}${it.kids.length ? renderItems(it.kids) : ''}</ac:task-body></ac:task>`).join('') + '</ac:task-list>';
    } else {
      out += `<${k}>` + group.map(it => `<li>${inlineToStorage(it.text)}${it.kids.length ? renderItems(it.kids) : ''}</li>`).join('') + `</${k}>`;
    }
  }
  return out;
}

export function markdownToStorage(md: string): string {
  const lines = String(md ?? '').replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]; const t = l.trim();
    if (!t) continue;
    if (t.startsWith('```')) {
      const lang = t.slice(3).trim(); const code: string[] = []; i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) code.push(lines[i++]);
      out.push(`<ac:structured-macro ac:name="code">${lang ? `<ac:parameter ac:name="language">${esc(lang)}</ac:parameter>` : ''}<ac:plain-text-body>${cdata(code.join('\n'))}</ac:plain-text-body></ac:structured-macro>`);
      continue;
    }
    if (ROW.test(l)) {
      const rows: string[][] = [];
      while (i < lines.length && ROW.test(lines[i])) {
        const r = lines[i].trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
        if (!r.every(c => /^:?-{2,}:?$/.test(c))) rows.push(r);
        i++;
      }
      i--;
      const w = Math.max(...rows.map(r => r.length));
      const row = (r: string[], tag: string) => '<tr>' + Array.from({ length: w }, (_, k) => `<${tag}>${inlineToStorage(r[k] ?? '')}</${tag}>`).join('') + '</tr>';
      out.push(`<table><tbody>${rows.map((r, k) => row(r, k === 0 ? 'th' : 'td')).join('')}</tbody></table>`);
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) { out.push('<hr />'); continue; }
    let m;
    if ((m = t.match(/^(#{1,6})\s+(.*)$/))) { out.push(`<h${m[1].length}>${inlineToStorage(m[2].trim())}</h${m[1].length}>`); continue; }
    if (t.startsWith('>')) {
      const q: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) q.push(lines[i++].trim().replace(/^> ?/, ''));
      i--;
      out.push(`<blockquote>${markdownToStorage(q.join('\n'))}</blockquote>`);
      continue;
    }
    if (LIST.test(l)) {
      const flatItems: Item[] = [];
      while (i < lines.length) {
        const lm = lines[i].match(LIST);
        if (lm) {
          const task = lm[3].match(/^\[( |x|X)\]\s+(.*)$/);
          flatItems.push({ indent: lm[1].replace(/\t/g, '    ').length, ordered: /\d/.test(lm[2]), task: !!task && !/\d/.test(lm[2]), checked: task ? task[1].toLowerCase() === 'x' : false, text: task && !/\d/.test(lm[2]) ? task[2] : lm[3], kids: [] });
          i++; continue;
        }
        // A plain indented line continues the item above it.
        if (lines[i].trim() && /^\s+\S/.test(lines[i]) && flatItems.length && !ROW.test(lines[i])) { flatItems[flatItems.length - 1].text += ' ' + lines[i].trim(); i++; continue; }
        break;
      }
      i--;
      const roots: Item[] = []; const stack: Item[] = [];
      for (const it of flatItems) {
        while (stack.length && stack[stack.length - 1].indent >= it.indent) stack.pop();
        (stack.length ? stack[stack.length - 1].kids : roots).push(it);
        stack.push(it);
      }
      out.push(renderItems(roots));
      continue;
    }
    out.push(`<p>${inlineToStorage(t)}</p>`);
  }
  return out.join('');
}

/** Storage-format features this converter can't write back, found in a fragment. */
export function unreadable(nodes: HNode[]): string[] {
  const found = new Set<string>();
  const walk = (n: HNode) => {
    if (!isEl(n)) return;
    if (n.tag === 'ac:structured-macro') {
      const name = n.attrs['ac:name'];
      if (!['code', 'noformat'].includes(name) && !PANELS.has(name)) found.add(`macro "${name}"`);
      if (PANELS.has(name)) found.add(`${name} panel`);
    }
    if (['ac:image', 'img', 'ac:link', 'ac:layout', 'ac:emoticon', 'time', 'ac:adf-extension', 'ac:inline-comment-marker'].includes(n.tag)) found.add(n.tag.replace(/^ac:/, ''));
    if ((n.tag === 'td' || n.tag === 'th') && (n.attrs.colspan || n.attrs.rowspan)) found.add('merged table cells');
    n.children.forEach(walk);
  };
  nodes.forEach(walk);
  return [...found];
}
