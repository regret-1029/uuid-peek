# uuid-peek

**What is this UUID, really?** A zero-dependency Node CLI (Node ≥ 18) that
decodes and health-checks UUIDs locally, per
[RFC 9562](https://www.rfc-editor.org/rfc/rfc9562).

A UUID in a log line or a database dump hides a lot: which version generated
it, whether a v1/v6/v7 timestamp is embedded (and when that row was really
created), whether it's the Nil or Max sentinel, and whether that
`{UPPERCASE-BRACED}` thing from Windows is the same id as the lowercase one
in your API. Pasting ids into a random website to find out is slow and, for
production ids, a bad habit. uuid-peek answers offline, in batch, with a CI
gate mode.

## Usage

```bash
node bin/uuid-peek.js [--json] [--check] <uuid ...>
node bin/uuid-peek.js [--json] [--check] --file ids.txt
cat ids.txt | node bin/uuid-peek.js [--json] [--check]
node bin/uuid-peek.js --gen [v4|v7] [--count N] [--json]
# or, once installed/linked:  uuid-peek ...
```

| Option | Meaning |
| --- | --- |
| `--json` | Machine-readable JSON array, one object per input |
| `--check` | Exit 1 if any input is not a valid UUID — a CI / data-quality gate |
| `--file <path>` | Batch input from a file (`-` = stdin); whitespace/comma/semicolon separated, `#` comments allowed |
| `--gen [v4\|v7]` | Generate example UUIDs instead of inspecting (default `v4`) |
| `--count N` | With `--gen`: how many (default 1, max 1000) |
| `-h`, `--help` / `--version` | Help / version |

Exit codes: `0` ok · `1` `--check` failure · `2` usage or I/O error.
Without `--check`, invalid inputs are reported but the exit code stays `0`.

Accepted input forms (all normalized to canonical lowercase hyphenated):
canonical, `UPPERCASE`, `{braced}` (Windows GUID style), `urn:uuid:…`, and
32 hex digits with no hyphens. Each normalization is called out as a warning
so you can see the input wasn't canonical.

## Example

```console
$ node bin/uuid-peek.js 017f22e2-79b0-7cc3-98c4-dc0c0c07398f \
    c232ab00-9414-11ec-b3c8-9e6bdeced846 \
    '{919108F7-52D1-4320-9BAC-F847DB4148A8}' not-a-uuid
[v7] 017f22e2-79b0-7cc3-98c4-dc0c0c07398f
  version: 7 (time-based (Unix epoch ms, sortable)) · variant: RFC 9562 (formerly RFC 4122)
  timestamp: 2022-02-22T19:22:22.000Z (1645557742000 ms since Unix epoch)
[v1] c232ab00-9414-11ec-b3c8-9e6bdeced846
  version: 1 (time-based (Gregorian, MAC node)) · variant: RFC 9562 (formerly RFC 4122)
  timestamp: 2022-02-22T19:22:22.000Z (1645557742000 ms since Unix epoch)
  clock-seq: 13256 · node: 9e6bdeced846
[v4] 919108f7-52d1-4320-9bac-f847db4148a8
  version: 4 (random) · variant: RFC 9562 (formerly RFC 4122)
  normalized from: {919108F7-52D1-4320-9BAC-F847DB4148A8}
  warning: curly braces stripped
  warning: uppercase hex; normalized to lowercase
[invalid] not-a-uuid
  error: contains non-hex characters

4 UUID(s) checked, 3 valid, 1 invalid
```

JSON output:

```console
$ node bin/uuid-peek.js --json 017f22e2-79b0-7cc3-98c4-dc0c0c07398f
[
  {
    "input": "017f22e2-79b0-7cc3-98c4-dc0c0c07398f",
    "valid": true,
    "canonical": "017f22e2-79b0-7cc3-98c4-dc0c0c07398f",
    "compact": "017f22e279b07cc398c4dc0c0c07398f",
    "urn": "urn:uuid:017f22e2-79b0-7cc3-98c4-dc0c0c07398f",
    "isNil": false,
    "isMax": false,
    "version": 7,
    "versionName": "time-based (Unix epoch ms, sortable)",
    "variant": "rfc9562",
    "variantName": "RFC 9562 (formerly RFC 4122)",
    "timestampMs": 1645557742000,
    "timestamp": "2022-02-22T19:22:22.000Z",
    "clockSeq": null,
    "node": null,
    "warnings": []
  }
]
```

Generate sortable v7 ids (handy for fixtures):

```console
$ node bin/uuid-peek.js --gen v7 --count 2
01a2bf82-cd09-7cf6-af23-bb4e97420727
01a2bf82-cd09-7856-a3da-1f2e39b00683
```

## What it reports

- **Version** v1–v8 with its meaning (v1 Gregorian time, v3 MD5 name-based,
  v4 random, v5 SHA-1 name-based, v6 reordered Gregorian, v7 Unix-ms,
  v8 custom), plus unassigned versions flagged.
- **Variant** — RFC 9562 vs NCS / Microsoft / reserved-for-future; a
  non-RFC variant is warned about because the version nibble may not mean
  what you expect.
- **Embedded timestamp** for v1/v6 (60-bit Gregorian 100-ns ticks, converted
  with `BigInt` so no precision is lost) and v7 (48-bit Unix ms), as ISO
  8601 UTC plus epoch ms. Future (>1 day) and pre-1970 timestamps are
  flagged.
- **Nil / Max UUIDs** (`0000…0000`, `ffff…ffff`) recognized as sentinels,
  not versioned ids.
- **v1/v6 clock-seq and node**, with a note when the node multicast bit is
  set (random/pseudonymous node, not a real MAC address).
- **Invalid inputs** get a specific reason (non-hex characters, wrong hyphen
  groups, wrong length, unbalanced braces) instead of a bare "invalid".

## Library use

```js
const { inspect, generateV4, generateV7, splitBatch } = require('./src/uuid');

inspect('017f22e2-79b0-7cc3-98c4-dc0c0c07398f');
// { valid: true, canonical, version: 7, variant: 'rfc9562',
//   timestampMs: 1645557742000, timestamp: '2022-02-22T19:22:22.000Z', … }
```

## Limits (honest ones)

- Structural only: a well-formed v4 tells you nothing about who minted it,
  and a v7 timestamp is whatever the generator's clock said.
- v2 (DCE Security) and v8 (custom) layouts aren't decoded beyond
  version/variant — their fields are implementation-defined.
- `--gen v7` uses the current millisecond plus cryptographic randomness; it
  does not guarantee monotonicity within the same millisecond.

## Tests

```bash
node --test   # 19 tests: RFC 9562 Appendix A vectors (v1/v6/v7 same
              # instant), v3–v8, Nil/Max, variants, normalization,
              # invalid reasons, generation round-trips, CLI
              # --json/--check/stdin/--file/--gen exit codes
```

## License

MIT
