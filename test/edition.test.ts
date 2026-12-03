import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Workspace, defaultConfig } from '../src/core/workspace.js';
import { ISSUER_KEYS, issueLicense, parseLicense, licenseStatus, activateLicense, LICENSE_FILE } from '../src/core/license.js';
import { strictPrivacy, privacyWarning } from '../src/core/privacy.js';
import { previewCorrection, fileCorrection, saveCorrection } from '../src/core/corrections.js';
import { buildPilotReport, pilotMarkdown, workingDays, DEFAULT_CRITERIA } from '../src/core/pilot.js';
import { hatch } from '../src/core/starters.js';
import { ensureKey } from '../src/core/sign.js';

process.env.SKILL_MONSTER_KEY_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-keys-'));
delete process.env.SKILL_MONSTER_LICENSE;

const issuer = crypto.generateKeyPairSync('ed25519');
const pub = issuer.publicKey.export({ type: 'spki', format: 'pem' }).toString();
const priv = issuer.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
ISSUER_KEYS.push(pub);

const terms = (over: Partial<Parameters<typeof issueLicense>[0]> = {}) =>
  issueLicense({ id: 'LIC-TEST-1', org: 'Acme GmbH', edition: 'team', users: 100, issued: '2026-12-01', expires: '2099-12-31', ...over }, priv);

function tempWorkspace() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-ed-'));
  const cfg = defaultConfig('Acme', 'priya');
  cfg.models = [{ name: 'Claude', provider: 'offline', model: 'a' }];
  const ws = new Workspace(dir, cfg);
  ws.saveConfig();
  ensureKey(ws);
  return ws;
}

test('a key issued by Skill Monster parses; a changed or foreign key does not', () => {
  const key = terms();
  assert.equal(parseLicense(key).org, 'Acme GmbH');
  const [p, body, sig] = key.split('.');
  const forged = Buffer.from(Buffer.from(body, 'base64url').toString().replace('100', '9999')).toString('base64url');
  assert.throws(() => parseLicense(`${p}.${forged}.${sig}`), /not issued by Skill Monster|changed/);
  const other = crypto.generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  assert.throws(() => parseLicense(issueLicense({ id: 'X', org: 'Me', edition: 'enterprise', users: 1, issued: '2026-01-01', expires: '2099-01-01' }, other)), /not issued/);
  assert.throws(() => parseLicense('hello'), /not a Skill Monster licence key/);
  assert.throws(() => parseLicense(key, []), /no issuing key/);
});

test('no key is Community; an expired key falls back to Community without locking anything', () => {
  const ws = tempWorkspace();
  assert.equal(licenseStatus(ws).edition, 'community');
  activateLicense(ws, terms({ edition: 'pilot', expires: '2026-12-31' }));
  assert.ok(fs.readFileSync(ws.p(LICENSE_FILE), 'utf8').includes('Pilot for Acme GmbH'));
  const live = licenseStatus(ws, { today: '2026-12-20' });
  assert.equal(live.edition, 'pilot');
  assert.equal(live.days_left, 11);
  const ended = licenseStatus(ws, { today: '2027-01-05' });
  assert.equal(ended.edition, 'community');
  assert.match(ended.reason, /nothing was locked or deleted/);
});

test('strict privacy needs a paid licence, then drops the role and the exact time', async () => {
  const ws = tempWorkspace();
  await hatch(ws, 'product-analytics-kb', {}, { owner: 'priya' });
  ws.config.privacy = { mode: 'strict' };
  assert.equal(strictPrivacy(ws), false);
  assert.match(privacyWarning(ws)!, /paid edition/);
  const skill = ws.listSkills()[0];
  assert.equal(previewCorrection(ws, { skill, question: 'q', what_was_wrong: 'w', reporter_role: 'Finance' }).reporter_role, 'Finance');

  activateLicense(ws, terms());
  assert.equal(strictPrivacy(ws), true);
  assert.equal(privacyWarning(ws), undefined);
  const c = fileCorrection(ws, { skill, question: 'q', what_was_wrong: 'w', reporter_role: 'Finance' });
  assert.equal(c.reporter_role, 'Colleague');
  assert.match(c.created_at, /T00:00:00\.000Z$/);
});

test('working days skip weekends', () => {
  assert.equal(workingDays('2026-12-04T09:00:00Z', '2026-12-07T09:00:00Z'), 1); // Fri to Mon
  assert.equal(workingDays('2026-12-07T00:00:00Z', '2026-12-09T12:00:00Z'), 2.5);
});

test('pilot report measures the agreed criteria, counts only', async () => {
  const ws = tempWorkspace();
  assert.throws(() => buildPilotReport(ws), /pilot start/);
  await hatch(ws, 'product-analytics-kb', {}, { owner: 'priya' });
  ws.config.pilot = { start: '2026-12-07', days: 60, criteria: { ...DEFAULT_CRITERIA, corrections_closed: 1, median_days_to_close: 3 } };
  ws.config.audience = { Claude: 30 };
  const skill = ws.listSkills()[0];
  const c = fileCorrection(ws, { skill, question: 'What is an active workspace?', what_was_wrong: 'Wrong definition' });
  c.created_at = '2026-12-08T09:00:00.000Z';
  c.status = 'approved';
  c.resolution = { version: '0.1.1', decided_at: '2026-12-10T09:00:00.000Z', decided_by: 'priya' };
  saveCorrection(ws, c);
  const r = buildPilotReport(ws, '2026-12-27');
  assert.equal(r.day, 20);
  assert.equal(r.end, '2027-02-05');
  const by = Object.fromEntries(r.lines.map(l => [l.criterion, l]));
  assert.equal(by['People the skills reach (from audience:)'].met, true);
  assert.equal(by['Corrections closed since day 0'].actual, '1');
  assert.equal(by['Median working days to close a correction'].actual, '2.0');
  assert.equal(by['Median working days to close a correction'].met, true);
  const md = pilotMarkdown(r);
  assert.match(md, /Day 20 of 60/);
  assert.doesNotMatch(md, /active workspace|Wrong definition|priya/);
});
