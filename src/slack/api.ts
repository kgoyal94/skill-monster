/**
 * A tiny Slack Web API client. Calls go only to slack.com, with the org's own bot token
 * from the environment. Nothing goes to Skill Monster.
 */
export type SlackCall = (method: string, body?: Record<string, unknown>) => Promise<any>;

export function slackApi(token: string, fetchImpl: typeof fetch = fetch, base = 'https://slack.com/api/'): SlackCall {
  return async (method, body = {}) => {
    const r = await fetchImpl(base + method, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(body),
    });
    if (r.status === 429) {
      const wait = Number(r.headers.get('retry-after') ?? 1);
      await new Promise(res => setTimeout(res, Math.min(30, wait) * 1000));
      return slackApi(token, fetchImpl, base)(method, body);
    }
    const data = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` })) as any;
    if (!data.ok) throw new Error(`Slack ${method}: ${data.error ?? 'failed'}${data.response_metadata?.messages ? ` (${data.response_metadata.messages.join('; ')})` : ''}`);
    return data;
  };
}
