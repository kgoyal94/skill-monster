import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ReleaseRecord } from './types.js';
import type { Workspace } from './workspace.js';

/**
 * Releases are signed with an Ed25519 key. The public key lives in the workspace
 * (.skill-monster/keys/<id>.pub) so anyone can verify. The private key never enters
 * the repo: it lives in ~/.config/skill-monster/keys or in SKILL_MONSTER_SIGNING_KEY (for CI).
 */
/**
 * Where the private key lives: SKILL_MONSTER_KEY_DIR, else keys_dir in skill-monster.yaml
 * (handy where environment variables don't persist, e.g. a sandboxed agent), else ~/.config.
 */
export function keyHome(ws?: Workspace) {
  if (process.env.SKILL_MONSTER_KEY_DIR) return process.env.SKILL_MONSTER_KEY_DIR;
  const dir = ws?.config.keys_dir;
  if (dir) return path.resolve(ws!.root, dir.replace(/^~(?=$|\/)/, os.homedir()));
  return path.join(os.homedir(), '.config', 'skill-monster', 'keys');
}

/** Warnings about where the private key ends up. Worded for the person; empty when it's fine. */
export function keyDirWarnings(ws: Workspace): string[] {
  const out: string[] = [];
  const raw = process.env.SKILL_MONSTER_KEY_DIR ? undefined : ws.config.keys_dir;
  if (raw && /^~(?=$|\/)/.test(raw)) out.push(`keys_dir starts with "~", which is ${os.homedir()} for this shell. In a sandboxed agent that home folder can be wiped after the session. A path relative to the workspace, such as ../.skill-monster-keys, resolves to the same folder everywhere.`);
  const rel = path.relative(ws.root, path.resolve(keyHome(ws)));
  if (!rel.startsWith('..') && !path.isAbsolute(rel)) out.push(`The private signing key is inside the workspace (${rel || '.'}), so it could be committed or mirrored. Move it outside, e.g. keys_dir: ../.skill-monster-keys.`);
  return out;
}

export function ensureKey(ws: Workspace): { keyId: string; created: boolean } {
  const pubDir = ws.records('keys');
  const existing = fs.existsSync(pubDir) ? fs.readdirSync(pubDir).filter(f => f.endsWith('.pub')) : [];
  for (const f of existing) {
    const id = f.replace(/\.pub$/, '');
    if (loadPrivate(id, ws)) return { keyId: id, created: false };
  }
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const pub = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const keyId = crypto.createHash('sha256').update(pub).digest('hex').slice(0, 16);
  fs.mkdirSync(pubDir, { recursive: true });
  fs.writeFileSync(path.join(pubDir, `${keyId}.pub`), pub);
  fs.mkdirSync(keyHome(ws), { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(keyHome(ws), `${keyId}.pem`), privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(), { mode: 0o600 });
  return { keyId, created: true };
}

function loadPrivate(keyId: string, ws?: Workspace): crypto.KeyObject | undefined {
  const env = process.env.SKILL_MONSTER_SIGNING_KEY;
  if (env) {
    const k = crypto.createPrivateKey(env.includes('BEGIN') ? env : Buffer.from(env, 'base64').toString());
    const pub = crypto.createPublicKey(k).export({ type: 'spki', format: 'pem' }).toString();
    if (crypto.createHash('sha256').update(pub).digest('hex').slice(0, 16) === keyId) return k;
  }
  const f = path.join(keyHome(ws), `${keyId}.pem`);
  return fs.existsSync(f) ? crypto.createPrivateKey(fs.readFileSync(f)) : undefined;
}

export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v as object).sort().filter(k => (v as any)[k] !== undefined).map(k => `${JSON.stringify(k)}:${canonical((v as any)[k])}`).join(',')}}`;
  }
  return JSON.stringify(v);
}

export const sha256 = (s: string | Buffer) => crypto.createHash('sha256').update(s).digest('hex');

export function signRecord(ws: Workspace, rec: Omit<ReleaseRecord, 'signature' | 'key_id'>): ReleaseRecord {
  const { keyId } = ensureKey(ws);
  const key = loadPrivate(keyId, ws)!;
  const body = { ...rec, key_id: keyId };
  const signature = crypto.sign(null, Buffer.from(canonical(body)), key).toString('base64');
  return { ...body, signature };
}

export function verifyRecord(ws: Workspace, rec: ReleaseRecord): { ok: boolean; reason: string } {
  const f = ws.records('keys', `${rec.key_id}.pub`);
  if (!fs.existsSync(f)) return { ok: false, reason: `Unknown signing key ${rec.key_id}` };
  const { signature, ...body } = rec;
  if (!signature) return { ok: false, reason: 'Not signed' };
  const ok = crypto.verify(null, Buffer.from(canonical(body)), crypto.createPublicKey(fs.readFileSync(f)), Buffer.from(signature, 'base64'));
  return { ok, reason: ok ? 'Signature valid' : 'Signature does not match: the record or its files were changed after signing' };
}
