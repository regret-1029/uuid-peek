---
name: uuid-peek
description: Decode and health-check UUIDs locally (RFC 9562) — identify version v1–v8 and variant, extract embedded v1/v6/v7 timestamps as human time, recognize Nil/Max UUIDs, normalize uppercase/{braced}/urn:uuid:/compact forms, batch-check stdin or a file, and generate v4/v7 examples. Use when a user asks what version a UUID is, when a UUID was created, whether an id is valid, or wants to audit a list of ids. Supports --json and --check (exit 1 on any invalid input).
---

# uuid-peek

Zero-dependency Node (>= 18) CLI. No install, no network — safe for
production ids you shouldn't paste into a website.

## Usage

```bash
node bin/uuid-peek.js [--json] [--check] <uuid ...>
node bin/uuid-peek.js [--json] [--check] --file ids.txt
cat ids.txt | node bin/uuid-peek.js [--json] [--check]
node bin/uuid-peek.js --gen [v4|v7] [--count N] [--json]
```

- Default output: one block per input — `[v7]` / `[nil]` / `[max]` /
  `[invalid]` tag, version + variant, embedded timestamp (v1/v6/v7),
  clock-seq/node (v1/v6), normalization and other warnings; a summary line
  for batches.
- Accepts canonical, UPPERCASE, `{braced}`, `urn:uuid:…`, and 32-hex
  compact forms; each normalization is warned about.
- `--json` for machine-readable results (`canonical`, `compact`, `urn`,
  `version`, `variant`, `timestampMs`, `timestamp`, `warnings`, `error`).
- `--check` exits 1 if any input is invalid (without it, invalid inputs are
  reported but exit stays 0). Exit codes: 0 ok, 1 `--check` failure,
  2 usage/I/O error.
- Batch input (`--file` / stdin) is whitespace/comma/semicolon separated
  with `#` comments allowed.
- `--gen v7` mints sortable time-ordered ids; `--gen v4` random ones.

## Caveats to relay

Structural decoding only: a v7 timestamp is whatever the generator's clock
said, and a well-formed UUID proves nothing about who minted it. v2/v8
fields beyond version/variant are implementation-defined and not decoded.
