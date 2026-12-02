/**
 * Slack Socket Mode: the app dials out to Slack over a WebSocket, so it needs no public URL,
 * no inbound firewall rule and no signing-secret endpoint. Uses Node's built-in WebSocket.
 */
import type { Handled } from './app.js';

export interface SocketLike {
  addEventListener(type: 'open' | 'message' | 'close' | 'error', fn: (ev: any) => void): void;
  send(data: string): void;
  close(): void;
}
export type SocketFactory = (url: string) => SocketLike;

export interface SocketModeOptions {
  appToken: string;
  handle: (type: string, payload: any) => Promise<Handled>;
  fetchImpl?: typeof fetch;
  socket?: SocketFactory;
  log?: (m: string) => void;
  /** Stop reconnecting when this signal aborts. */
  signal?: AbortSignal;
}

export async function openConnection(appToken: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const r = await fetchImpl('https://slack.com/api/apps.connections.open', { method: 'POST', headers: { Authorization: `Bearer ${appToken}`, 'Content-Type': 'application/x-www-form-urlencoded' } });
  const d = await r.json() as any;
  if (!d.ok) throw new Error(`Slack apps.connections.open: ${d.error ?? r.status}. Check SLACK_APP_TOKEN (xapp-…, with connections:write).`);
  return d.url;
}

/** Handles one Socket Mode frame: acks envelopes (with the handler's payload), then runs slower work. */
export async function onFrame(raw: string, sock: SocketLike, handle: SocketModeOptions['handle'], log: (m: string) => void): Promise<'reconnect' | void> {
  let msg: any;
  try { msg = JSON.parse(raw); } catch { return; }
  if (msg.type === 'hello') { log('Connected to Slack.'); return; }
  if (msg.type === 'disconnect') return 'reconnect';
  if (!msg.envelope_id) return;
  let h: Handled = {};
  try { h = await handle(msg.type, msg.payload); }
  catch (e) { log(`Couldn't handle ${msg.type}: ${(e as Error).message}`); }
  sock.send(JSON.stringify(h.ack === undefined ? { envelope_id: msg.envelope_id } : { envelope_id: msg.envelope_id, payload: h.ack }));
  if (h.after) h.after().catch(e => log(`After ${msg.type}: ${(e as Error).message}`));
}

export async function runSocketMode(o: SocketModeOptions): Promise<void> {
  const log = o.log ?? (() => {});
  const make: SocketFactory = o.socket ?? (url => {
    const WS = (globalThis as any).WebSocket;
    if (!WS) throw new Error('Socket Mode needs Node 22 or newer (it uses the built-in WebSocket).');
    return new WS(url);
  });
  let backoff = 1;
  while (!o.signal?.aborted) {
    try {
      const url = await openConnection(o.appToken, o.fetchImpl);
      await new Promise<void>((resolve) => {
        const sock = make(url);
        let done = false;
        const finish = () => { if (!done) { done = true; resolve(); } };
        sock.addEventListener('open', () => { backoff = 1; });
        sock.addEventListener('message', (ev: any) => {
          onFrame(String(ev.data), sock, o.handle, log).then(r => { if (r === 'reconnect') { log('Slack asked to reconnect.'); try { sock.close(); } catch { /* closed */ } finish(); } });
        });
        sock.addEventListener('close', finish);
        sock.addEventListener('error', () => { log('Connection to Slack dropped.'); finish(); });
        o.signal?.addEventListener('abort', () => { try { sock.close(); } catch { /* closed */ } finish(); });
      });
    } catch (e) {
      log((e as Error).message);
      if (/invalid_auth|not_authed|Node 22/.test((e as Error).message)) throw e;
    }
    if (o.signal?.aborted) break;
    await new Promise(r => setTimeout(r, backoff * 1000));
    backoff = Math.min(60, backoff * 2);
  }
}
