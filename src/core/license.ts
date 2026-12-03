import crypto from 'node:crypto';
import fs from 'node:fs';
import type { Workspace } from './workspace.js';
import { canonical } from './sign.js';

/**
 * Editions. Community is the Apache-2.0 core and never expires. A licence key unlocks the
 * paid edition (Team, Enterprise) or a time-boxed pilot. Keys are checked offline against
 * Skill Monster's public issuing key: nothing is sent anywhere to activate or check one.
 * When a key expires, the workspace falls back to Community. No skill, test, release or
 * correction is locked or deleted.
 */
export type Edition = 'community' | 'pilot' | 'team' | 'enterprise';

export interface LicensePayload {
  /** Licence id, e.g. "LIC-2026-001". */
  id: string;
  /** The customer, as on the order form. */
  org: string;
  edition: Exclude<Edition, 'community'>;
  /** People who may use the licensed skills. */
  users: number;
  /** YYYY-MM-DD */
  issued: string;
  /** YYYY-MM-DD, last day the licence is valid. */
  expires: string;
}

export interface LicenseStatus {
  edition: Edition;
  valid: boolean;
  /** Plain-language status for the CLI and the Desk. */
  reason: string;
  license?: LicensePayload;
  days_left?: number;
  source?: string;
}

/**
 * Public halves of Skill Monster's licence-issuing keys (Ed25519, SPKI PEM). The private
 * half never enters this repo. To add or rotate one, run scripts/license.mjs keygen and add its public key here.
 */
export const ISSUER_KEYS: string[] = [
  // Issuing key 1, created 2026-12-03.
  '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAU0UVgBCzEL/8iLZvlFyNDDkkwzndhvE1hKVEh131c4Y=\n-----END PUBLIC KEY-----\n',
];

export const LICENSE_FILE = 'skill-monster.license';
export const LICENSE_ENV = 'SKILL_MONSTER_LICENSE';
const PREFIX = 'SM1';

const b64u = (b: Buffer) => b.toString('base64url');

/** Builds a key. Used by the issuing script and by tests; customers never need it. */
export function issueLicense(p: LicensePayload, privateKeyPem: string): string {
  const body = Buffer.from(canonical(p));
  const sig = crypto.sign(null, body, crypto.createPrivateKey(privateKeyPem));
  return `${PREFIX}.${b64u(body)}.${b64u(sig)}`;
}

/** Reads and verifies a key. Throws with a plain reason when it is not a valid key. */
export function parseLicense(key: string, issuers: string[] = ISSUER_KEYS): LicensePayload {
  const parts = key.trim().split('.');
  if (parts.length !== 3 || parts[0] !== PREFIX) throw new Error('This is not a Skill Monster licence key. It should start with "SM1."');
  const body = Buffer.from(parts[1], 'base64url');
  const sig = Buffer.from(parts[2], 'base64url');
  let p: LicensePayload;
  try { p = JSON.parse(body.toString('utf8')); } catch { throw new Error('The licence key is damaged. Copy it again from the email or order form.'); }
  if (!issuers.length) throw new Error('This build has no issuing key yet, so it cannot check licence keys.');
  const ok = issuers.some(pem => { try { return crypto.verify(null, body, crypto.createPublicKey(pem), sig); } catch { return false; } });
  if (!ok) throw new Error('The licence key was not issued by Skill Monster, or it was changed after issue.');
  if (!['pilot', 'team', 'enterprise'].includes(p.edition)) throw new Error(`Unknown edition "${p.edition}" in the licence key.`);
  return p;
}

/** Where the workspace's key comes from: the environment, else skill-monster.license next to the settings. */
export function readLicenseKey(ws: Workspace): { key: string; source: string } | undefined {
  const env = process.env[LICENSE_ENV];
  if (env?.trim()) return { key: env.trim(), source: LICENSE_ENV };
  const f = ws.p(LICENSE_FILE);
  if (fs.existsSync(f)) {
    const key = fs.readFileSync(f, 'utf8').split('\n').map(l => l.trim()).find(l => l && !l.startsWith('#'));
    if (key) return { key, source: LICENSE_FILE };
  }
  return undefined;
}

const dayMs = 86_400_000;
const today = () => new Date().toISOString().slice(0, 10);

export function licenseStatus(ws: Workspace, opts: { issuers?: string[]; today?: string } = {}): LicenseStatus {
  const found = readLicenseKey(ws);
  if (!found) return { edition: 'community', valid: true, reason: 'Community edition (free, Apache-2.0). No licence key.' };
  let p: LicensePayload;
  try { p = parseLicense(found.key, opts.issuers); }
  catch (e) { return { edition: 'community', valid: false, reason: `${(e as Error).message} Running as Community.`, source: found.source }; }
  const now = opts.today ?? today();
  const days = Math.round((Date.parse(p.expires) - Date.parse(now)) / dayMs);
  const name = editionName(p.edition);
  if (days < 0) return { edition: 'community', valid: false, license: p, days_left: days, source: found.source, reason: `${name} licence for ${p.org} ended on ${p.expires}. Running as Community; nothing was locked or deleted.` };
  return { edition: p.edition, valid: true, license: p, days_left: days, source: found.source, reason: `${name} licence for ${p.org}, up to ${p.users} people, valid until ${p.expires} (${days} day${days === 1 ? '' : 's'} left).` };
}

export function editionName(e: Edition) {
  return { community: 'Community', pilot: 'Pilot', team: 'Team', enterprise: 'Enterprise' }[e];
}

/** Saves a checked key next to the settings. The key holds no secret, only the signed terms. */
export function activateLicense(ws: Workspace, key: string, issuers?: string[]): LicensePayload {
  const p = parseLicense(key, issuers);
  fs.writeFileSync(ws.p(LICENSE_FILE), `# Skill Monster licence: ${editionName(p.edition)} for ${p.org}, valid until ${p.expires}.\n# Signed terms only, no secret. Safe to commit to a private repo.\n${key.trim()}\n`);
  return p;
}
