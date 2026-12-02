// Writes dist/build.json so "skill-monster --version" tells two builds of one version apart.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
let commit;
try { commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { /* not a git checkout */ }
fs.writeFileSync('dist/build.json', JSON.stringify({ commit, built_at: new Date().toISOString() }) + '\n');
