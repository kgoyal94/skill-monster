import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Workspace, defaultConfig } from '../src/core/workspace.js';
import { hatch } from '../src/core/starters.js';
import { ensureKey } from '../src/core/sign.js';
import { release, listReleases } from '../src/core/release.js';
import { fileCorrection, getCorrection, listCorrections } from '../src/core/corrections.js';
import { buildDigest } from '../src/core/digest.js';
import { SlackApp, loadState, statePath, digestDue, parseDigestAt, slackToPlain, type Handled } from '../src/slack/app.js';
import { releaseNote, receiptMessage } from '../src/slack/messages.js';
import { slackManifest, monsterIcon } from '../src/slack/manifest.js';
import { onFrame } from '../src/slack/socket.js';

process.env.SKILL_MONSTER_KEY_DIR ??= fs.mkdtempSync(path.join(os.tmpdir(), 'sm-keys-'));

const CURATOR = 'UPRIYA', MAYA = 'UMAYA', STRANGER = 'USTRANGER';

async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-slack-'));
  const cfg = defaultConfig('Acme', 'Priya');
  cfg.models = [{ name: 'Claude', provider: 'offline', model: 'a' }, { name: 'GPT', provider: 'offline', model: 'b' }];
  cfg.audience = { Claude: 38, GPT: 5 };
  cfg.slack = { curators: { [CURATOR]: 'Priya' }, release_channel: 'CREL', desk_url: 'https://skills.acme.internal/', setup_url: 'https://docs.example.com/start' };
  const ws = new Workspace(dir, cfg);
  ws.saveConfig();
  ensureKey(ws);
  const h = await hatch(ws, 'product-analytics-kb', {}, { owner: 'Priya' });
  await release(ws, h.meta.name, { version: '0.1.0' });
  const calls: { method: string; body: any }[] = [];
  const responses: { url: string; body: any }[] = [];
  const app = new SlackApp(ws, {
    call: async (method, body = {}) => { calls.push({ method, body }); return { ok: true }; },
    respond: async (url, body) => { responses.push({ url, body }); },
    offline: true,
  });
  return { ws, app, calls, responses, skill: h.meta.name };
}

const run = async (h: Handled) => { if (h.after) await h.after(); return h.ack as any; };
const values = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { v: k === 'skill' || k === 'section' ? { selected_option: { value: v } } : { value: v } }]));
const allText = (x: unknown) => JSON.stringify(x);

async function flag(t: Awaited<ReturnType<typeof setup>>, user: string, fields: Record<string, string>) {
  const preview = await run(await t.app.handle('interactive', { type: 'view_submission', user: { id: user }, view: { callback_id: 'sm_flag', state: { values: values({ skill: t.skill, ...fields }) } } }));
  assert.equal(preview.response_action, 'update');
  const filed = await run(await t.app.handle('interactive', { type: 'view_submission', user: { id: user }, view: { callback_id: 'sm_flag_confirm', private_metadata: preview.view.private_metadata, state: { values: {} } } }));
  return { preview, filed };
}

test('flag a wrong answer from a message: preview first, scrubbed, receipt mapped privately', async () => {
  const t = await setup();
  await run(await t.app.handle('interactive', { type: 'message_action', callback_id: 'flag_wrong_answer', trigger_id: 'T1', user: { id: MAYA }, message: { text: 'Running balance is <https://x.example|$48,210>' } }));
  const open = t.calls.find(c => c.method === 'views.open')!;
  assert.equal(open.body.view.callback_id, 'sm_flag');
  assert.match(allText(open.body.view), /Running balance is \$48,210/, 'answer is prefilled as plain text');

  const { preview, filed } = await flag(t, MAYA, {
    question: 'Running balance for October?', answer: 'It is $48,210 for bob@acme.com',
    wrong: "Pending refunds shouldn't count. Here's my key sk-ant-abcdefghijklmnopqrstuvwx", role: 'Growth',
  });
  const pv = allText(preview.view);
  assert.match(pv, /Security: this text held something that looks like a API key/);
  assert.doesNotMatch(pv, /sk-ant-|48,210|bob@acme/);
  assert.equal(filed.response_action, 'update');
  const c = listCorrections(t.ws)[0];
  assert.equal(c.reporter_role, 'Growth');
  assert.doesNotMatch(JSON.stringify(c), /sk-ant-|48,210|bob@acme|UMAYA/, 'nothing secret and no Slack id in the correction');
  assert.equal(loadState(t.ws).receipts[c.receipt_token], MAYA);
  assert.equal(fs.readFileSync(path.join(path.dirname(statePath(t.ws)), '.gitignore'), 'utf8').trim().split('\n').pop(), '*');
  const dm = t.calls.find(x => x.method === 'chat.postMessage')!;
  assert.equal(dm.body.channel, MAYA);
  assert.match(dm.body.text, /COR-001 filed/);

  // A preview can only be confirmed once, and only by the person who made it.
  const again = await run(await t.app.handle('interactive', { type: 'view_submission', user: { id: STRANGER }, view: { callback_id: 'sm_flag_confirm', private_metadata: preview.view.private_metadata } }));
  assert.match(allText(again.view), /expired/);
  assert.equal(listCorrections(t.ws).length, 1);
});

test('only curators can approve, decline or post from Slack', async () => {
  const t = await setup();
  const c = fileCorrection(t.ws, { skill: t.skill, question: 'q', what_was_wrong: 'wrong' });
  await run(await t.app.handle('interactive', { type: 'block_actions', user: { id: STRANGER }, trigger_id: 'T', response_url: 'https://hooks.slack.com/x', actions: [{ action_id: 'sm_approve', value: c.id }] }));
  assert.equal(t.calls.filter(x => x.method === 'views.open').length, 0);
  assert.match(t.responses[0].body.text, /Only curators/);
  const sub = await run(await t.app.handle('interactive', { type: 'view_submission', user: { id: STRANGER }, view: { callback_id: 'sm_approve_submit', private_metadata: c.id, state: { values: values({ section: 'caveats', new: 'x', expect: 'x' }) } } }));
  assert.equal(sub.response_action, 'errors');
  assert.equal(getCorrection(t.ws, c.id).status, 'open');
  const slash = await run(await t.app.handle('slash_commands', { user_id: STRANGER, text: 'digest' }));
  assert.match(slash.text, /Only curators/);
});

test('curator approves in Slack: signed release, receipt to the reporter with only a source tag, once', async () => {
  const t = await setup();
  await flag(t, MAYA, { question: 'Net revenue last month?', wrong: 'Included pending refunds', rule: 'Exclude pending refunds' });
  const c = listCorrections(t.ws)[0];
  await run(await t.app.handle('interactive', { type: 'block_actions', user: { id: CURATOR }, trigger_id: 'T2', actions: [{ action_id: 'sm_approve', value: c.id }] }));
  const modal = t.calls.filter(x => x.method === 'views.open').pop()!.body.view;
  assert.equal(modal.callback_id, 'sm_approve_submit');
  assert.match(allText(modal), /Approve 0\.1\.1/);
  assert.match(allText(modal), /Exclude pending refunds/, 'suggested rule is prefilled');

  t.calls.length = 0;
  const ack = await run(await t.app.handle('interactive', { type: 'view_submission', user: { id: CURATOR }, view: { callback_id: 'sm_approve_submit', private_metadata: c.id, state: { values: values({ section: 'caveats', new: 'Net revenue excludes pending refunds.', test: 'Does net revenue include pending refunds?', expect: 'exclude|not include' }) } } }));
  assert.equal(ack.response_action, 'update');
  assert.equal(listReleases(t.ws, t.skill)[0].version, '0.1.1');
  assert.equal(listReleases(t.ws, t.skill)[0].signed_by, 'Priya');
  const receipt = t.calls.find(x => x.method === 'chat.postMessage' && x.body.channel === MAYA)!;
  assert.match(receipt.body.text, /live for 43 people, and it works on Claude and GPT/);
  const setupLink = allText(receipt.body.blocks).match(/https:\/\/docs\.example\.com\/start[^"]*/)![0];
  assert.equal(setupLink, 'https://docs.example.com/start?from=receipt');
  const result = t.calls.find(x => x.method === 'chat.postMessage' && x.body.channel === CURATOR)!;
  assert.match(allText(result.body.blocks), /signed and released.*The monster ate the old rule/);
  assert.match(allText(result.body.blocks), /Receipts sent: 1/);
  assert.match(allText(result.body.blocks), /sm_post_note/);
  assert.equal(await t.app.deliverReceipts(), 0, 'a receipt is sent once');

  // Post the release note the curator chose to share.
  t.calls.length = 0;
  await run(await t.app.handle('interactive', { type: 'block_actions', user: { id: CURATOR }, response_url: 'https://hooks.slack.com/y', actions: [{ action_id: 'sm_post_note', value: `${t.skill}@0.1.1` }] }));
  const note = t.calls.find(x => x.method === 'chat.postMessage')!;
  assert.equal(note.body.channel, 'CREL');
  assert.match(allText(note.body.blocks), /from=release-note/);
  assert.match(note.body.text, /stays in Acme's Git repo/);
});

test('receipts for fixes approved elsewhere (Desk, CLI) and declines reach the reporter too', async () => {
  const t = await setup();
  await flag(t, MAYA, { question: 'Is churn monthly?', wrong: 'It said yearly' });
  const c = listCorrections(t.ws)[0];
  t.calls.length = 0;
  await run(await t.app.handle('interactive', { type: 'view_submission', user: { id: CURATOR }, view: { callback_id: 'sm_decline_submit', private_metadata: c.id, state: { values: values({ note: 'Churn is yearly in our board deck.' }) } } }));
  assert.equal(getCorrection(t.ws, c.id).status, 'declined');
  const dm = t.calls.find(x => x.method === 'chat.postMessage' && x.body.channel === MAYA)!;
  assert.match(allText(dm.body.blocks), /not taken into/);
  assert.match(allText(dm.body.blocks), /Churn is yearly in our board deck/);
});

test('digest: Approve buttons only when the app can answer them, and user text is escaped', async () => {
  const t = await setup();
  fileCorrection(t.ws, { skill: t.skill, question: 'q', what_was_wrong: 'Wrong <!channel> see <https://evil.example|here>', reporter_role: 'Growth' });
  const hook = await buildDigest(t.ws);
  const app = await buildDigest(t.ws, { interactive: true });
  assert.doesNotMatch(allText(hook.blocks), /sm_approve/);
  assert.match(allText(app.blocks), /Approve 0\.1\.1/);
  assert.match(allText(app.blocks), /https:\/\/skills\.acme\.internal\/#\/review\/COR-001/);
  assert.doesNotMatch(allText(app.blocks), /<!channel>|<https:\/\/evil/);
  assert.match(allText(app.blocks), /&lt;!channel&gt;/);
  assert.match(app.headline, /1 to review/);
});

test('digest schedule: Monday 9:00 server time, once a day, "off" turns it off', async () => {
  const mon = new Date(2026, 11, 7, 9, 5), monEarly = new Date(2026, 11, 7, 8, 59), tue = new Date(2026, 11, 8, 9, 5);
  assert.equal(digestDue(mon, undefined, undefined), true);
  assert.equal(digestDue(monEarly, undefined, undefined), false);
  assert.equal(digestDue(tue, undefined, undefined), false);
  assert.equal(digestDue(mon, undefined, '2026-12-07'), false);
  assert.equal(digestDue(tue, 'tue 09:00', undefined), true);
  assert.equal(parseDigestAt('off'), null);
  assert.throws(() => parseDigestAt('every monday'));

  const t = await setup();
  fileCorrection(t.ws, { skill: t.skill, question: 'q', what_was_wrong: 'wrong' });
  await t.app.tick(mon);
  await t.app.tick(new Date(2026, 11, 7, 9, 6));
  const digests = t.calls.filter(x => x.method === 'chat.postMessage' && /Monday feeding/.test(x.body.text));
  assert.equal(digests.length, 1, 'one DM to the one curator, once');
  assert.equal(digests[0].body.channel, CURATOR);
});

test('requests from another Slack workspace are ignored', async () => {
  const t = await setup();
  t.ws.config.slack!.team_id = 'TACME';
  const h = await t.app.handle('slash_commands', { team_id: 'TOTHER', user_id: CURATOR, text: 'digest' });
  assert.deepEqual(h, {});
});

test('release note honours the invitation switch', async () => {
  const t = await setup();
  const meta = { name: t.skill, title: 'Product analytics', version: '0.1.0', owner: 'Priya', description: '', sections: [] };
  const rec = listReleases(t.ws, t.skill)[0];
  assert.match(allText(releaseNote(t.ws.config, meta, rec, 'Git repo')), /Set up your own/);
  t.ws.config.sharing.share_invitations = false;
  assert.doesNotMatch(allText(releaseNote(t.ws.config, meta, rec, 'Git repo')), /Set up your own|from=/);
  const r = { correction: 'COR-1', receipt_token: 'x', skill: 's', version: '1', message: 'Your fix is live.', works_on: ['Claude'], held: [], created_at: '' };
  assert.doesNotMatch(allText(receiptMessage(t.ws.config, r)), /from=receipt/);
});

test('Socket Mode frames are acked with the handler payload, then slower work runs', async () => {
  const sent: string[] = [];
  let after = false;
  await onFrame(JSON.stringify({ envelope_id: 'E1', type: 'interactive', payload: {} }), { send: s => sent.push(s), close() {}, addEventListener() {} },
    async () => ({ ack: { response_action: 'clear' }, after: async () => { after = true; } }), () => {});
  assert.deepEqual(JSON.parse(sent[0]), { envelope_id: 'E1', payload: { response_action: 'clear' } });
  await new Promise(r => setImmediate(r));
  assert.equal(after, true);
  assert.equal(await onFrame(JSON.stringify({ type: 'disconnect' }), { send() {}, close() {}, addEventListener() {} }, async () => ({}), () => {}), 'reconnect');
});

test('manifest asks for the fewest scopes, uses Socket Mode, and ships an icon', () => {
  const m = slackManifest('Acme');
  assert.deepEqual(m.oauth_config.scopes.bot, ['chat:write', 'commands']);
  assert.equal(m.settings.socket_mode_enabled, true);
  assert.ok(m.display_information.long_description.length >= 175);
  const png = monsterIcon();
  assert.deepEqual([...png.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
  assert.equal(slackToPlain('a <https://x|link> &amp; <@U1>'), 'a link & @U1');
});

test('runSocketMode dials out, acks envelopes and stops when asked', async () => {
  const { runSocketMode } = await import('../src/slack/socket.js');
  const ctrl = new AbortController();
  const sent: string[] = [];
  const listeners: Record<string, (ev: any) => void> = {};
  const fakeFetch = (async () => ({ json: async () => ({ ok: true, url: 'wss://example.invalid/socket' }), status: 200 })) as unknown as typeof fetch;
  const done = runSocketMode({
    appToken: 'xapp-test', fetchImpl: fakeFetch, signal: ctrl.signal,
    socket: () => ({ addEventListener: (t: string, fn: (ev: any) => void) => { listeners[t] = fn; }, send: (s: string) => { sent.push(s); }, close: () => listeners.close?.({}) }),
    handle: async () => ({}),
  });
  await new Promise(r => setImmediate(r));
  listeners.message({ data: JSON.stringify({ envelope_id: 'E9', type: 'slash_commands', payload: {} }) });
  await new Promise(r => setImmediate(r));
  assert.deepEqual(JSON.parse(sent[0]), { envelope_id: 'E9' });
  ctrl.abort();
  await done;
});
