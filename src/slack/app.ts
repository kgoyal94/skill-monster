/*
 * The self-hosted Slack app (rung 2). The org registers it from the manifest and runs it on
 * its own server with its own tokens. It reads and writes the workspace only, talks only to
 * slack.com, and sends nothing to Skill Monster.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Workspace } from '../core/workspace.js';
import { nowIso, readJson, writeJson } from '../core/workspace.js';
import type { Correction, Receipt, StoreConfig } from '../core/types.js';
import { approve, decline, fileCorrection, getCorrection, listCorrections, previewCorrection, type CorrectionInput } from '../core/corrections.js';
import { buildDigest } from '../core/digest.js';
import { bumpVersion, loadSkill } from '../core/skill.js';
import { BlockedError, listReleases } from '../core/release.js';
import type { SlackCall } from './api.js';
import * as M from './messages.js';

import { strictPrivacy } from '../core/privacy.js';

export const FLAG_SHORTCUT = 'flag_wrong_answer';
const PENDING_TTL_MS = 15 * 60 * 1000;

/** What a handler answers: the ack payload Slack needs within 3 seconds, and slower work to run after it. */
export interface Handled { ack?: unknown; after?: () => Promise<void> }

/* ---------- Private state: which Slack user gets which receipt ---------- */

export interface SlackState {
  /** receipt_token → Slack user id. Kept out of Git: the correction itself stays nameless. */
  receipts: Record<string, string>;
  /** receipt_token → when the receipt (or decline note) was delivered. */
  delivered: Record<string, string>;
  /** Date (YYYY-MM-DD) the last scheduled digest went out. */
  digest_last?: string;
}

export function statePath(ws: Workspace) { return ws.records('private', 'slack.json'); }

export function loadState(ws: Workspace): SlackState {
  const f = statePath(ws);
  const s = fs.existsSync(f) ? readJson<Partial<SlackState>>(f) : {};
  return { receipts: s.receipts ?? {}, delivered: s.delivered ?? {}, digest_last: s.digest_last };
}

export function saveState(ws: Workspace, s: SlackState) {
  const dir = path.dirname(statePath(ws));
  fs.mkdirSync(dir, { recursive: true });
  // Never committed: release commits run "git add" on .skill-monster, which honours this file.
  const ignore = path.join(dir, '.gitignore');
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, '# Private to this server: Slack user ids for receipts. Never commit.\n*\n');
  writeJson(statePath(ws), s);
  try { fs.chmodSync(statePath(ws), 0o600); } catch { /* not supported here */ }
}

/* ---------- Schedule ---------- */

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export function parseDigestAt(s = 'mon 09:00'): { day: number; h: number; m: number } | null {
  if (/^off$/i.test(s.trim())) return null;
  const m = s.trim().toLowerCase().match(/^([a-z]{3})[a-z]*\s+(\d{1,2}):(\d{2})$/);
  if (!m || !DAYS.includes(m[1])) throw new Error(`slack.digest_at should look like "mon 09:00" or "off", not "${s}".`);
  return { day: DAYS.indexOf(m[1]), h: Number(m[2]), m: Number(m[3]) };
}
const localDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function digestDue(now: Date, at: string | undefined, last?: string) {
  const p = parseDigestAt(at);
  if (!p || now.getDay() !== p.day) return false;
  if (now.getHours() * 60 + now.getMinutes() < p.h * 60 + p.m) return false;
  return last !== localDate(now);
}

export function storeLabel(s: StoreConfig) {
  return { git: 'Git repo', folder: 'folder', notion: 'Notion', airtable: 'Airtable', confluence: 'Confluence' }[s.type] ?? s.type;
}

/* ---------- The app ---------- */

export interface SlackAppOptions {
  call: SlackCall;
  /** Posts to a Slack response_url (hooks.slack.com). */
  respond?: (url: string, body: unknown) => Promise<void>;
  log?: (m: string) => void;
  /** Skip model calls during approve (tests and demos). */
  offline?: boolean;
}

export class SlackApp {
  private pending = new Map<string, { input: CorrectionInput; user: string; expires: number }>();
  private lock: Promise<unknown> = Promise.resolve();
  private log: (m: string) => void;

  constructor(public ws: Workspace, private o: SlackAppOptions) { this.log = o.log ?? (() => {}); }

  private get cfg() { return this.ws.config; }
  private curators() { return this.cfg.slack?.curators ?? {}; }
  isCurator(user?: string) { return !!user && Object.prototype.hasOwnProperty.call(this.curators(), user); }
  private owner(skill: string) { try { return loadSkill(this.ws, skill).owner || this.cfg.curator; } catch { return this.cfg.curator; } }

  /** One release at a time: approvals change the repo and sign with the org's key. */
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.lock.then(fn, fn);
    this.lock = run.catch(() => undefined);
    return run;
  }

  private async respond(url: string | undefined, body: unknown) {
    if (!url || !this.o.respond) return;
    await this.o.respond(url, body);
  }
  private dm(user: string, msg: { text: string; blocks: unknown[] }) {
    return this.o.call('chat.postMessage', { channel: user, text: msg.text, blocks: msg.blocks, unfurl_links: false, unfurl_media: false });
  }
  private ephemeral(text: string) { return { response_type: 'ephemeral', text }; }

  /** Entry point for every Socket Mode envelope. */
  async handle(type: string, payload: any): Promise<Handled> {
    const team = payload?.team_id ?? payload?.team?.id;
    if (this.cfg.slack?.team_id && team && team !== this.cfg.slack.team_id) { this.log(`Ignored a request from another workspace (${team}).`); return {}; }
    if (type === 'slash_commands') return this.slash(payload);
    if (type === 'interactive') return this.interactive(payload);
    return {};
  }

  /* ----- /skill-monster ----- */

  private async slash(p: any): Promise<Handled> {
    const [sub = '', ...rest] = String(p.text ?? '').trim().split(/\s+/);
    const user = p.user_id as string;
    if (sub === '' || sub === 'flag') return { after: () => this.openFlag(p.trigger_id) };
    if (sub === 'digest') {
      if (!this.isCurator(user)) return { ack: this.ephemeral(M.notCuratorText(this.cfg)) };
      return {
        ack: this.ephemeral('Counting what the monster caught…'),
        after: async () => {
          const d = await buildDigest(this.ws, { interactive: true });
          await this.respond(p.response_url, { response_type: 'ephemeral', replace_original: true, text: d.text, blocks: d.blocks });
        },
      };
    }
    if (sub === 'note') {
      if (!this.isCurator(user)) return { ack: this.ephemeral(M.notCuratorText(this.cfg)) };
      const skill = rest[0];
      if (!skill) return { ack: this.ephemeral('Which skill? `/skill-monster note <skill>`') };
      let note;
      try { note = this.noteFor(skill); } catch (e) { return { ack: this.ephemeral((e as Error).message) }; }
      const ch = this.cfg.slack?.release_channel;
      const blocks = [
        ...note.msg.blocks,
        { type: 'divider' },
        ch
          ? { type: 'actions', elements: [{ type: 'button', style: 'primary', text: { type: 'plain_text', text: 'Post to channel' }, action_id: 'sm_post_note', value: `${note.rec.skill}@${note.rec.version}` }] }
          : { type: 'context', elements: [{ type: 'mrkdwn', text: 'This is a draft only you can see. Paste it where your team will see it, or set slack.release_channel to post it from here.' }] },
      ];
      return { ack: { response_type: 'ephemeral', text: note.msg.text, blocks } };
    }
    return { ack: this.ephemeral(M.HELP_TEXT) };
  }

  /* ----- Buttons, shortcuts and modals ----- */

  private async interactive(p: any): Promise<Handled> {
    const user = p.user?.id as string | undefined;
    if ((p.type === 'message_action' || p.type === 'shortcut') && p.callback_id === FLAG_SHORTCUT) {
      return { after: () => this.openFlag(p.trigger_id, { answer: slackToPlain(p.message?.text ?? '') }) };
    }
    if (p.type === 'view_submission') return this.submission(p, user);
    if (p.type === 'block_actions') {
      const a = p.actions?.[0] ?? {};
      if (!['sm_approve', 'sm_decline', 'sm_post_note'].includes(a.action_id)) return {}; // link buttons: Slack opens the URL itself
      if (!this.isCurator(user)) return { after: () => this.respond(p.response_url, { response_type: 'ephemeral', replace_original: false, text: M.notCuratorText(this.cfg) }) };
      if (a.action_id === 'sm_post_note') return { after: () => this.postNote(String(a.value ?? ''), p.response_url) };
      const ids = String(a.value ?? '').split(',').filter(Boolean);
      return {
        after: async () => {
          let cors: Correction[];
          try { cors = ids.map(id => getCorrection(this.ws, id)); } catch (e) { return this.respond(p.response_url, { response_type: 'ephemeral', replace_original: false, text: (e as Error).message }); }
          const done = cors.filter(c => c.status !== 'open');
          if (done.length) return this.respond(p.response_url, { response_type: 'ephemeral', replace_original: false, text: `${done.map(c => `${c.id} is already ${c.status}`).join('; ')}. Nothing to do.` });
          const view = a.action_id === 'sm_approve'
            ? M.approveModal(cors, loadSkill(this.ws, cors[0].skill), bumpVersion(loadSkill(this.ws, cors[0].skill).version))
            : M.declineModal(cors);
          await this.o.call('views.open', { trigger_id: p.trigger_id, view });
        },
      };
    }
    return {};
  }

  private async openFlag(trigger_id: string, prefill: M.FlagPrefill = {}) {
    const skills = this.ws.listSkills().map(n => loadSkill(this.ws, n));
    if (!skills.length) {
      await this.o.call('views.open', { trigger_id, view: M.workingModal('No skills yet', 'There are no skills in this workspace yet, so there is nothing to flag.') });
      return;
    }
    await this.o.call('views.open', { trigger_id, view: M.flagModal(skills, prefill) });
  }

  private async submission(p: any, user: string | undefined): Promise<Handled> {
    const v = p.view?.state?.values ?? {};
    const val = (b: string): string => String(v[b]?.v?.value ?? v[b]?.v?.selected_option?.value ?? '').trim();
    const cb = p.view?.callback_id;

    if (cb === M.FLAG_CALLBACK) {
      const input: CorrectionInput = {
        skill: val('skill'), question: val('question'), answer: val('answer') || undefined,
        what_was_wrong: val('wrong'), suggested_rule: val('rule') || undefined, reporter_role: val('role') || undefined,
      };
      if (!this.ws.listSkills().includes(input.skill)) return { ack: { response_action: 'errors', errors: { skill: 'Pick one of the skills in the list.' } } };
      const preview = previewCorrection(this.ws, input);
      this.sweep();
      const id = crypto.randomBytes(9).toString('hex');
      // The raw text stays in memory only, for 15 minutes, and is scrubbed again when filed.
      this.pending.set(id, { input, user: user ?? '', expires: Date.now() + PENDING_TTL_MS });
      return { ack: { response_action: 'update', view: M.flagPreviewModal(preview, this.owner(input.skill), id) } };
    }

    if (cb === M.FLAG_CONFIRM_CALLBACK) {
      const id = p.view?.private_metadata;
      const item = this.pending.get(id);
      if (!item || item.expires < Date.now() || item.user !== (user ?? '')) {
        this.pending.delete(id);
        return { ack: { response_action: 'update', view: M.workingModal('Preview expired', 'That preview expired, so nothing was sent. Flag the answer again.') } };
      }
      this.pending.delete(id);
      const c = fileCorrection(this.ws, item.input);
      if (user) { const st = loadState(this.ws); st.receipts[c.receipt_token] = user; saveState(this.ws, st); }
      const owner = this.owner(c.skill);
      this.log(`${c.id} filed for ${c.skill}.`);
      return { ack: { response_action: 'update', view: M.flagFiledModal(c, owner) }, after: async () => { if (user) await this.dm(user, M.flagFiledMessage(c, owner)); } };
    }

    if (cb === M.APPROVE_CALLBACK || cb === M.DECLINE_CALLBACK) {
      const first = cb === M.APPROVE_CALLBACK ? 'section' : 'note';
      if (!this.isCurator(user)) return { ack: { response_action: 'errors', errors: { [first]: M.notCuratorText(this.cfg).slice(0, 150) } } };
      const ids = String(p.view?.private_metadata ?? '').split(',').filter(Boolean);
      const name = this.curators()[user!];
      if (cb === M.DECLINE_CALLBACK) {
        const note = val('note');
        if (!note) return { ack: { response_action: 'errors', errors: { note: 'Say why, in a line. The person who flagged it will see this.' } } };
        return {
          ack: { response_action: 'clear' },
          after: async () => {
            for (const id of ids) if (getCorrection(this.ws, id).status === 'open') decline(this.ws, id, name, note);
            await this.dm(user!, { text: `Declined ${ids.join(', ')}.`, blocks: [{ type: 'section', text: { type: 'mrkdwn', text: `Declined ${ids.join(', ')}. They'll see your note.` } }] });
            await this.deliverReceipts();
          },
        };
      }
      const include = val('expect').split(';').map(g => g.split('|').map(s => s.trim()).filter(Boolean)).filter(g => g.length);
      if (!include.length) return { ack: { response_action: 'errors', errors: { expect: 'Add at least one phrase the right answer must include.' } } };
      if (!val('new')) return { ack: { response_action: 'errors', errors: { new: 'Write the new rule.' } } };
      const cors = ids.map(id => getCorrection(this.ws, id));
      if (cors.some(c => c.status !== 'open')) return { ack: { response_action: 'errors', errors: { section: 'Someone already decided on this. Nothing was changed.' } } };
      const meta = loadSkill(this.ws, cors[0].skill);
      const next = bumpVersion(meta.version);
      const previous = listReleases(this.ws, meta.name)[0]?.version;
      const models = this.cfg.models.map(m => m.name).join(', ');
      return {
        ack: { response_action: 'update', view: M.workingModal('Chewing…', `Testing *${meta.name} ${next}* on ${models}, then signing. The monster is chewing.`) },
        after: () => this.serial(async () => {
          try {
            const out = await approve(this.ws, {
              ids, section: val('section'), old_text: val('old') || undefined, new_text: val('new'),
              test: { question: val('test') || cors[0].question, include, exclude: val('exclude') ? val('exclude').split(';').map(s => s.trim()).filter(Boolean) : undefined },
              curator: name, offline: this.o.offline,
            });
            const sent = await this.deliverReceipts();
            await this.dm(user!, M.approveResultMessage(this.cfg, out.record, sent, previous));
          } catch (e) {
            if (e instanceof BlockedError) await this.dm(user!, M.blockedMessage(e.findings));
            else await this.dm(user!, M.errorMessage(`Approving ${ids.join(', ')}`, (e as Error).message));
          }
        }),
      };
    }
    return {};
  }

  private sweep() { const now = Date.now(); for (const [k, v] of this.pending) if (v.expires < now) this.pending.delete(k); }

  /* ----- Release notes ----- */

  private noteFor(skill: string, version?: string) {
    const meta = loadSkill(this.ws, skill);
    const rels = listReleases(this.ws, skill);
    const rec = version ? rels.find(r => r.version === version) : rels[0];
    if (!rec) throw new Error(`${skill} has no release${version ? ` ${version}` : ''} yet. Release it first.`);
    return { rec, msg: M.releaseNote(this.cfg, meta, rec, storeLabel(this.cfg.store)) };
  }

  private async postNote(value: string, response_url?: string) {
    const [skill, version] = value.split('@');
    const ch = this.cfg.slack?.release_channel;
    if (!ch) return this.respond(response_url, { response_type: 'ephemeral', replace_original: false, text: 'Set slack.release_channel in skill-monster.yaml to post release notes.' });
    const { msg } = this.noteFor(skill, version);
    await this.o.call('chat.postMessage', { channel: ch, text: msg.text, blocks: msg.blocks, unfurl_links: false });
    await this.respond(response_url, { response_type: 'ephemeral', replace_original: false, text: `Posted the ${skill} ${version} release note to <#${ch}>.` });
  }

  /* ----- Things that go out on their own ----- */

  /** Sends receipts (and decline notes) for corrections flagged from Slack, whichever surface approved them. */
  async deliverReceipts(): Promise<number> {
    const st = loadState(this.ws);
    // Strict privacy: forget which Slack user reported it as soon as they have their answer.
    const strict = strictPrivacy(this.ws);
    const want = new Set(Object.keys(st.receipts).filter(t => !st.delivered[t]));
    if (!want.size) return 0;
    let sent = 0;
    const dir = this.ws.records('receipts');
    const receipts = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => readJson<Receipt>(path.join(dir, f))) : [];
    for (const r of receipts) {
      if (!want.has(r.receipt_token)) continue;
      try { await this.dm(st.receipts[r.receipt_token], M.receiptMessage(this.cfg, r)); st.delivered[r.receipt_token] = nowIso(); if (strict) delete st.receipts[r.receipt_token]; want.delete(r.receipt_token); sent++; }
      catch (e) { this.log(`Receipt for ${r.correction} not delivered yet: ${(e as Error).message}`); }
    }
    for (const c of listCorrections(this.ws, 'declined')) {
      if (!want.has(c.receipt_token)) continue;
      try { await this.dm(st.receipts[c.receipt_token], M.declinedMessage(c)); st.delivered[c.receipt_token] = nowIso(); if (strict) delete st.receipts[c.receipt_token]; sent++; }
      catch (e) { this.log(`Decline note for ${c.id} not delivered yet: ${(e as Error).message}`); }
    }
    saveState(this.ws, st);
    return sent;
  }

  /** Posts the digest to the digest channel, or DMs each curator. */
  async sendDigest(prebuilt?: Awaited<ReturnType<typeof buildDigest>>): Promise<number> {
    const d = prebuilt ?? await buildDigest(this.ws, { interactive: true });
    const ch = this.cfg.slack?.digest_channel;
    const targets = ch ? [ch] : Object.keys(this.curators());
    for (const t of targets) await this.o.call('chat.postMessage', { channel: t, text: d.text, blocks: d.blocks, unfurl_links: false });
    return targets.length;
  }

  /** Runs every minute: delivers receipts, and sends the digest when it's due. */
  async tick(now = new Date()) {
    try { await this.deliverReceipts(); } catch (e) { this.log(`Receipts: ${(e as Error).message}`); }
    try {
      const st = loadState(this.ws);
      if (digestDue(now, this.cfg.slack?.digest_at, st.digest_last)) {
        const d = await buildDigest(this.ws, { interactive: true });
        if (d.items.length || d.blanks.some(b => b.count)) { const n = await this.sendDigest(d); this.log(`Monday digest sent to ${n} place${n === 1 ? '' : 's'}.`); }
        const st2 = loadState(this.ws); st2.digest_last = localDate(now); saveState(this.ws, st2);
      }
    } catch (e) { this.log(`Digest: ${(e as Error).message}`); }
  }
}

/** Turns Slack message markup back into plain text for the answer field. */
export function slackToPlain(s: string) {
  return s
    .replace(/<([^|>]+)\|([^>]+)>/g, '$2')
    .replace(/<([^>]+)>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}
