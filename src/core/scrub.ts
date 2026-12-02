/**
 * Removes names, contact details, customer data, money amounts and secrets from free text
 * before it is written anywhere. Runs locally; nothing is sent to a service.
 */
export interface ScrubResult { text: string; removed: string[] }

const SECRET_PATTERNS: [RegExp, string][] = [
  [/\b(?:sk|pk|rk)-[A-Za-z0-9_\-]{16,}\b/g, 'API key'],
  [/\bsk-ant-[A-Za-z0-9_\-]{16,}\b/g, 'API key'],
  [/\bAKIA[0-9A-Z]{16}\b/g, 'AWS key'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}\b/g, 'GitHub token'],
  [/\bxox[abposr]-[A-Za-z0-9-]{10,}\b/g, 'Slack token'],
  [/\bAIza[0-9A-Za-z_\-]{30,}\b/g, 'Google key'],
  [/\b(?:secret|ntn)_[A-Za-z0-9]{30,}\b/g, 'Notion token'],
  [/\bATATT[A-Za-z0-9_\-=]{30,}\b/g, 'Atlassian token'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, 'private key'],
  [/\b(?:password|passwd|pwd|token|api[_-]?key|secret)\s*[:=]\s*\S+/gi, 'password-like value'],
];

const PII_PATTERNS: [RegExp, string][] = [
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, 'email address'],
  [/(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g, 'phone number'],
  [/\b\d{3}-\d{2}-\d{4}\b/g, 'ID number'],
  [/\b(?:\d[ -]?){13,19}\b/g, 'card or account number'],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, 'IP address'],
];

const MONEY = /(?:[$€£¥]\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:[kKmMbB]n?|million|billion)\b)?)|(?:\b\d[\d,]*(?:\.\d+)?\s?(?:USD|EUR|GBP|dollars|euros)\b)/g;
const BIG_COUNT = /(?<![\d,.])\d[\d,]*\d(?=\s+(?:refunds?|customers?|accounts?|users?|orders?|invoices?|workspaces?|people|employees|deals?))/gi;

export function scrub(text: string, opts: { names?: string[]; extra?: string[] } = {}): ScrubResult {
  const removed = new Set<string>();
  let t = text ?? '';
  const rep = (re: RegExp, label: string, token: string) => {
    t = t.replace(re, () => { removed.add(label); return token; });
  };
  for (const [re, label] of SECRET_PATTERNS) rep(re, label, `[${label} removed]`);
  for (const [re, label] of PII_PATTERNS) rep(re, label, `[${label} removed]`);
  rep(MONEY, 'dollar amounts', '[amount]');
  rep(BIG_COUNT, 'counts', '[n]');
  for (const n of opts.names ?? []) {
    if (!n.trim()) continue;
    rep(new RegExp(`\\b${escapeRe(n.trim())}\\b`, 'gi'), 'names', '[name]');
  }
  for (const p of opts.extra ?? []) rep(new RegExp(p, 'g'), 'custom pattern', '[removed]');
  return { text: t, removed: [...removed] };
}

/** Findings for the release check-up. Secrets block a release; personal data blocks too. */
export function findSensitive(text: string) {
  const found: { kind: string; sample: string; severity: 'block' | 'warn' }[] = [];
  for (const [re, label] of SECRET_PATTERNS) for (const m of text.matchAll(re)) found.push({ kind: label, sample: mask(m[0]), severity: 'block' });
  for (const [re, label] of PII_PATTERNS.slice(0, 4)) for (const m of text.matchAll(re)) {
    if (label === 'email address' && /@(example\.(com|org)|acme\.(com|internal))$/i.test(m[0])) continue;
    found.push({ kind: label, sample: mask(m[0]), severity: 'block' });
  }
  return found;
}

/** Money amounts and counts of customers, accounts and the like. Warnings only: a KB may quote a real fee on purpose. */
export function findFigures(text: string) {
  const out: string[] = [];
  if (text.match(MONEY)) out.push('money amount');
  if (text.match(BIG_COUNT)) out.push('count');
  return out;
}

const mask = (s: string) => (s.length <= 8 ? '****' : s.slice(0, 4) + '…' + '*'.repeat(4));
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
