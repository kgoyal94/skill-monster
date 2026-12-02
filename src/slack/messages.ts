/*
 * Everything Skill Monster says in Slack. Funny on wins, plain and serious on security.
 * Pure functions: no network, no files. Every bit of user text goes through mrkdwn().
 */
import type { Correction, ReleaseRecord, Receipt, SkillMeta, WorkspaceConfig } from '../core/types.js';
import { mrkdwn } from '../core/digest.js';

export const INVITE = "Want this for your own team's playbook? About 15 minutes, no sign-up, nothing leaves the company.";
export const DEFAULT_SETUP_URL = 'https://skillmonster.ai/start';

const md = (text: string) => ({ type: 'mrkdwn', text });
const plain = (text: string) => ({ type: 'plain_text', text: text.slice(0, 150), emoji: false });
const section = (text: string, extra: object = {}) => ({ type: 'section', text: md(text), ...extra });
const context = (...texts: string[]) => ({ type: 'context', elements: texts.map(md) });
const linkButton = (text: string, url: string, action_id: string, style?: 'primary') => ({ type: 'button', text: plain(text), url, action_id, ...(style ? { style } : {}) });
const list = (xs: string[]) => xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;

/** Adds only a source tag naming the moment (from=receipt). No name, no id, nothing else. */
export function withSource(url: string, tag: string) {
  try { const u = new URL(url); u.searchParams.set('from', tag); return u.toString(); } catch { return url; }
}
export const setupUrl = (cfg: WorkspaceConfig, tag: string) => withSource(cfg.slack?.setup_url ?? DEFAULT_SETUP_URL, tag);

/* ---------- Receipts and decisions, sent to the person who flagged ---------- */

export function receiptMessage(cfg: WorkspaceConfig, r: Receipt) {
  const won = r.works_on.length > 0;
  const blocks: unknown[] = [
    section(won ? '*Fix live.* The monster ate the old rule.' : '*Fix approved.* The monster is still chewing.'),
    section(mrkdwn(r.message)),
    context(`${mrkdwn(r.correction)} · ${mrkdwn(r.skill)} ${mrkdwn(r.version)} · a guard test now checks it, so this mistake can't come back.`),
  ];
  if (cfg.sharing.share_invitations && won) {
    blocks.push(section(INVITE, { accessory: linkButton('Set up your own →', setupUrl(cfg, 'receipt'), 'sm_setup_receipt') }));
  }
  return { text: r.message, blocks };
}

export function declinedMessage(c: Correction) {
  const note = c.resolution?.note?.trim() || 'No note given.';
  return {
    text: `${c.id} was reviewed and not taken into ${c.skill}.`,
    blocks: [
      section(`*${mrkdwn(c.id)} was reviewed and not taken into ${mrkdwn(c.skill)}.*`),
      section(`The curator's note: ${mrkdwn(note)}`),
      context('Still think the answer is wrong? Flag it again with more detail. Nobody is keeping score.'),
    ],
  };
}

/* ---------- Flagging a wrong answer ---------- */

export const FLAG_CALLBACK = 'sm_flag';
export const FLAG_CONFIRM_CALLBACK = 'sm_flag_confirm';

export interface FlagPrefill { answer?: string; question?: string }

export function flagModal(skills: SkillMeta[], prefill: FlagPrefill = {}) {
  const options = skills.slice(0, 100).map(s => ({ text: plain(`${s.title || s.name} (${s.name})`), value: s.name }));
  const input = (block_id: string, label: string, opts: { multiline?: boolean; initial?: string; optional?: boolean; hint?: string; max?: number; placeholder?: string }) => ({
    type: 'input', block_id, optional: !!opts.optional, label: plain(label),
    ...(opts.hint ? { hint: plain(opts.hint) } : {}),
    element: {
      type: 'plain_text_input', action_id: 'v', multiline: !!opts.multiline, max_length: opts.max ?? 1000,
      ...(opts.initial ? { initial_value: opts.initial.slice(0, opts.max ?? 1000) } : {}),
      ...(opts.placeholder ? { placeholder: plain(opts.placeholder) } : {}),
    },
  });
  return {
    type: 'modal', callback_id: FLAG_CALLBACK,
    title: plain('Flag a wrong answer'), submit: plain('Preview'), close: plain('Cancel'),
    blocks: [
      context("Nothing is sent until you see the preview. Names, customer data, amounts and secrets are removed first."),
      {
        type: 'input', block_id: 'skill', label: plain('Which skill gave the answer?'),
        element: { type: 'static_select', action_id: 'v', options, ...(options.length === 1 ? { initial_option: options[0] } : {}), placeholder: plain('Pick a skill') },
      },
      input('question', 'What was asked?', { multiline: true, initial: prefill.question, max: 500 }),
      input('answer', 'The answer you got', { multiline: true, initial: prefill.answer, optional: true, max: 600, hint: 'Only the first 600 characters are kept.' }),
      input('wrong', 'What was wrong?', { multiline: true, max: 800, placeholder: "e.g. pending refunds shouldn't count in the running balance" }),
      input('rule', 'What should the rule say? (optional)', { multiline: true, optional: true, max: 800 }),
      input('role', 'Your team or role (optional)', { optional: true, max: 40, hint: 'Shown to the curator instead of your name.', placeholder: 'Growth' }),
    ],
  };
}

export interface FlagPreview { skill: string; version: string; question: string; answer_excerpt: string; what_was_wrong: string; suggested_rule: string; reporter_role: string; removed: string[] }

const SECRET_KINDS = ['API key', 'AWS key', 'GitHub token', 'Slack token', 'Google key', 'Notion token', 'private key', 'password-like value'];

/** The serious one. Shown when the text held something that looks like a credential. */
export function securityWarning(removed: string[]) {
  const secrets = removed.filter(r => SECRET_KINDS.includes(r));
  if (!secrets.length) return undefined;
  return section(`*Security: this text held something that looks like a ${list(secrets)}.* It was removed and is not in the correction. If it is real, rotate it now: anyone who can read the original message may have seen it.`);
}

export function flagPreviewModal(p: FlagPreview, owner: string, pendingId: string) {
  const field = (label: string, v: string) => v ? section(`*${label}*\n${mrkdwn(v)}`) : undefined;
  const warn = securityWarning(p.removed);
  return {
    type: 'modal', callback_id: FLAG_CONFIRM_CALLBACK, private_metadata: pendingId,
    title: plain('Check before sending'), submit: plain(`Send to ${owner}`.slice(0, 24)), close: plain('Cancel'),
    blocks: [
      ...(warn ? [warn] : []),
      section(`This is exactly what *${mrkdwn(owner)}* (owner of *${mrkdwn(p.skill)}*) will get. Your name is not on it.`),
      { type: 'divider' },
      field('Skill', `${p.skill} ${p.version}`),
      field('Question', p.question),
      field('Answer', p.answer_excerpt),
      field('What was wrong', p.what_was_wrong),
      field('Suggested rule', p.suggested_rule),
      field('From', p.reporter_role),
      ...(p.removed.length ? [context(`Removed before sending: ${mrkdwn(list(p.removed))}.`)] : [context('Nothing needed removing.')]),
    ].filter(Boolean),
  };
}

export function flagFiledModal(c: Correction, owner: string) {
  return {
    type: 'modal', title: plain('Fed to the monster'), close: plain('Done'),
    blocks: [
      section(`*${mrkdwn(c.id)} filed.* It's in ${mrkdwn(owner)}'s review queue for ${mrkdwn(c.skill)}.`),
      context("You'll get a receipt in your Skill Monster DMs when the fix is live."),
    ],
  };
}

export function flagFiledMessage(c: Correction, owner: string) {
  return {
    text: `${c.id} filed. It's in ${owner}'s review queue.`,
    blocks: [
      section(`*${mrkdwn(c.id)} filed.* Fed to ${mrkdwn(owner)}'s review queue for ${mrkdwn(c.skill)}. The monster has the scent.`),
      context("You'll get a receipt right here when the fix is live. Your name isn't on the correction."),
    ],
  };
}

/* ---------- Curator decisions ---------- */

export const APPROVE_CALLBACK = 'sm_approve_submit';
export const DECLINE_CALLBACK = 'sm_decline_submit';

export function approveModal(cors: Correction[], meta: SkillMeta, nextVersion: string) {
  const c = cors[0];
  const sections = meta.sections.slice(0, 100).map(s => ({ text: plain(s), value: s }));
  const ids = cors.map(x => x.id).join(', ');
  const ti = (block_id: string, label: string, o: { initial?: string; multiline?: boolean; optional?: boolean; hint?: string; max?: number }) => ({
    type: 'input', block_id, optional: !!o.optional, label: plain(label), ...(o.hint ? { hint: plain(o.hint) } : {}),
    element: { type: 'plain_text_input', action_id: 'v', multiline: !!o.multiline, max_length: o.max ?? 3000, ...(o.initial ? { initial_value: o.initial.slice(0, o.max ?? 3000) } : {}) },
  });
  return {
    type: 'modal', callback_id: APPROVE_CALLBACK, private_metadata: cors.map(x => x.id).join(','),
    title: plain(`Approve ${nextVersion}`), submit: plain('Sign and release'), close: plain('Cancel'),
    blocks: [
      section(`*${mrkdwn(ids)} · ${mrkdwn(meta.name)}*\n${mrkdwn(c.what_was_wrong)}`),
      context(`Asked: ${mrkdwn(c.question.slice(0, 200))}`),
      { type: 'input', block_id: 'section', label: plain('Section to change'), element: { type: 'static_select', action_id: 'v', options: sections, placeholder: plain('Pick a section') } },
      ti('old', 'Old text to replace (optional)', { multiline: true, optional: true, hint: 'Leave empty to add the new rule to the end of the section.' }),
      ti('new', 'New rule', { multiline: true, initial: c.suggested_rule }),
      ti('test', 'Guard test question', { initial: c.question, max: 500, hint: 'Asked on every model before release. This mistake can never come back without failing it.' }),
      ti('expect', 'The answer must include', { max: 500, hint: 'Use | between acceptable phrasings and ; between things that must all appear, e.g. exclude|not include;pending refunds' }),
      ti('exclude', 'The answer must not include (optional)', { optional: true, max: 500, hint: 'Separate with ;' }),
    ],
  };
}

export function declineModal(cors: Correction[]) {
  return {
    type: 'modal', callback_id: DECLINE_CALLBACK, private_metadata: cors.map(x => x.id).join(','),
    title: plain('Decline'), submit: plain('Decline'), close: plain('Cancel'),
    blocks: [
      section(`*${mrkdwn(cors.map(c => c.id).join(', '))}* · ${mrkdwn(cors[0].what_was_wrong)}`),
      { type: 'input', block_id: 'note', label: plain('Note for the person who flagged it'), element: { type: 'plain_text_input', action_id: 'v', multiline: true, max_length: 500 } },
    ],
  };
}

export function workingModal(title: string, line: string) {
  return { type: 'modal', title: plain(title), close: plain('Close'), blocks: [section(line), context("I'll DM you when it's done. You can close this.")] };
}

export function approveResultMessage(cfg: WorkspaceConfig, rec: ReleaseRecord, receiptsSent: number, previous?: string) {
  const entries = Object.entries(rec.works_on);
  const live = entries.filter(([, w]) => w.tested && w.failed.length === 0).map(([m]) => m);
  const aud = cfg.audience ?? {};
  const head = live.length
    ? `*${mrkdwn(rec.skill)} ${mrkdwn(rec.version)} signed and released.* The monster ate the old rule.`
    : `*${mrkdwn(rec.skill)} ${mrkdwn(rec.version)} signed, but held on every model until the guard tests pass.* Nobody gets it yet.`;
  const lines = entries.map(([m, w]) => !w.tested ? `${mrkdwn(m)}: not tested`
    : w.failed.length ? `${mrkdwn(m)} held (${w.pass}/${w.total}): fails ${mrkdwn(w.failed.join(', '))}.${aud[m] ? ` The ${aud[m]} ${mrkdwn(m)} users stay on ${mrkdwn(previous ?? 'the last version')} automatically.` : ''}`
    : `${mrkdwn(m)} ${w.pass}/${w.total}`);
  const blocks: unknown[] = [section(head), section(`*Works-on check*\n${lines.join('\n')}`)];
  blocks.push(context(`Guard test added: this mistake can't come back without failing a check. Receipts sent: ${receiptsSent}. Signed with key ${mrkdwn(rec.key_id)}.`));
  if (cfg.slack?.release_channel && live.length) {
    blocks.push({ type: 'actions', elements: [{ type: 'button', text: plain('Post release note'), action_id: 'sm_post_note', value: `${rec.skill}@${rec.version}` }] });
  }
  return { text: `${rec.skill} ${rec.version} signed${live.length ? ' and released' : ', held'}.`, blocks };
}

export function blockedMessage(findings: { level: string; message: string }[]) {
  const items = findings.filter(f => f.level === 'block').map(f => `• ${mrkdwn(f.message)}`);
  return {
    text: 'Release blocked by the check-up. Nothing was released.',
    blocks: [
      section('*Release blocked by the check-up. Nothing was released.*'),
      section(items.join('\n') || 'See the Desk for details.'),
      context('Fix these in the skill, then approve again. Corrections stay open.'),
    ],
  };
}

export function errorMessage(what: string, err: string) {
  return { text: `${what} failed: ${err}`, blocks: [section(`*${mrkdwn(what)} failed.* Nothing was changed.`), context(mrkdwn(err.slice(0, 500)))] };
}

export function notCuratorText(cfg: WorkspaceConfig) {
  return `Only curators can approve, decline or post release notes from Slack, and your Slack account isn't on the list. Ask ${cfg.curator} to add your Slack member ID under slack.curators in skill-monster.yaml.`;
}

/* ---------- Release note (the team-chat note) ---------- */

export function releaseNote(cfg: WorkspaceConfig, meta: SkillMeta, rec: ReleaseRecord, storeDescription: string) {
  const live = Object.entries(rec.works_on).filter(([, w]) => w.tested && w.failed.length === 0).map(([m]) => m);
  const facts = [
    live.length ? `Works on ${list(live)}` : 'Waiting on guard tests',
    `stays in ${cfg.org}'s ${storeDescription}`,
    'connects via MCP',
  ].join(' · ');
  const buttons: unknown[] = [];
  if (cfg.slack?.install_url) buttons.push(linkButton('Install in assistant', cfg.slack.install_url, 'sm_install', 'primary'));
  if (cfg.sharing.share_invitations) buttons.push(linkButton('Set up your own →', setupUrl(cfg, 'release-note'), 'sm_setup_note'));
  const title = meta.title && meta.title !== meta.name ? ` (${meta.title})` : '';
  return {
    text: `${meta.name} ${rec.version} is signed and released. ${facts}.`,
    blocks: [
      section(`*${mrkdwn(meta.name)} ${mrkdwn(rec.version)} · signed*${mrkdwn(title)}\n${mrkdwn(rec.changelog)}`),
      context(mrkdwn(facts)),
      ...(buttons.length ? [{ type: 'actions', elements: buttons }] : []),
      ...(cfg.sharing.share_invitations ? [context('Made with Skill Monster. Set up your own.')] : []),
    ],
  };
}

export const HELP_TEXT = [
  '*Skill Monster* · wrong answers have a natural predator.',
  '• `/skill-monster flag` flags a wrong answer (or use *Flag a wrong answer* from any message\'s ⋯ menu)',
  '• `/skill-monster digest` shows what is waiting for review (curators)',
  '• `/skill-monster note <skill>` previews a release note you can post (curators)',
  'Runs on your company\'s own server. Nothing is sent to Skill Monster.',
].join('\n');
