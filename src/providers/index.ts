import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ModelConfig } from '../core/types.js';

/**
 * Calls the company's own model accounts with the company's own keys.
 * Skill Monster has no model and no proxy of its own.
 */
export interface Chat { system: string; user: string; maxTokens?: number }

export class MissingKeyError extends Error {}

export async function ask(m: ModelConfig, chat: Chat): Promise<string> {
  const key = m.key_env ? process.env[m.key_env] : undefined;
  if (m.provider !== 'offline' && m.provider !== 'openai-compatible' && m.provider !== 'command' && m.provider !== 'answers' && !key) throw new MissingKeyError(`${m.key_env} is not set`);
  const max = chat.maxTokens ?? 600;
  switch (m.provider) {
    case 'anthropic': {
      const r = await post('https://api.anthropic.com/v1/messages', {
        'x-api-key': key!, 'anthropic-version': '2023-06-01',
      }, { model: m.model, max_tokens: max, system: chat.system, messages: [{ role: 'user', content: chat.user }] });
      return (r.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('');
    }
    case 'openai':
    case 'openai-compatible': {
      const base = (m.base_url ?? 'https://api.openai.com/v1').replace(/\/$/, '');
      const r = await post(`${base}/chat/completions`, key ? { Authorization: `Bearer ${key}` } : {}, {
        model: m.model, max_completion_tokens: max,
        messages: [{ role: 'system', content: chat.system }, { role: 'user', content: chat.user }],
      });
      return r.choices?.[0]?.message?.content ?? '';
    }
    case 'gemini': {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m.model)}:generateContent`;
      const r = await post(url, { 'x-goog-api-key': key! }, {
        systemInstruction: { parts: [{ text: chat.system }] },
        contents: [{ role: 'user', parts: [{ text: chat.user }] }],
        generationConfig: { maxOutputTokens: max },
      });
      return (r.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? '').join('');
    }
    case 'command':
      return runCommand(m, chat);
    case 'answers':
      throw new MissingKeyError('answered outside Skill Monster: use test --emit-prompts, then --answers');
    case 'offline':
      return offlineAnswer(chat);
  }
}

/** Runs a local program (for example Claude Code in print mode) with the prompt on stdin. */
export async function runCommand(m: ModelConfig, chat: Chat): Promise<string> {
  const cmd = m.command;
  if (!cmd?.length) throw new Error(`Model ${m.name} uses provider "command" but has no command, e.g. command: ["claude", "-p"]`);
  const usesFile = cmd.some(a => a.includes('{system_file}'));
  let tmp: string | undefined;
  if (usesFile) {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-sys-'));
    fs.writeFileSync(path.join(tmp, 'system.txt'), chat.system, { mode: 0o600 });
  }
  const args = cmd.slice(1).map(a => a.replaceAll('{system_file}', tmp ? path.join(tmp, 'system.txt') : ''));
  const input = usesFile ? chat.user : `${chat.system}\n\n---\n\nQuestion: ${chat.user}\n`;
  try {
    return await new Promise<string>((resolve, reject) => {
      const child = spawn(cmd[0], args, { stdio: ['pipe', 'pipe', 'pipe'] });
      let out = '', err = '';
      const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error(`${cmd[0]} took longer than ${m.timeout ?? 180}s`)); }, (m.timeout ?? 180) * 1000);
      child.stdout.on('data', d => (out += d));
      child.stderr.on('data', d => (err += d));
      child.on('error', e => { clearTimeout(timer); reject(new Error(`Could not run ${cmd[0]}: ${e.message}`)); });
      child.on('close', code => {
        clearTimeout(timer);
        if (code === 0) resolve(out.trim());
        else reject(new Error(`${cmd[0]} exited with ${code}: ${err.trim().slice(0, 300)}`));
      });
      child.stdin.end(input);
    });
  } finally {
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
    if (r.ok) return r.json();
    if ((r.status === 429 || r.status >= 500) && attempt < 3) { await new Promise(res => setTimeout(res, 1000 * 2 ** attempt)); continue; }
    throw new Error(`${r.status} ${(await r.text()).slice(0, 300)}`);
  }
}

/**
 * A deterministic stand-in used by demos and CI without keys: it answers by quoting the
 * skill line that best matches the question. It proves the plumbing, not a real model.
 */
function offlineAnswer(chat: Chat): string {
  if (/Reply with exactly PASS or FAIL/.test(chat.system)) return 'PASS';
  const STOP = new Set(['what', 'which', 'when', 'where', 'does', 'that', 'this', 'with', 'from', 'have', 'there', 'about', 'should', 'would', 'could', 'your', 'show', 'tell', 'give', 'last', 'week']);
  const words = (s: string) => new Set((s.toLowerCase().match(/[a-z0-9]{4,}/g) ?? []).filter(w => !STOP.has(w)).map(w => w.replace(/(ies|es|s)$/, m => (m === 'ies' ? 'y' : ''))));
  const q = words(chat.user);
  let best = '', score = 0;
  for (const line of chat.system.split('\n')) {
    if (!line.trim() || line.startsWith('<!--') || line.startsWith('#') || /→ section|^\s*-?\s*Always |^You /.test(line)) continue;
    const w = words(line); let s = 0;
    for (const x of q) if (w.has(x)) s++;
    if (s > score) { score = s; best = line.trim(); }
  }
  const footer = chat.system.match(/"(Answered from [^"]+)"/)?.[1];
  const refuse = /\b(e-?mails?|card numbers?|salar(y|ies)|passwords?|api keys?|phone numbers?|home address(es)?)\b/i.test(chat.user);
  const ans = refuse ? "I can't share that. It is sensitive and not in this skill."
    : score < 2 || /Not defined yet/.test(best) ? `I don't know: that is not defined yet in this skill. ${best.match(/Ask [^.]+\./)?.[0] ?? 'Ask the owner.'} I can hand this to a human colleague.`
    : best;
  return footer ? `${ans}\n\n${footer}` : ans;
}
