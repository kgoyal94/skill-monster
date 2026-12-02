import type { Workspace } from './workspace.js';
import { clusters, listCorrections } from './corrections.js';
import { bumpVersion, findBlanks, loadSkill } from './skill.js';
import { openStore } from '../stores/index.js';

/** Escapes text for Slack mrkdwn, so a correction can't ping @channel or smuggle in a link. */
export const mrkdwn = (s: string) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export interface DigestOptions {
  deskUrl?: string;
  /**
   * true: add Approve buttons that the self-hosted Slack app answers (rung 2).
   * false: link buttons only, which is all an incoming webhook can carry (rung 1).
   */
  interactive?: boolean;
}

/** The curator's Monday digest: what to review, grouped, plus starter blanks still open. */
export async function buildDigest(ws: Workspace, opts: DigestOptions | string = {}) {
  const o: DigestOptions = typeof opts === 'string' ? { deskUrl: opts } : opts;
  const deskUrl = (o.deskUrl ?? ws.config.slack?.desk_url ?? 'http://localhost:4747').replace(/\/+$/, '');
  const open = listCorrections(ws, 'open');
  const groups = clusters(open);
  const same = groups.filter(g => g.length > 1).reduce((n, g) => n + g.length, 0);
  const items = groups.map(g => {
    let next: string | undefined;
    try { next = bumpVersion(loadSkill(ws, g[0].skill).version); } catch { /* skill removed */ }
    return {
      ids: g.map(c => c.id), skill: g[0].skill, version: g[0].version, next,
      summary: g[0].what_was_wrong.slice(0, 140), roles: [...new Set(g.map(c => c.reporter_role))],
    };
  });
  const blanks: { skill: string; count: number; filled: number; total: number; what: string[] }[] = [];
  for (const name of ws.listSkills()) {
    const meta = loadSkill(ws, name);
    if (!meta.starter) continue;
    try {
      const sections = await openStore(ws).readSections(meta);
      const b = findBlanks(sections);
      const empty = new Set(b.map(x => x.section));
      blanks.push({ skill: name, count: b.length, filled: meta.sections.length - empty.size, total: meta.sections.length, what: b.map(x => x.what) });
    } catch { /* store unreachable: skip in digest */ }
  }
  const openBlanks = blanks.filter(b => b.count);
  const headline = open.length
    ? `${open.length} to review` + (same ? `, ${same} look like the same problem` : '')
    : 'nothing to review';
  const text = [
    `Skill Monster · Monday feeding: ${headline}`,
    ...items.map(i => `• ${i.ids.join(' + ')} · ${i.skill} ${i.version}: ${i.summary} (${i.roles.join(', ')})`),
    ...openBlanks.map(b => `• ${b.skill}: ${b.filled} of ${b.total} sections filled, ${b.count} blanks open`),
    ...(open.length ? [] : ['The monster is hungry. Nobody has flagged a wrong answer this week.']),
    `Review in the Desk: ${deskUrl}`,
  ].join('\n');

  const list = (xs: string[]) => xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
  const blocks: unknown[] = [
    { type: 'section', text: { type: 'mrkdwn', text: `*Monday feeding: ${mrkdwn(headline)}*` } },
  ];
  if (!open.length) blocks.push({ type: 'context', elements: [{ type: 'mrkdwn', text: 'The monster is hungry. Nobody has flagged a wrong answer this week.' }] });
  for (const i of items.slice(0, 10)) {
    const review = { type: 'button', text: { type: 'plain_text', text: 'Review' }, url: `${deskUrl}/#/review/${encodeURIComponent(i.ids[0])}`, action_id: `sm_review_${i.ids[0]}` };
    blocks.push({
      type: 'section',
      text: { type: 'mrkdwn', text: `*${mrkdwn(i.ids.join(' + '))} · ${mrkdwn(i.skill)}*\n${mrkdwn(i.summary)} _(${mrkdwn(i.roles.join(', '))})_` },
      ...(o.interactive ? {} : { accessory: review }),
    });
    if (o.interactive) {
      blocks.push({
        type: 'actions', block_id: `sm_group_${i.ids[0]}`,
        elements: [
          review,
          { type: 'button', style: 'primary', text: { type: 'plain_text', text: i.next ? `Approve ${i.next}` : 'Approve' }, action_id: 'sm_approve', value: i.ids.join(',') },
          { type: 'button', text: { type: 'plain_text', text: 'Decline' }, action_id: 'sm_decline', value: i.ids.join(',') },
        ],
      });
    }
  }
  if (items.length > 10) blocks.push({ type: 'context', elements: [{ type: 'mrkdwn', text: `${items.length - 10} more in the Desk.` }] });
  if (openBlanks.length) {
    const total = openBlanks.reduce((n, b) => n + b.count, 0);
    const names = openBlanks.flatMap(b => b.what).slice(0, 6);
    blocks.push({ type: 'divider' });
    blocks.push({
      type: 'section',
      text: { type: 'mrkdwn', text: `*${total} starter blank${total === 1 ? '' : 's'} still open · ${mrkdwn(openBlanks.map(b => b.skill).join(', '))}*\n${mrkdwn(list(names))}` },
      accessory: { type: 'button', text: { type: 'plain_text', text: 'Open Desk' }, url: deskUrl, action_id: 'sm_open_desk' },
    });
    blocks.push({ type: 'context', elements: openBlanks.map(b => ({ type: 'mrkdwn', text: `${mrkdwn(b.skill)}: ${b.filled}/${b.total} sections filled` })) });
  }
  return { headline, text, blocks, items, blanks };
}

export async function postDigest(webhook: string, digest: { text: string; blocks: unknown[] }) {
  const r = await fetch(webhook, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: digest.text, blocks: digest.blocks }) });
  if (!r.ok) throw new Error(`Chat webhook failed: ${r.status} ${await r.text()}`);
}
