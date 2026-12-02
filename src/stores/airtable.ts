import type { SkillMeta, StoreConfig } from '../core/types.js';
import type { Workspace } from '../core/workspace.js';
import { replaceOrAppend, type KnowledgeStore } from './index.js';

type AirtableCfg = Extract<StoreConfig, { type: 'airtable' }>;

/**
 * Airtable store. One table with the columns Skill, Section and Content (long text, markdown).
 * Uses the team's own personal access token.
 */
export class AirtableStore implements KnowledgeStore {
  kind = 'airtable';
  constructor(private ws: Workspace, private cfg: AirtableCfg) {}
  describe() { return `Airtable (base ${this.cfg.base}, table ${this.cfg.table})`; }
  private url(q = '') { return `https://api.airtable.com/v0/${this.cfg.base}/${encodeURIComponent(this.cfg.table)}${q}`; }
  private async call(method: string, q: string, body?: unknown): Promise<any> {
    const env = this.cfg.token_env ?? 'AIRTABLE_TOKEN';
    const t = process.env[env];
    if (!t) throw new Error(`Set ${env} to your company's Airtable token to read the knowledge store.`);
    const r = await fetch(this.url(q), { method, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) throw new Error(`Airtable ${method} failed: ${r.status} ${await r.text()}`);
    return r.json();
  }
  private async rows(skill: string) {
    const out: any[] = []; let offset: string | undefined;
    const f = encodeURIComponent(`{Skill}='${skill.replace(/'/g, "\\'")}'`);
    do {
      const res = await this.call('GET', `?filterByFormula=${f}${offset ? `&offset=${offset}` : ''}`);
      out.push(...res.records); offset = res.offset;
    } while (offset);
    return out as { id: string; fields: { Skill: string; Section: string; Content?: string } }[];
  }
  async readSections(skill: SkillMeta) {
    const rows = await this.rows(skill.name);
    return Object.fromEntries(skill.sections.map(id => [id, rows.find(r => r.fields.Section === id)?.fields.Content ?? '']));
  }
  async writeSection(skill: SkillMeta, id: string, md: string) {
    const row = (await this.rows(skill.name)).find(r => r.fields.Section === id);
    if (row) await this.call('PATCH', '', { records: [{ id: row.id, fields: { Content: md } }] });
    else await this.call('POST', '', { records: [{ fields: { Skill: skill.name, Section: id, Content: md } }] });
  }
  async applyChange(skill: SkillMeta, id: string, oldText: string, newText: string) {
    const cur = (await this.readSections(skill))[id] ?? '';
    await this.writeSection(skill, id, replaceOrAppend(cur, oldText, newText));
  }
}
