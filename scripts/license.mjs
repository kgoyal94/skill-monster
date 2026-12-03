#!/usr/bin/env node
// Issues Skill Monster licence keys. For the vendor only: not shipped in the npm package.
//
//   node scripts/license.mjs keygen
//       Creates the issuing key pair. The private key goes to ~/.config/skill-monster-issuer/
//       (never into this repo). Paste the printed public key into ISSUER_KEYS in src/core/license.ts.
//
//   node scripts/license.mjs issue --org "trinamiX GmbH" --edition pilot --users 50 --days 60 [--id LIC-2026-001]
//       Prints a key to send to the customer. Editions: pilot, team, enterprise.
//       Set SKILL_MONSTER_ISSUER_KEY to a PEM file path to use a key stored elsewhere.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

const home = path.join(os.homedir(), '.config', 'skill-monster-issuer');
const keyFile = process.env.SKILL_MONSTER_ISSUER_KEY ?? path.join(home, 'issuer.pem');
const [cmd, ...rest] = process.argv.slice(2);
const { values: o } = parseArgs({ args: rest, strict: true, options: {
  org: { type: 'string' }, edition: { type: 'string' }, users: { type: 'string' }, days: { type: 'string' },
  expires: { type: 'string' }, id: { type: 'string' }, force: { type: 'boolean' },
} });

// Same canonical form as src/core/sign.ts: keys sorted, no spaces.
const canonical = v => Array.isArray(v) ? `[${v.map(canonical).join(',')}]`
  : v && typeof v === 'object' ? `{${Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`
  : JSON.stringify(v);

if (cmd === 'keygen') {
  if (fs.existsSync(keyFile) && !o.force) { console.error(`${keyFile} already exists. Add --force to replace it (old keys stop being issuable).`); process.exit(1); }
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  fs.mkdirSync(path.dirname(keyFile), { recursive: true, mode: 0o700 });
  fs.writeFileSync(keyFile, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  console.log(`Private issuing key written to ${keyFile}. Back it up somewhere safe (a password manager). Never commit it.\n`);
  console.log('Public key, for ISSUER_KEYS in src/core/license.ts:\n');
  console.log(publicKey.export({ type: 'spki', format: 'pem' }).toString());
} else if (cmd === 'issue') {
  if (!o.org || !o.edition) { console.error('issue needs --org and --edition (pilot|team|enterprise)'); process.exit(1); }
  if (!['pilot', 'team', 'enterprise'].includes(o.edition)) { console.error('--edition must be pilot, team or enterprise'); process.exit(1); }
  const issued = new Date().toISOString().slice(0, 10);
  const days = Number(o.days ?? (o.edition === 'pilot' ? 60 : 365));
  const expires = o.expires ?? new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  const payload = { id: o.id ?? `LIC-${issued.replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex')}`, org: o.org, edition: o.edition, users: Number(o.users ?? 100), issued, expires };
  const body = Buffer.from(canonical(payload));
  const sig = crypto.sign(null, body, crypto.createPrivateKey(fs.readFileSync(keyFile)));
  console.error(`${payload.edition} licence ${payload.id} for ${payload.org}, ${payload.users} people, until ${payload.expires}:\n`);
  console.log(`SM1.${body.toString('base64url')}.${sig.toString('base64url')}`);
} else {
  console.error('node scripts/license.mjs keygen | issue --org "…" --edition pilot|team|enterprise [--users N] [--days N | --expires YYYY-MM-DD] [--id …]');
  process.exit(1);
}
