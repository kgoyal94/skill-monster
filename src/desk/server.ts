import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Workspace } from '../core/workspace.js';
import { findBlanks, loadSkill, loadTests } from '../core/skill.js';
import { listReleases, release, verifyRelease, BlockedError } from '../core/release.js';
import { approve, clusters, decline, getCorrection, listCorrections, saveCorrection, vote } from '../core/corrections.js';
import { checkSkill } from '../core/checkup.js';
import { buildDigest } from '../core/digest.js';
import { openStore } from '../stores/index.js';

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

function uiDir() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  for (const c of [path.resolve(here, '../../desk-ui'), path.resolve(here, '../../../desk-ui')]) if (fs.existsSync(c)) return c;
  throw new Error('desk-ui folder not found');
}

/**
 * The Desk: the curator's home. A small web app served from this machine (rung 0) or a
 * company server behind company sign-in (rung 2). It reads and writes the workspace only.
 */
export function deskHandler(ws: Workspace, opts: { user?: (req: http.IncomingMessage) => string | undefined } = {}) {
  const ui = uiDir();
  const who = (req: http.IncomingMessage) => opts.user?.(req) ?? (req.headers['x-forwarded-user'] as string | undefined) ?? ws.config.curator;

  const routes: [string, RegExp, (m: RegExpMatchArray, body: any, req: http.IncomingMessage) => Promise<unknown> | unknown][] = [
    ['GET', /^\/api\/state$/, async (_m, _b, req) => {
      const skills = [];
      for (const n of ws.listSkills()) {
        const meta = loadSkill(ws, n); const rel = listReleases(ws, n)[0];
        let blanks: number | null = null, filled: number | null = null;
        try { const b = findBlanks(await openStore(ws).readSections(meta)); blanks = b.length; filled = meta.sections.length - new Set(b.map(x => x.section)).size; } catch { /* store unreachable */ }
        skills.push({ name: n, title: meta.title, owner: meta.owner, version: meta.version, released: rel?.version ?? null, works_on: rel?.works_on ?? {}, starter: meta.starter ?? null, sections: meta.sections.length, blanks, filled, tests: loadTests(ws, n).length });
      }
      const open = listCorrections(ws, 'open');
      const releases = ws.listSkills().reduce((n, s) => n + listReleases(ws, s).length, 0);
      return { org: ws.config.org, rung: ws.config.rung, curator: ws.config.curator, user: who(req), store: openStore(ws).describe(), models: ws.config.models.map(m => ({ name: m.name, provider: m.provider, model: m.model, key_set: m.provider === 'offline' || !!(m.key_env && process.env[m.key_env]) })), audience: ws.config.audience ?? {}, sharing: ws.config.sharing, skills, open: open.length, releases };
    }],
    ['GET', /^\/api\/inbox$/, () => {
      const groups = clusters(listCorrections(ws, 'open'));
      return { groups, resolved: listCorrections(ws).filter(c => c.status === 'approved' || c.status === 'declined').slice(0, 50), snoozed: listCorrections(ws, 'snoozed') };
    }],
    ['GET', /^\/api\/corrections\/(COR-\d+)$/, async (m) => {
      const c = getCorrection(ws, m[1]);
      const meta = loadSkill(ws, c.skill);
      const sections = await openStore(ws).readSections(meta);
      const similar = clusters(listCorrections(ws, 'open')).find(g => g.some(x => x.id === c.id)) ?? [c];
      return { correction: c, similar, skill: meta, sections, tests: loadTests(ws, c.skill) };
    }],
    ['GET', /^\/api\/skills\/([\w-]+)$/, async (m) => {
      const meta = loadSkill(ws, m[1]);
      const sections = await openStore(ws).readSections(meta);
      const rels = listReleases(ws, m[1]).map(r => ({ ...r, verified: verifyRelease(ws, r.skill, r.version) }));
      return { meta, sections, blanks: findBlanks(sections), tests: loadTests(ws, m[1]), releases: rels, checkup: await checkSkill(ws, m[1]) };
    }],
    ['POST', /^\/api\/approve$/, async (_m, b, req) => {
      const out = await approve(ws, { ids: b.ids, section: b.section, old_text: b.old_text, new_text: b.new_text, test: b.test, curator: who(req), offline: !!b.offline });
      return { record: out.record, results: out.results.map(r => ({ ...r, outcomes: r.outcomes.map(o => ({ id: o.id, pass: o.pass, reason: o.reason })) })), receipts: out.receipts };
    }],
    ['POST', /^\/api\/release$/, async (_m, b, req) => {
      const out = await release(ws, b.skill, { version: b.version, signedBy: who(req), offline: !!b.offline, changelog: b.changelog });
      return { record: out.record, results: out.results };
    }],
    ['POST', /^\/api\/decline$/, (_m, b, req) => decline(ws, b.id, who(req), b.note || 'Declined')],
    ['POST', /^\/api\/snooze$/, (_m, b) => { const c = getCorrection(ws, b.id); c.status = b.undo ? 'open' : 'snoozed'; saveCorrection(ws, c); return c; }],
    ['POST', /^\/api\/vote$/, (_m, b) => vote(ws, b.id, b.role, b.vote, b.note)],
    ['POST', /^\/api\/settings$/, (_m, b) => {
      if (b.sharing) ws.config.sharing = { ...ws.config.sharing, ...pick(b.sharing, ['monthly_count', 'share_invitations']) };
      ws.saveConfig();
      return { sharing: ws.config.sharing };
    }],
    ['GET', /^\/api\/digest$/, () => buildDigest(ws)],
  ];

  return async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://desk');
    // Block DNS-rebinding: on a laptop, only answer to localhost names.
    const host = String(req.headers.host ?? '').replace(/:\d+$/, '');
    if (!process.env.SKILL_MONSTER_DESK_HOST && !['localhost', '127.0.0.1', '[::1]'].includes(host)) return send(res, 421, { error: 'Unknown host' });
    try {
      if (url.pathname.startsWith('/api/')) {
        if (req.method === 'POST') {
          // Same-origin only: a page on another site can't approve releases through your browser.
          if (req.headers['x-skill-monster'] !== '1') return send(res, 403, { error: 'Missing header' });
          const origin = req.headers.origin;
          if (origin && new URL(origin).host !== req.headers.host) return send(res, 403, { error: 'Cross-site request refused' });
        }
        for (const [method, re, fn] of routes) {
          const m = url.pathname.match(re);
          if (m && req.method === method) {
            const body = method === 'POST' ? await readBody(req) : undefined;
            return send(res, 200, await fn(m, body, req));
          }
        }
        return send(res, 404, { error: 'Not found' });
      }
      const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
      const f = path.join(ui, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
      if (!f.startsWith(ui + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return sendFile(res, path.join(ui, 'index.html'));
      return sendFile(res, f);
    } catch (e) {
      if (e instanceof BlockedError) return send(res, 422, { error: 'Blocked by check-up', findings: e.findings });
      return send(res, 400, { error: (e as Error).message });
    }
  };
}

export function startDesk(ws: Workspace, port = 4747, host = process.env.SKILL_MONSTER_DESK_HOST ?? '127.0.0.1') {
  const server = http.createServer(deskHandler(ws));
  return new Promise<http.Server>((resolve, reject) => { server.once('error', reject); server.listen(port, host, () => resolve(server)); });
}

const pick = (o: any, keys: string[]) => Object.fromEntries(keys.filter(k => k in o).map(k => [k, !!o[k]]));
function send(res: http.ServerResponse, code: number, data: unknown) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(data));
}
function sendFile(res: http.ServerResponse, f: string) {
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] ?? 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" });
  fs.createReadStream(f).pipe(res);
}
async function readBody(req: http.IncomingMessage) {
  let s = '';
  for await (const ch of req) { s += ch; if (s.length > 1_000_000) throw new Error('Request too large'); }
  return s ? JSON.parse(s) : {};
}
