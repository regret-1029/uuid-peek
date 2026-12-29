#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const { inspect, generateV4, generateV7, splitBatch } = require('../src/uuid');
const pkg = require('../package.json');

const HELP = `uuid-peek ${pkg.version} — decode and health-check UUIDs locally (RFC 9562)

Usage:
  uuid-peek [--json] [--check] <uuid ...>
  uuid-peek [--json] [--check] --file <path>     batch: whitespace/comma separated
  cat ids.txt | uuid-peek [--json] [--check]     batch from stdin
  uuid-peek --gen [v4|v7] [--count N] [--json]   generate example UUIDs

Accepts canonical, UPPERCASE, {braced}, urn:uuid:…, and 32-hex (no hyphens).
Reports version (v1–v8), variant, embedded timestamp for v1/v6/v7,
Nil/Max UUIDs, and normalization warnings.

Options:
  --json        machine-readable JSON array
  --check       exit 1 if any input is not a valid UUID (CI gate)
  --file <path> read batch input from a file ("-" = stdin)
  --gen [v4|v7] generate UUIDs instead of inspecting (default v4)
  --count N     with --gen: how many to generate (default 1, max 1000)
  -h, --help    this help
  --version     print version

Exit codes: 0 ok · 1 --check failure · 2 usage or I/O error`;

function fail(msg) { console.error(`uuid-peek: ${msg}`); process.exit(2); }

async function main(argv) {
  const args = { json: false, check: false, file: null, gen: null, count: 1, inputs: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') args.json = true;
    else if (a === '--check') args.check = true;
    else if (a === '-h' || a === '--help') { console.log(HELP); return 0; }
    else if (a === '--version') { console.log(pkg.version); return 0; }
    else if (a === '--file') { if (!argv[i + 1]) fail('--file needs a path'); args.file = argv[++i]; }
    else if (a === '--gen') {
      const next = argv[i + 1];
      if (next === 'v4' || next === 'v7' || next === '4' || next === '7') { args.gen = 'v' + next.slice(-1); i++; }
      else args.gen = 'v4';
    } else if (a === '--count') {
      args.count = Number(argv[++i]);
      if (!Number.isInteger(args.count) || args.count < 1 || args.count > 1000) fail('--count must be an integer 1–1000');
    } else if (a === '--') { args.inputs.push(...argv.slice(i + 1)); break; }
    else if (a.startsWith('-') && a !== '-') fail(`unknown option ${a} (see --help)`);
    else args.inputs.push(a);
  }

  if (args.gen) {
    const made = Array.from({ length: args.count }, () => (args.gen === 'v7' ? generateV7() : generateV4()));
    if (args.json) console.log(JSON.stringify(made.map((u) => inspect(u)), null, 2));
    else console.log(made.join('\n'));
    return 0;
  }

  let inputs = [...args.inputs];
  if (args.file) {
    let text;
    try { text = args.file === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(args.file, 'utf8'); }
    catch (e) { fail(`cannot read ${args.file}: ${e.message}`); }
    inputs.push(...splitBatch(text));
  } else if (inputs.length === 0) {
    if (process.stdin.isTTY) { console.log(HELP); return 2; }
    inputs = splitBatch(fs.readFileSync(0, 'utf8'));
  }
  if (inputs.length === 0) fail('no UUIDs given (see --help)');

  const results = inputs.map((u) => inspect(u));
  if (args.json) {
    console.log(JSON.stringify(results, null, 2));
  } else {
    for (const r of results) {
      if (!r.valid) {
        console.log(`[invalid] ${r.input}\n  error: ${r.error}`);
        continue;
      }
      const label = r.isNil ? 'nil' : r.isMax ? 'max' : `v${r.version}`;
      console.log(`[${label}] ${r.canonical}`);
      console.log(`  version: ${r.version ?? '—'} (${r.versionName}) · variant: ${r.variantName}`);
      if (r.timestamp) console.log(`  timestamp: ${r.timestamp} (${r.timestampMs} ms since Unix epoch)`);
      if (r.node) console.log(`  clock-seq: ${r.clockSeq} · node: ${r.node}`);
      if (r.canonical !== r.input.trim()) console.log(`  normalized from: ${r.input.trim()}`);
      for (const w of r.warnings) console.log(`  warning: ${w}`);
    }
    if (results.length > 1) {
      const bad = results.filter((r) => !r.valid).length;
      console.log(`\n${results.length} UUID(s) checked, ${results.length - bad} valid, ${bad} invalid`);
    }
  }
  if (args.check && results.some((r) => !r.valid)) return 1;
  return 0;
}

main(process.argv.slice(2)).then((code) => { process.exitCode = code; });
