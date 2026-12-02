import type { SkillMeta, StoreConfig } from '../core/types.js';
import type { Workspace } from '../core/workspace.js';
import type { KnowledgeStore } from './index.js';

type NotionCfg = Extract<StoreConfig, { type: 'notion' }>;
const apiBase = () => (process.env.SKILL_MONSTER_NOTION_API ?? 'https://api.notion.com/v1').replace(/\/$/, '');
/** Notion caps one rich text item at 2,000 characters and one block at 100 items. */
const TEXT_CHUNK = 1900;
const MAX_ITEMS = 100;

/**
 * Accepts a page id with or without dashes, or a full Notion page link
 * (https://www.notion.so/Team/Metrics-KB-1a2b3c…?pvs=4), and returns the page id.
 */
export function parseNotionPageId(input: string): string {
  const s = String(input ?? '').trim();
  const clean = s.split(/[?#]/)[0];
  const m = clean.replace(/-/g, '').match(/([0-9a-f]{32})$/i) ?? s.replace(/-/g, '').match(/([0-9a-f]{32})/i);
  if (!m) throw new Error(`"${s}" is not a Notion page id or page link. Copy the link of the root page from Notion (Share → Copy link).`);
  const h = m[1].toLowerCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * Notion store. Layout: root page → one child page per skill (titled with the skill name)
 * → one child page per section (titled with the section id). Uses the team's own
 * Notion integration token; Skill Monster has no Notion app of its own.
 */
export class NotionStore implements KnowledgeStore {
  kind = 'notion';
  private root: string;
  private rootChecked = false;
  constructor(private ws: Workspace, private cfg: NotionCfg) { this.root = parseNotionPageId(cfg.root_page); }
  describe() { return `Notion (root page ${this.root})`; }

  private token() {
    const env = this.cfg.token_env ?? 'NOTION_TOKEN';
    const t = process.env[env];
    if (!t) throw new Error(`Set ${env} to your company's Notion integration token to read the knowledge store.`);
    return t;
  }

  private async call(method: string, url: string, body?: unknown): Promise<any> {
    for (let attempt = 0; ; attempt++) {
      const r = await fetch(apiBase() + url, {
        method,
        headers: { Authorization: `Bearer ${this.token()}`, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (r.ok) return r.json();
      if ((r.status === 429 || r.status >= 500) && attempt < 5) {
        const after = Number(r.headers.get('retry-after'));
        await sleep(after > 0 ? after * 1000 : 500 * 2 ** attempt);
        continue;
      }
      const text = await r.text();
      if (r.status === 401) throw new Error('Notion rejected the token (401). Check NOTION_TOKEN is the internal integration secret.');
      if (r.status === 404 || (r.status === 400 && /object_not_found|Could not find/.test(text))) {
        throw new Error(`Notion can't see that page (${r.status}). Share the root page with your integration: open it in Notion, ••• → Connections → add the integration. Root page: ${this.root}`);
      }
      throw new Error(`Notion ${method} ${url} failed: ${r.status} ${text.slice(0, 300)}`);
    }
  }

  private async checkRoot() {
    if (this.rootChecked) return;
    await this.call('GET', `/pages/${this.root}`);
    this.rootChecked = true;
  }

  private async children(blockId: string): Promise<any[]> {
    const out: any[] = []; let cursor: string | undefined;
    do {
      const q = cursor ? `?start_cursor=${encodeURIComponent(cursor)}&page_size=100` : '?page_size=100';
      const res = await this.call('GET', `/blocks/${blockId}/children${q}`);
      out.push(...res.results); cursor = res.has_more ? res.next_cursor : undefined;
    } while (cursor);
    return out;
  }

  /** Children with their own nested children loaded (toggles, nested lists, tables, columns). */
  private async tree(blockId: string, depth = 0): Promise<any[]> {
    const blocks = await this.children(blockId);
    for (const b of blocks) {
      if (b.has_children && b.type !== 'child_page' && b.type !== 'child_database' && depth < 6) b._children = await this.tree(b.id, depth + 1);
    }
    return blocks;
  }

  private async childPages(id: string) {
    return (await this.children(id)).filter(b => b.type === 'child_page').map(b => ({ id: b.id as string, title: b.child_page.title as string }));
  }
  private async skillPage(skill: SkillMeta, create = false) {
    await this.checkRoot();
    const found = (await this.childPages(this.root)).find(p => p.title === skill.name);
    if (found || !create) return found;
    const res = await this.call('POST', '/pages', { parent: { page_id: this.root }, properties: { title: { title: [{ text: { content: skill.name } }] } } });
    return { id: res.id, title: skill.name };
  }
  private async sectionPage(skill: SkillMeta, id: string, create = false) {
    const sp = await this.skillPage(skill, create);
    if (!sp) return undefined;
    const found = (await this.childPages(sp.id)).find(p => p.title === id);
    if (found || !create) return found;
    const res = await this.call('POST', '/pages', { parent: { page_id: sp.id }, properties: { title: { title: [{ text: { content: id } }] } } });
    return { id: res.id, title: id };
  }

  async readSections(skill: SkillMeta) {
    const out: Record<string, string> = {};
    const sp = await this.skillPage(skill);
    const pages = sp ? await this.childPages(sp.id) : [];
    for (const id of skill.sections) {
      const pg = pages.find(p => p.title === id);
      out[id] = pg ? blocksToMarkdown(await this.tree(pg.id)) : '';
    }
    return out;
  }

  private async append(pageId: string, blocks: any[]) {
    for (let i = 0; i < blocks.length; i += 90) await this.call('PATCH', `/blocks/${pageId}/children`, { children: blocks.slice(i, i + 90) });
  }

  async writeSection(skill: SkillMeta, id: string, md: string) {
    const pg = await this.sectionPage(skill, id, true);
    for (const b of await this.children(pg!.id)) await this.call('DELETE', `/blocks/${b.id}`);
    await this.append(pg!.id, markdownToBlocks(md));
  }

  async applyChange(skill: SkillMeta, id: string, oldText: string, newText: string) {
    const pg = await this.sectionPage(skill, id, true);
    if (oldText) {
      const walk = async (blocks: any[]): Promise<boolean> => {
        for (const b of blocks) {
          const rt = b[b.type]?.rich_text;
          if (Array.isArray(rt)) {
            const plain = rt.map((t: any) => t.plain_text).join('');
            if (plain.includes(oldText)) {
              await this.call('PATCH', `/blocks/${b.id}`, { [b.type]: { rich_text: richText(plain.replace(oldText, newText)) } });
              return true;
            }
          }
          if (b._children && (await walk(b._children))) return true;
        }
        return false;
      };
      if (await walk(await this.tree(pg!.id))) return;
      throw new Error('Could not find the old rule text in the Notion section (it must sit inside one block). Nothing was changed.');
    }
    await this.append(pg!.id, markdownToBlocks(newText));
  }
}

const sleep = (ms: number) => new Promise(res => setTimeout(res, ms));

/** Splits text into Notion rich text items of at most 1,900 characters each. */
export function richText(s: string) {
  const out: any[] = [];
  for (let i = 0; i < s.length && out.length < MAX_ITEMS; i += TEXT_CHUNK) out.push({ type: 'text', text: { content: s.slice(i, i + TEXT_CHUNK) } });
  return out.length ? out : [{ type: 'text', text: { content: '' } }];
}

const txt = (rt: any[] = []) => rt.map(t => {
  let s = (t.plain_text ?? t.text?.content ?? '') as string;
  if (!s.trim()) return s;
  if (t.annotations?.code) s = '`' + s + '`';
  if (t.annotations?.bold) s = `**${s}**`;
  if (t.annotations?.italic) s = `_${s}_`;
  const href = t.href ?? t.text?.link?.url;
  if (href) s = `[${s}](${href})`;
  return s;
}).join('');

const cell = (rt: any[]) => txt(rt).replace(/\|/g, '\\|').replace(/\n/g, ' ');

export function blocksToMarkdown(blocks: any[], indent = ''): string {
  const lines: string[] = [];
  const kids = (b: any, extra = '  ') => { if (b._children?.length) lines.push(blocksToMarkdown(b._children, indent + extra).replace(/\n$/, '')); };
  for (const b of blocks) {
    const v = b[b.type] ?? {};
    switch (b.type) {
      case 'heading_1': case 'heading_2': case 'heading_3': {
        const n = Number(b.type.slice(-1));
        lines.push(`${indent}${'#'.repeat(n)} ${txt(v.rich_text)}`); kids(b, ''); break;
      }
      case 'bulleted_list_item': lines.push(`${indent}- ${txt(v.rich_text)}`); kids(b); break;
      case 'numbered_list_item': lines.push(`${indent}1. ${txt(v.rich_text)}`); kids(b, '   '); break;
      case 'to_do': lines.push(`${indent}- [${v.checked ? 'x' : ' '}] ${txt(v.rich_text)}`); kids(b); break;
      case 'toggle': lines.push(`${indent}- ${txt(v.rich_text)}`); kids(b); break;
      case 'quote': case 'callout': lines.push(`${indent}> ${txt(v.rich_text)}`); kids(b, ''); break;
      case 'code': lines.push(`${indent}\`\`\`${v.language && v.language !== 'plain text' ? v.language : ''}`, ...(v.rich_text ?? []).map((t: any) => t.plain_text ?? t.text?.content ?? '').join('').split('\n').map((l: string) => indent + l), `${indent}\`\`\``); break;
      case 'divider': lines.push(`${indent}---`); break;
      case 'paragraph': lines.push(`${indent}${txt(v.rich_text)}`); kids(b); break;
      case 'table': {
        const rows = (b._children ?? []).filter((r: any) => r.type === 'table_row').map((r: any) => (r.table_row.cells ?? []).map(cell));
        if (!rows.length) break;
        const w = Math.max(...rows.map((r: string[]) => r.length));
        const fmt = (r: string[]) => `${indent}| ${Array.from({ length: w }, (_, i) => r[i] ?? '').join(' | ')} |`;
        lines.push('', fmt(rows[0]), `${indent}|${' --- |'.repeat(w)}`, ...rows.slice(1).map(fmt), '');
        break;
      }
      case 'column_list': case 'column': case 'synced_block': kids(b, ''); break;
      case 'child_database': lines.push(`${indent}> (Notion database "${v.title ?? ''}" is not read. Paste its rows as a table instead.)`); break;
      case 'bookmark': case 'embed': case 'link_preview': if (v.url) lines.push(`${indent}${v.url}`); break;
      default: kids(b, ''); break;
    }
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+/, '').replace(/\s+$/, '') + '\n';
}

export function markdownToBlocks(md: string): any[] {
  const out: any[] = [];
  const lines = md.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l.trim()) continue;
    if (l.trim().startsWith('```')) {
      const lang = l.trim().slice(3).trim();
      const code: string[] = []; i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) code.push(lines[i++]);
      out.push({ type: 'code', code: { rich_text: richText(code.join('\n')), language: NOTION_LANGS.has(lang.toLowerCase()) ? lang.toLowerCase() : 'plain text' } });
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(l)) {
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        const r = lines[i].trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
        if (!r.every(c => /^:?-{2,}:?$/.test(c))) rows.push(r);
        i++;
      }
      i--;
      const w = Math.max(...rows.map(r => r.length));
      out.push({
        type: 'table',
        table: {
          table_width: w, has_column_header: true, has_row_header: false,
          children: rows.slice(0, 100).map(r => ({ type: 'table_row', table_row: { cells: Array.from({ length: w }, (_, k) => richText(r[k] ?? '')) } })),
        },
      });
      continue;
    }
    let m;
    const t = l.replace(/^\s+/, '');
    if ((m = t.match(/^(#{1,3}) (.*)/))) { const h = `heading_${m[1].length}`; out.push({ type: h, [h]: { rich_text: richText(m[2]) } }); }
    else if ((m = t.match(/^[-*] \[( |x)\] (.*)/i))) out.push({ type: 'to_do', to_do: { rich_text: richText(m[2]), checked: m[1].toLowerCase() === 'x' } });
    else if ((m = t.match(/^[-*] (.*)/))) out.push({ type: 'bulleted_list_item', bulleted_list_item: { rich_text: richText(m[1]) } });
    else if ((m = t.match(/^\d+\. (.*)/))) out.push({ type: 'numbered_list_item', numbered_list_item: { rich_text: richText(m[1]) } });
    else if ((m = t.match(/^> ?(.*)/))) out.push({ type: 'quote', quote: { rich_text: richText(m[1]) } });
    else if (t.trim() === '---') out.push({ type: 'divider', divider: {} });
    else out.push({ type: 'paragraph', paragraph: { rich_text: richText(l.trim()) } });
  }
  return out;
}

const NOTION_LANGS = new Set(['sql', 'python', 'javascript', 'typescript', 'json', 'yaml', 'bash', 'shell', 'markdown', 'r', 'scala', 'java', 'go', 'ruby', 'html', 'css']);
