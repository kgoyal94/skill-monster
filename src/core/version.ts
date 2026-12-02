import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (f: string) => { try { return JSON.parse(fs.readFileSync(path.resolve(here, f), 'utf8')); } catch { return undefined; } };

/** The package version, e.g. "0.1.0". */
export const VERSION: string = read('../../package.json')?.version ?? '0.0.0';

/** Version plus build stamp (commit and date, written by scripts/stamp.mjs at build), so two builds of one version can be told apart. */
export function versionLine() {
  const b = read('../build.json') as { commit?: string; built_at?: string } | undefined;
  return b ? `${VERSION} (build ${[b.commit, b.built_at?.slice(0, 16).replace('T', ' ')].filter(Boolean).join(', ')})` : VERSION;
}
