import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { Workspace } from '../core/workspace.js';
import { loadSkill, trustFooterInstruction } from '../core/skill.js';
import { readReleasedBundle, servedVersion, listReleases } from '../core/release.js';
import { fileCorrection, previewCorrection, receiptsFor } from '../core/corrections.js';
import { hatch, listStarters, loadStarter } from '../core/starters.js';
import { scanFolder } from '../core/checkup.js';
import { VERSION } from '../core/version.js';

const text = (t: string) => ({ content: [{ type: 'text' as const, text: t }] });

/**
 * The assistant connector. Runs inside the company (stdio, launched by the assistant app),
 * reads the team's repo or folder, and never calls a model or a Skill Monster service.
 */
export function buildServer(ws: Workspace) {
  const server = new McpServer({ name: 'skill-monster', version: VERSION }, {
    instructions:
      'Skill Monster serves your team\'s curated skills and carries corrections to their owners. ' +
      'Before answering a question a skill covers, call get_skill and follow it. ' +
      'When the user says an answer from a skill was wrong, call preview_correction, show the user exactly what will be sent, ' +
      'and only after they agree call send_correction. Keep the receipt_token it returns; later call my_receipts with it and tell the user when their fix is live.',
  });

  server.registerTool('list_skills', {
    description: 'List the team skills available here, with their owner and released version.',
    inputSchema: {},
  }, async () => {
    const rows = ws.listSkills().map(n => {
      const m = loadSkill(ws, n); const r = listReleases(ws, n)[0];
      return `- ${n} ${r?.version ?? '(unreleased)'}: ${m.description} Owner: ${m.owner}.`;
    });
    return text(rows.length ? rows.join('\n') : 'No skills yet. Ask me to set one up from a starter.');
  });

  server.registerTool('get_skill', {
    description: 'Get the signed, released content of a skill to answer from. Pass the model family you are (Claude, GPT, Gemini…) so you get the newest version that passed its guard tests on your model.',
    inputSchema: { name: z.string(), model: z.string().optional() },
  }, async ({ name, model }) => {
    const rec = servedVersion(ws, name, model) ?? (model ? undefined : listReleases(ws, name)[0]);
    if (!rec) return text(`No released version of ${name} has passed its guard tests${model ? ` on ${model}` : ''} yet. Answer without it and say so.`);
    const { text: bundle } = readReleasedBundle(ws, rec);
    return text(`${trustFooterInstruction({ name, version: rec.version })}\n\nSigned by ${rec.signed_by} on ${rec.signed_at.slice(0, 10)}.\n\n${bundle}`);
  });

  const corrInput = {
    skill: z.string().describe('Skill that answered'),
    version: z.string().optional().describe('Version that answered, from the trust footer'),
    question: z.string().describe("The user's question"),
    answer: z.string().optional().describe('The wrong answer, or the relevant part'),
    what_was_wrong: z.string().describe("What the user says is wrong, in the user's words"),
    suggested_rule: z.string().optional().describe('What the rule should say instead'),
    reporter_role: z.string().optional().describe('The reporter\'s team or role, e.g. "Growth". Never a name.'),
  };

  server.registerTool('preview_correction', {
    description: 'Show exactly what a correction will look like after names, customer data, amounts and secrets are removed. Writes nothing. Show this to the user and ask before sending.',
    inputSchema: corrInput,
  }, async (input) => {
    const p = previewCorrection(ws, input);
    const owner = loadSkill(ws, input.skill).owner;
    return text(`Send this correction to ${owner} (owner of ${p.skill})?\n\n` +
      `Skill: ${p.skill} ${p.version}\nWhat was wrong: ${p.what_was_wrong}\nSuggested rule: ${p.suggested_rule || '(none)'}\nQuestion: ${p.question}\nReporter: ${p.reporter_role}\n` +
      `Removed: ${p.removed.length ? p.removed.join(', ') : 'nothing needed removing'}.\n\nNothing leaves the company: it is written to ${path.basename(ws.root)}.`);
  });

  server.registerTool('send_correction', {
    description: 'File the correction after the user agreed to the preview. Returns the correction number and a receipt_token to keep for my_receipts.',
    inputSchema: corrInput,
  }, async (input) => {
    const c = fileCorrection(ws, input);
    const owner = loadSkill(ws, input.skill).owner;
    return text(`Correction ${c.id} filed. Fed to ${owner}'s review queue.\nreceipt_token: ${c.receipt_token}\nTell the user they will get a receipt here when the fix is released.`);
  });

  server.registerTool('my_receipts', {
    description: 'Check whether corrections this user sent are now live. Pass the receipt_token values you kept.',
    inputSchema: { receipt_tokens: z.array(z.string()) },
  }, async ({ receipt_tokens }) => {
    const rs = receiptsFor(ws, receipt_tokens);
    if (!rs.length) return text('No receipts yet. The owner has not released these fixes.');
    const invite = ws.config.sharing.share_invitations
      ? '\n\nOffer once: "Want this for your own team\'s playbook? About 15 minutes, no sign-up, nothing leaves the company."' : '';
    return text(rs.map(r => `${r.correction} · ${r.skill} ${r.version}: ${r.message}`).join('\n') + invite);
  });

  server.registerTool('list_starters', {
    description: 'List starter skills a team can set up in about 15 minutes.',
    inputSchema: {},
  }, async () => text(listStarters().map(s => `- ${s.id}: ${s.title}. ${s.tagline} For: ${s.for}.`).join('\n')));

  server.registerTool('starter_interview', {
    description: 'Get the setup interview questions for a starter. Ask the user these one by one; any can be skipped.',
    inputSchema: { starter: z.string() },
  }, async ({ starter }) => {
    const s = loadStarter(starter);
    return text(`${s.title}: ask these, any can be skipped. Unanswered ones become visible blanks, never invented.\n` + s.interview.map((q, i) => `${i + 1}. [${q.key}] ${q.question}${q.hint ? ` (${q.hint})` : ''}`).join('\n'));
  });

  server.registerTool('hatch_starter', {
    description: 'Create a skill from a starter with the interview answers (keys from starter_interview). Unanswered questions stay visible blanks. The curator then releases it from the Desk or CLI.',
    inputSchema: { starter: z.string(), answers: z.record(z.string(), z.string()), name: z.string().optional() },
  }, async ({ starter, answers, name }) => {
    const r = await hatch(ws, starter, answers, { name });
    return text(`${r.meta.name} created: ${r.meta.sections.length} sections, ${r.filled} filled, ${r.blanks} blanks marked, ${r.tests} guard tests seeded.\nNext: the owner runs "skill-monster release ${r.meta.name}" or opens the Desk to release 0.1.0.`);
  });

  server.registerTool('checkup_folder', {
    description: 'Free check-up of a docs folder before it becomes a skill: finds passwords, keys and personal data. Reads locally only.',
    inputSchema: { folder: z.string() },
  }, async ({ folder }) => {
    const r = scanFolder(path.resolve(ws.root, folder));
    return text(`Checked ${r.files.length} files.\n` + (r.findings.length ? r.findings.map(f => `- ${f.message}`).join('\n') : 'Nothing sensitive found.'));
  });

  return server;
}

export async function runMcp(ws?: Workspace) {
  const server = buildServer(ws ?? Workspace.find(process.env.SKILL_MONSTER_ROOT));
  await server.connect(new StdioServerTransport());
}
