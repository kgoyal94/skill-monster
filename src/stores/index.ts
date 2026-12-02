import fs from 'node:fs';
import path from 'node:path';
import type { SkillMeta, StoreConfig } from '../core/types.js';
import type { Workspace } from '../core/workspace.js';
import { NotionStore } from './notion.js';
import { AirtableStore } from './airtable.js';
import { ConfluenceStore } from './confluence.js';

/**
 * A knowledge store is where people read and edit the skill's content.
 * Skill Monster's own records (versions, corrections, tests, signatures) always
 * live as files in the workspace, whatever the store is.
 */
export interface KnowledgeStore {
  kind: string;
  /** Read every section's markdown, keyed by section id. */
  readSections(skill: SkillMeta): Promise<Record<string, string>>;
  /** Write a section (used by starters and approved fixes). */
  writeSection(skill: SkillMeta, id: string, markdown: string): Promise<void>;
  /** Replace oldText with newText inside a section, or append newText when oldText is empty. */
  applyChange(skill: SkillMeta, id: string, oldText: string, newText: string): Promise<void>;
  describe(): string;
}

export class FileStore implements KnowledgeStore {
  kind = 'git';
  constructor(private ws: Workspace, private base?: string) { if (base) this.kind = 'folder'; }
  private dir(skill: SkillMeta) {
    return this.base ? path.resolve(this.ws.root, this.base, skill.name) : path.join(this.ws.skillDir(skill.name), 'sections');
  }
  async readSections(skill: SkillMeta) {
    const out: Record<string, string> = {};
    for (const id of skill.sections) {
      const f = path.join(this.dir(skill), `${id}.md`);
      out[id] = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
    }
    return out;
  }
  async writeSection(skill: SkillMeta, id: string, md: string) {
    fs.mkdirSync(this.dir(skill), { recursive: true });
    fs.writeFileSync(path.join(this.dir(skill), `${id}.md`), md);
  }
  async applyChange(skill: SkillMeta, id: string, oldText: string, newText: string) {
    const cur = (await this.readSections(skill))[id] ?? '';
    await this.writeSection(skill, id, replaceOrAppend(cur, oldText, newText));
  }
  describe() { return this.base ? `folder ${this.base}` : 'Git repo (files in skills/<name>/sections)'; }
}

export function replaceOrAppend(cur: string, oldText: string, newText: string): string {
  if (oldText && cur.includes(oldText)) return cur.replace(oldText, () => newText);
  if (oldText) throw new Error(`Could not find the old rule text in the section. Nothing was changed.`);
  return cur.replace(/\s*$/, '') + `\n\n${newText}\n`;
}

export function openStore(ws: Workspace, cfg: StoreConfig = ws.config.store): KnowledgeStore {
  switch (cfg.type) {
    case 'git': return new FileStore(ws);
    case 'folder': return new FileStore(ws, cfg.path);
    case 'notion': return new NotionStore(ws, cfg);
    case 'airtable': return new AirtableStore(ws, cfg);
    case 'confluence': return new ConfluenceStore(ws, cfg);
    default: throw new Error(`Unknown store type: ${(cfg as any).type}`);
  }
}
