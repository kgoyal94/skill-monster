import type { SkillMeta, StoreConfig } from '../core/types.js';
import type { Workspace } from '../core/workspace.js';
import type { KnowledgeStore } from './index.js';
import { blocks, esc, inlineToStorage, markdownToStorage, parseStorage, storageToMarkdown, unreadable, type HNode } from './confluence-format.js';

type ConfluenceCfg = Extract<StoreConfig, { type: 'confluence' }>;

/**
 * Reads a Confluence Cloud site, and optionally a space and parent page, from what people paste:
 * "acme.atlassian.net", "https://acme.atlassian.net/wiki", or a page or space link such as
 * https://acme.atlassian.net/wiki/spaces/KB/pages/123456/Analytics+KB.
 */
export function parseConfluenceLink(input: string): { site: string; space?: string; page?: string } {
  let s = String(input ?? '').trim();
  if (!s) throw new Error('Give the Confluence site, e.g. acme.atlassian.net, or a link to the parent page.');
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  let u: URL;
  try { u = new URL(s); } catch { throw new Error(`"${input}" is not a Confluence site or page link.`); }
  const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  if (u.protocol !== 'https:' && !local) throw new Error('Confluence must be reached over https, so the token is never sent in the clear.');
  const space = u.pathname.match(/\/spaces\/([^/]+)/)?.[1];
  const page = u.pathname.match(/\/pages\/(\d+)/)?.[1] ?? u.searchParams.get('pageId') ?? undefined;
  return { site: u.origin, space: space ? decodeURIComponent(space) : undefined, page };
}

const sleep = (ms: number) => new Promise(res => setTimeout(res, ms));

interface Page { id: string; title: string; parentId?: string; version: { number: number }; body?: { storage?: { value: string } } }

/**
 * Confluence Cloud store (REST API v2). Layout: a parent page (the one you name, or the space's
 * home page) → one page per skill, titled with the skill name → one page per section, titled
 * "<skill>: <section>", because Confluence page titles must be unique in a space.
 * Content is kept in Confluence's storage format and converted to and from Markdown.
 * Uses an Atlassian account's own API token; Skill Monster has no Atlassian app of its own.
 */
export class ConfluenceStore implements KnowledgeStore {
  kind = 'confluence';
  private site: string;
  private spaceKey: string;
  private parent?: string;
  private space?: { id: string; homepageId?: string };
  constructor(private ws: Workspace, private cfg: ConfluenceCfg) {
    const p = parseConfluenceLink(cfg.site);
    this.site = p.site;
    const key = cfg.space || p.space;
    if (!key) throw new Error('Set store.space to the Confluence space key (the KB part of /wiki/spaces/KB/…).');
    this.spaceKey = key;
    this.parent = cfg.parent_page ? (cfg.parent_page.match(/(\d{3,})/)?.[1] ?? cfg.parent_page) : p.page;
  }
  describe() { return `Confluence (${new URL(this.site).host}, space ${this.spaceKey}${this.parent ? `, under page ${this.parent}` : ''})`; }

  static sectionTitle(skill: string, id: string) { return `${skill}: ${id}`; }

  private auth() {
    const tEnv = this.cfg.token_env ?? 'CONFLUENCE_TOKEN', eEnv = this.cfg.email_env ?? 'CONFLUENCE_EMAIL';
    const t = process.env[tEnv];
    if (!t) throw new Error(`Set ${tEnv} to an Atlassian API token (id.atlassian.com → Security → API tokens) and ${eEnv} to that account's email. No token where Skill Monster runs? Use a folder store and mirror it with your Confluence connector: skill-monster read <skill> --dir <folder> --wiki confluence.`);
    const e = process.env[eEnv];
    return e ? `Basic ${Buffer.from(`${e}:${t}`).toString('base64')}` : `Bearer ${t}`;
  }

  private async call(method: string, url: string, body?: unknown): Promise<any> {
    for (let attempt = 0; ; attempt++) {
      const r = await fetch(`${this.site}/wiki/api/v2${url}`, {
        method,
        headers: { Authorization: this.auth(), Accept: 'application/json', 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (r.ok) return r.status === 204 ? {} : r.json();
      if ((r.status === 429 || r.status >= 500) && attempt < 5) {
        const after = Number(r.headers.get('retry-after'));
        await sleep(after >= 0 && r.headers.get('retry-after') ? after * 1000 : 500 * 2 ** attempt);
        continue;
      }
      const text = await r.text();
      const err: any = new Error(this.explain(r.status, method, url, text));
      err.status = r.status;
      throw err;
    }
  }

  private explain(status: number, method: string, url: string, text: string) {
    const eEnv = this.cfg.email_env ?? 'CONFLUENCE_EMAIL';
    if (status === 401) return `Confluence rejected the sign-in (401). Check the API token, and set ${eEnv} to the email of the Atlassian account that made it.`;
    if (status === 403) return `That Atlassian account can't ${method === 'GET' ? 'see' : 'edit'} this in space ${this.spaceKey} (403). Ask a space admin for view and add-page permission.`;
    if (status === 404) return `Confluence can't find that (404) in space ${this.spaceKey}. Check the space key and parent page, and that the account can see them.`;
    return `Confluence ${method} ${url.split('?')[0]} failed: ${status} ${text.slice(0, 300)}`;
  }

  private async getSpace() {
    if (this.space) return this.space;
    const res = await this.call('GET', `/spaces?keys=${encodeURIComponent(this.spaceKey)}&limit=1`);
    const s = res.results?.[0];
    if (!s) throw new Error(`Confluence has no space "${this.spaceKey}" that this account can see. Use the space key from the link (/wiki/spaces/<KEY>/…).`);
    this.space = { id: String(s.id), homepageId: s.homepageId ? String(s.homepageId) : undefined };
    if (this.parent) await this.call('GET', `/pages/${this.parent}`);
    return this.space;
  }

  private async byTitle(title: string): Promise<Page | undefined> {
    const sp = await this.getSpace();
    const res = await this.call('GET', `/pages?space-id=${sp.id}&title=${encodeURIComponent(title)}&status=current&body-format=storage&limit=5`);
    return (res.results ?? []).find((p: Page) => p.title === title);
  }

  private async create(title: string, parentId: string | undefined, storage: string): Promise<Page> {
    const sp = await this.getSpace();
    return this.call('POST', '/pages', { spaceId: sp.id, status: 'current', title, ...(parentId ? { parentId } : {}), body: { representation: 'storage', value: storage } });
  }

  private async skillPage(skill: SkillMeta, create: boolean) {
    const found = await this.byTitle(skill.name);
    if (found || !create) return found;
    const sp = await this.getSpace();
    return this.create(skill.name, this.parent ?? sp.homepageId, `<p>${esc(skill.title ?? skill.name)}. Kept by Skill Monster: one child page per section.</p>`);
  }

  private async sectionPage(skill: SkillMeta, id: string, create: boolean): Promise<Page | undefined> {
    const title = ConfluenceStore.sectionTitle(skill.name, id);
    const found = await this.byTitle(title);
    if (found || !create) return found;
    const parent = await this.skillPage(skill, true);
    return this.create(title, parent!.id, '');
  }

  /** Replaces a page's body, bumping its version. If someone saved in between, re-reads once and retries. */
  private async update(page: Page, change: (storage: string) => string, message: string) {
    for (let attempt = 0; ; attempt++) {
      const cur: Page = attempt === 0 && page.body?.storage ? page : await this.call('GET', `/pages/${page.id}?body-format=storage`);
      const value = change(cur.body?.storage?.value ?? '');
      try {
        await this.call('PUT', `/pages/${page.id}`, { id: page.id, status: 'current', title: cur.title, body: { representation: 'storage', value }, version: { number: cur.version.number + 1, message } });
        return;
      } catch (e: any) {
        if (e.status === 409 && attempt < 2) continue;
        throw e;
      }
    }
  }

  async readSections(skill: SkillMeta) {
    const out: Record<string, string> = {};
    for (const id of skill.sections) {
      const pg = await this.byTitle(ConfluenceStore.sectionTitle(skill.name, id));
      out[id] = pg ? storageToMarkdown(pg.body?.storage?.value ?? '') : '';
    }
    return out;
  }

  async writeSection(skill: SkillMeta, id: string, md: string) {
    const pg = await this.sectionPage(skill, id, true);
    await this.update(pg!, () => markdownToStorage(md), 'Skill Monster: section replaced');
  }

  async applyChange(skill: SkillMeta, id: string, oldText: string, newText: string) {
    const pg = await this.sectionPage(skill, id, true);
    await this.update(pg!, storage => replaceInStorage(storage, oldText, newText), oldText ? 'Skill Monster: approved fix' : 'Skill Monster: rule added');
  }
}

/**
 * Applies one approved fix to a page's storage format, touching as little as it can: the text
 * itself when it sits inside one run of text, otherwise only the one block (paragraph, list,
 * table) that holds it. Panels, macros and layouts around it are kept. Appends when oldText is empty.
 */
export function replaceInStorage(storage: string, oldText: string, newText: string): string {
  if (!oldText) return storage + markdownToStorage(newText);
  if (!newText.includes('\n')) {
    for (const enc of [esc(oldText), esc(oldText).replace(/&quot;/g, '"')]) {
      const at = storage.indexOf(enc);
      const inTag = /<[^>]*$/.test(storage.slice(0, at)), inCdata = storage.lastIndexOf('<![CDATA[', at) > storage.lastIndexOf(']]>', at);
      if (at >= 0 && !inTag && !inCdata && !/[`*_[\]]/.test(oldText)) return storage.slice(0, at) + inlineToStorage(newText) + storage.slice(at + enc.length);
    }
  }
  const CONTAINERS = new Set(['div', 'section', 'ac:layout', 'ac:layout-section', 'ac:layout-cell', 'ac:rich-text-body', 'blockquote']);
  const pick = (nodes: HNode[]): HNode | undefined => {
    for (const n of nodes) {
      if (n.tag === '#text') continue;
      if (!blocks([n]).includes(oldText)) continue;
      const el = n as Extract<HNode, { attrs: any }>;
      const isContainer = CONTAINERS.has(el.tag) || (el.tag === 'ac:structured-macro' && el.children.some(c => c.tag === 'ac:rich-text-body'));
      if (isContainer) {
        const inner = el.tag === 'ac:structured-macro' ? el.children.filter(c => c.tag === 'ac:rich-text-body') : el.children;
        return pick(inner.flatMap(c => (c.tag === 'ac:rich-text-body' ? (c as any).children : [c]))) ?? el;
      }
      return el;
    }
    return undefined;
  };
  const target = pick(parseStorage(storage));
  if (!target) throw new Error('Could not find the old rule text in the Confluence section. Nothing was changed.');
  const blockers = unreadable([target]);
  if (blockers.length) throw new Error(`The old rule text sits in a part of the Confluence page Skill Monster can't rewrite safely (${blockers.join(', ')}). Make this fix in Confluence by hand. Nothing was changed.`);
  const md = blocks([target]);
  return storage.slice(0, target.start) + markdownToStorage(md.replace(oldText, () => newText)) + storage.slice(target.end);
}
