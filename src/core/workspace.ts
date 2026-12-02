import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import type { WorkspaceConfig } from './types.js';

export const CONFIG_FILE = 'skill-monster.yaml';
export const RECORDS_DIR = '.skill-monster';

export class Workspace {
  constructor(public root: string, public config: WorkspaceConfig) {}

  static find(start = process.cwd()): Workspace {
    let dir = path.resolve(start);
    for (;;) {
      const f = path.join(dir, CONFIG_FILE);
      if (fs.existsSync(f)) return new Workspace(dir, normalizeConfig(YAML.parse(fs.readFileSync(f, 'utf8'))));
      const up = path.dirname(dir);
      if (up === dir) throw new Error(`No ${CONFIG_FILE} found. Run "skill-monster init" in your folder first.`);
      dir = up;
    }
  }

  static exists(dir: string) { return fs.existsSync(path.join(dir, CONFIG_FILE)); }

  p(...parts: string[]) { return path.join(this.root, ...parts); }
  records(...parts: string[]) { return path.join(this.root, RECORDS_DIR, ...parts); }
  skillDir(name: string) { return this.p('skills', name); }

  saveConfig() {
    fs.writeFileSync(this.p(CONFIG_FILE), configHeader + YAML.stringify(this.config));
  }

  listSkills(): string[] {
    const d = this.p('skills');
    if (!fs.existsSync(d)) return [];
    return fs.readdirSync(d).filter(n => fs.existsSync(path.join(d, n, 'skill.yaml'))).sort();
  }
}

export const configHeader = `# Skill Monster settings. Lives in your repo or folder. Nothing here is sent anywhere.
# Model keys are read from environment variables at run time and never written to disk.
`;

export function defaultConfig(org = 'My company', curator = 'Curator'): WorkspaceConfig {
  return {
    org,
    rung: 0,
    curator,
    store: { type: 'git' },
    models: [
      { name: 'Claude', provider: 'anthropic', model: 'claude-sonnet-5-5', key_env: 'ANTHROPIC_API_KEY' },
      { name: 'GPT', provider: 'openai', model: 'gpt-5-mini', key_env: 'OPENAI_API_KEY' },
      { name: 'Gemini', provider: 'gemini', model: 'gemini-2.5-flash', key_env: 'GEMINI_API_KEY' },
    ],
    sharing: { monthly_count: false, share_invitations: true },
    scrub: { names: [] },
    allow_untested: false,
  };
}

export function normalizeConfig(raw: any): WorkspaceConfig {
  const d = defaultConfig();
  return {
    ...d,
    ...raw,
    store: raw?.store ?? d.store,
    models: Array.isArray(raw?.models) ? raw.models : d.models,
    sharing: { ...d.sharing, ...(raw?.sharing ?? {}) },
    scrub: { ...d.scrub, ...(raw?.scrub ?? {}) },
  };
}

export function readYaml<T>(file: string): T { return YAML.parse(fs.readFileSync(file, 'utf8')) as T; }
export function writeYaml(file: string, data: unknown) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, YAML.stringify(data, { lineWidth: 0 }));
}
export function writeJson(file: string, data: unknown) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
}
export function readJson<T>(file: string): T { return JSON.parse(fs.readFileSync(file, 'utf8')) as T; }
export const nowIso = () => new Date().toISOString();
