/* Terminal styling for Skill Monster. Brand colours, pixel mascot, plain fallbacks. */
const tty = process.stdout.isTTY && !process.env.NO_COLOR && process.env.TERM !== 'dumb';
const rgb = (r: number, g: number, b: number) => (s: string) => (tty ? `\x1b[38;2;${r};${g};${b}m${s}\x1b[39m` : s);
const wrap = (o: string, c: string) => (s: string) => (tty ? `\x1b[${o}m${s}\x1b[${c}m` : s);

export const c = {
  monster: rgb(198, 244, 50),
  bite: rgb(255, 90, 54),
  warn: rgb(232, 177, 74),
  dim: rgb(138, 131, 117),
  hi: wrap('1', '22'),
  inv: (s: string) => (tty ? `\x1b[48;2;198;244;50m\x1b[38;2;22;20;15m ${s} \x1b[0m` : `[${s}]`),
};

export const ok = (s: string) => `${c.monster('✓')} ${s}`;
export const warn = (s: string) => `${c.warn('!')} ${s}`;
export const bad = (s: string) => `${c.bite('!')} ${c.bite(s)}`;
export const fail = (s: string) => `${c.bite('✗')} ${s}`;

// 12x12 pixel mascot. 0 empty, 1 monster, 2 ink. Same grid as the brand sheet.
const M = 1, I = 2;
export function grid(mood: 'hungry' | 'full' | 'chewing' | 'sick') {
  const g = Array.from({ length: 12 }, () => Array(12).fill(0));
  const r = (x: number, y: number, w: number, h: number, v: number) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) g[j][i] = v; };
  r(2, 0, 1, 2, M); r(3, 1, 1, 1, M); r(8, 1, 2, 1, M); r(1, 2, 10, 8, M); r(2, 10, 2, 2, M); r(8, 10, 2, 2, M);
  if (mood === 'hungry') { r(4, 3, 4, 3, I); r(5, 4, 1, 1, M); r(2, 7, 8, 2, I); r(3, 7, 1, 1, M); r(5, 7, 2, 1, M); r(8, 7, 1, 1, M); }
  if (mood === 'chewing') { r(4, 3, 4, 3, I); r(6, 4, 1, 1, M); r(2, 7, 8, 1, I); r(4, 8, 4, 1, I); r(3, 7, 1, 1, M); r(5, 7, 2, 1, M); r(8, 7, 1, 1, M); }
  if (mood === 'full') { r(5, 3, 2, 1, I); r(4, 4, 1, 1, I); r(7, 4, 1, 1, I); r(3, 8, 6, 1, I); r(2, 7, 1, 1, I); r(9, 7, 1, 1, I); }
  if (mood === 'sick') { r(4, 3, 1, 1, I); r(7, 3, 1, 1, I); r(5, 4, 2, 1, I); r(4, 5, 1, 1, I); r(7, 5, 1, 1, I); r(2, 8, 1, 1, I); r(3, 7, 2, 1, I); r(5, 8, 2, 1, I); r(7, 7, 2, 1, I); r(9, 8, 1, 1, I); }
  return g;
}

/** Renders the mascot with half blocks: 12x12 pixels in 12 columns x 6 rows. */
export function mascot(mood: 'hungry' | 'full' | 'chewing' | 'sick' = 'hungry'): string[] {
  const g = grid(mood);
  const col = (v: number) => (v === M ? '198;244;50' : '22;20;15');
  const lines: string[] = [];
  for (let y = 0; y < 12; y += 2) {
    let s = '';
    for (let x = 0; x < 12; x++) {
      const top = g[y][x], bot = g[y + 1][x];
      if (!tty) { const a = top === M, b = bot === M; s += a && b ? '█' : a ? '▀' : b ? '▄' : ' '; continue; }
      if (!top && !bot) s += ' ';
      else if (top && bot) s += `\x1b[38;2;${col(top)}m\x1b[48;2;${col(bot)}m▀\x1b[0m`;
      else if (top) s += `\x1b[38;2;${col(top)}m▀\x1b[0m`;
      else s += `\x1b[38;2;${col(bot)}m▄\x1b[0m`;
    }
    lines.push(s);
  }
  return lines;
}

export function banner(version: string, lines: string[] = [], mood: Parameters<typeof mascot>[0] = 'hungry') {
  const art = mascot(mood);
  const text = [c.inv(`SKILL MONSTER ${version}`), c.hi('Wrong answers have a natural predator.'), c.dim('Apache-2.0 · runs in your repo · nothing leaves the company'), ...lines];
  const out: string[] = [];
  for (let i = 0; i < Math.max(art.length, text.length); i++) out.push(`  ${art[i] ?? ' '.repeat(12)}   ${text[i] ?? ''}`);
  return '\n' + out.join('\n') + '\n';
}

export function table(rows: string[][], head?: string[]) {
  const all = head ? [head, ...rows] : rows;
  const strip = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, '');
  const w = all[0].map((_, i) => Math.max(...all.map(r => strip(r[i] ?? '').length)));
  const fmt = (r: string[]) => r.map((x, i) => x + ' '.repeat(w[i] - strip(x).length)).join('   ').trimEnd();
  return [...(head ? [c.dim(fmt(head))] : []), ...rows.map(fmt)].join('\n');
}

export function chew(label: string) {
  if (!tty) { process.stdout.write(`${label}…\n`); return () => {}; }
  const frames = ['▖', '▘', '▝', '▗']; let i = 0;
  const t = setInterval(() => process.stdout.write(`\r${c.monster(frames[i++ % 4])} ${label}… `), 120);
  return (done?: string) => { clearInterval(t); process.stdout.write(`\r\x1b[2K${done ? done + '\n' : ''}`); };
}
