'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const BIN = path.join(__dirname, '..', 'bin', 'uuid-peek.js');
const V7 = '017f22e2-79b0-7cc3-98c4-dc0c0c07398f';
const run = (args, input) => spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8', input });

test('CLI: single v7 shows version and human timestamp', () => {
  const r = run([V7]);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /\[v7\]/);
  assert.match(r.stdout, /2022-02-22T19:22:22\.000Z/);
});

test('CLI: --json is parseable with canonical fields', () => {
  const r = run(['--json', V7.toUpperCase()]);
  const [o] = JSON.parse(r.stdout);
  assert.equal(o.canonical, V7);
  assert.equal(o.version, 7);
  assert.equal(o.timestampMs, 1645557742000);
});

test('CLI: --check exits 1 on invalid, 0 on all-valid', () => {
  assert.equal(run(['--check', V7, 'nope']).status, 1);
  assert.equal(run(['--check', V7]).status, 0);
  assert.equal(run([V7, 'nope']).status, 0); // report-only without --check
});

test('CLI: stdin batch', () => {
  const r = run(['--check'], `${V7}\n00000000-0000-0000-0000-000000000000\n`);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /2 UUID\(s\) checked, 2 valid, 0 invalid/);
  assert.match(r.stdout, /\[nil\]/);
});

test('CLI: --file batch and missing file exit 2', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'uuid-peek-'));
  const f = path.join(tmp, 'ids.txt');
  fs.writeFileSync(f, `${V7}, not-a-uuid\n`);
  const r = run(['--check', '--file', f]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /\[invalid\] not-a-uuid/);
  assert.equal(run(['--file', path.join(tmp, 'missing.txt')]).status, 2);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('CLI: --gen v7 --count and --gen v4', () => {
  const out = execFileSync(process.execPath, [BIN, '--gen', 'v7', '--count', '3'], { encoding: 'utf8' })
    .trim().split('\n');
  assert.equal(out.length, 3);
  for (const u of out) assert.match(u, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.match(run(['--gen', 'v4']).stdout.trim(),
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(run(['--gen', 'v7', '--count', '0']).status, 2);
});

test('CLI: --help / --version / unknown option', () => {
  assert.match(run(['--help']).stdout, /Usage:/);
  assert.match(run(['--version']).stdout, /^\d+\.\d+\.\d+/);
  assert.equal(run(['--bogus']).status, 2);
});
