import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadExtension, resolveExtension, EXTENSION_ENV, EXTENSION_PACKAGES } from '../src/core/extension.js';
import { Workspace, defaultConfig } from '../src/core/workspace.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-ext-'));
const extFile = path.join(dir, 'ext.mjs');
fs.writeFileSync(extFile, `export const extension = { name: 'test-ext', version: '9.9.9', commands: {
  hello: { help: 'hello   Say hello', async run(ctx) { console.log('hello from ' + ctx.workspace().config.org + ' ' + ctx.args.join(',')); } } } };\n`);

test('no paid edition installed: nothing loads and the core is unchanged', async () => {
  delete process.env[EXTENSION_ENV];
  assert.equal(resolveExtension([dir]), undefined);
  assert.equal(await loadExtension([dir]), undefined);
});

test('an installed extension adds its commands to the CLI', () => {
  const wsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-extws-'));
  new Workspace(wsDir, defaultConfig('Acme', 'priya')).saveConfig();
  const cli = path.resolve('src/cli/index.ts');
  const tsx = path.resolve('node_modules/.bin/tsx');
  const env = { ...process.env, [EXTENSION_ENV]: extFile, NO_COLOR: '1' };
  assert.match(execFileSync(tsx, [cli, 'hello', 'a', 'b'], { cwd: wsDir, env, encoding: 'utf8' }), /hello from Acme a,b/);
  assert.match(execFileSync(tsx, [cli, 'help'], { cwd: wsDir, env, encoding: 'utf8' }), /Paid edition \(test-ext 9\.9\.9\)[\s\S]*Say hello/);
  const plain = { ...process.env, NO_COLOR: '1' }; delete plain[EXTENSION_ENV];
  assert.match(execFileSync(tsx, [cli, 'help'], { cwd: wsDir, env: plain, encoding: 'utf8' }), /Paid edition \(not installed\)/);
});

test('the paid package is found under its GitHub Packages name and its older name', async () => {
  delete process.env[EXTENSION_ENV];
  for (const name of EXTENSION_PACKAGES) {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-extpkg-'));
    const pkg = path.join(ws, 'node_modules', ...name.split('/'));
    fs.mkdirSync(pkg, { recursive: true });
    fs.writeFileSync(path.join(pkg, 'package.json'), JSON.stringify({ name, version: '0.1.0', type: 'module', exports: { '.': './index.js' } }));
    fs.writeFileSync(path.join(pkg, 'index.js'), `export const extension = { name: ${JSON.stringify(name)}, version: '0.1.0', commands: {} };\n`);
    assert.equal(resolveExtension([ws]), path.join(pkg, 'index.js'));
    assert.equal((await loadExtension([ws]))?.name, name);
  }
});
