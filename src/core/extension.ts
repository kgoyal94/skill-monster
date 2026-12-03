import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import type { Workspace } from './workspace.js';

/**
 * The seam between the free core and the paid edition. The paid edition is a separate,
 * privately licensed package (@reborn-industries/skill-monster-enterprise). When it is installed next to a
 * workspace, the CLI picks up its commands. Without it the core runs exactly as before.
 * The package decides for itself which commands need a licence key.
 */
export interface ExtensionContext {
  /** The workspace in the current folder (or a parent). Throws if there is none. */
  workspace(): Workspace;
  /** Arguments after the command name. */
  args: string[];
  /** The core's version, e.g. "0.2.0". */
  coreVersion: string;
}

export interface ExtensionCommand {
  /** One line for help, e.g. "triage [--json]   Sort incoming corrections by what to fix first". */
  help: string;
  run(ctx: ExtensionContext): Promise<void>;
}

export interface Extension {
  name: string;
  version: string;
  commands: Record<string, ExtensionCommand>;
}

export const EXTENSION_PACKAGE = '@reborn-industries/skill-monster-enterprise';
/** Path to an extension module, for development and tests. Overrides the package lookup. */
export const EXTENSION_ENV = 'SKILL_MONSTER_EXTENSION';

/** Finds the paid-edition package from the given folders (workspace first), else undefined. */
export function resolveExtension(from: string[] = [process.cwd()]): string | undefined {
  const env = process.env[EXTENSION_ENV];
  if (env?.trim()) return path.resolve(env.trim());
  for (const dir of from) {
    try { return createRequire(path.join(path.resolve(dir), 'noop.js')).resolve(EXTENSION_PACKAGE); } catch { /* not here */ }
  }
  try { return createRequire(import.meta.url).resolve(EXTENSION_PACKAGE); } catch { return undefined; }
}

export async function loadExtension(from?: string[]): Promise<Extension | undefined> {
  const file = resolveExtension(from);
  if (!file || !fs.existsSync(file)) return undefined;
  const mod = await import(pathToFileURL(file).href);
  const ext: Extension | undefined = mod.extension ?? mod.default;
  if (!ext || typeof ext.commands !== 'object') throw new Error(`${file} is not a Skill Monster extension (it exports no "extension").`);
  return ext;
}
