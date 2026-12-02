import fs from 'node:fs';
import path from 'node:path';
import type { Workspace } from './workspace.js';
import { readReleasedBundle, servedVersion } from './release.js';
import { trustFooterInstruction } from './skill.js';

/**
 * Exports a signed release in each vendor's shape, so no one hand-writes adapters.
 *  - agent-skill: SKILL.md folder (Agent Skills format: Claude, Claude Code and other skill-aware agents)
 *  - agents-md:   one AGENTS.md file for coding agents
 *  - instructions: plain text for custom GPTs, Gemini Gems and system prompts
 */
export function exportSkill(ws: Workspace, name: string, format: 'agent-skill' | 'agents-md' | 'instructions', out: string, model?: string) {
  const rec = servedVersion(ws, name, model);
  if (!rec) throw new Error(model ? `No release of ${name} passes its guard tests on ${model} yet.` : `${name} has no release yet. Run "skill-monster release ${name}".`);
  const { meta, text } = readReleasedBundle(ws, rec);
  const footer = trustFooterInstruction({ name, version: rec.version });
  fs.mkdirSync(out, { recursive: true });
  if (format === 'agent-skill') {
    const dir = path.join(out, name);
    fs.mkdirSync(dir, { recursive: true });
    const desc = meta.description.replace(/\n/g, ' ').slice(0, 1000);
    fs.writeFileSync(path.join(dir, 'SKILL.md'), `---\nname: ${name}\ndescription: ${JSON.stringify(desc)}\n---\n<!-- ${name} ${rec.version} · signed by ${rec.signed_by} · do not edit, changes go through Skill Monster -->\n\n${footer}\n\n${text}`);
    return dir;
  }
  const file = path.join(out, format === 'agents-md' ? 'AGENTS.md' : `${name}.instructions.txt`);
  fs.writeFileSync(file, `<!-- ${name} ${rec.version} · signed by ${rec.signed_by} -->\n\n${footer}\n\n${text}`);
  return file;
}
