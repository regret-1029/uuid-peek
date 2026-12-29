'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { inspect, generateV4, generateV7, splitBatch } = require('../src/uuid');

// RFC 9562 Appendix A example vectors.
const V1 = 'c232ab00-9414-11ec-b3c8-9e6bdeced846';
const V6 = '1ec9414c-232a-6b00-b3c8-9e6bdeced846'; // same instant/node as V1
const V7 = '017f22e2-79b0-7cc3-98c4-dc0c0c07398f';

test('RFC 9562 v7 vector: version, variant, timestamp', () => {
  const r = inspect(V7);
  assert.equal(r.valid, true);
  assert.equal(r.version, 7);
  assert.equal(r.variant, 'rfc9562');
  assert.equal(r.timestampMs, 1645557742000);
  assert.equal(r.timestamp, '2022-02-22T19:22:22.000Z');
});

test('RFC 9562 v1 and v6 vectors encode the same instant', () => {
  const a = inspect(V1); const b = inspect(V6);
  assert.equal(a.version, 1); assert.equal(b.version, 6);
  assert.equal(a.timestampMs, b.timestampMs);
  assert.equal(a.timestamp, '2022-02-22T19:22:22.000Z');
  assert.equal(a.node, '9e6bdeced846');
  assert.equal(a.clockSeq, b.clockSeq);
});

test('v3/v4/v5/v8 versions recognized', () => {
  assert.equal(inspect('5df41881-3aed-3515-88a7-2f4a814cf09e').version, 3);
  assert.equal(inspect('919108f7-52d1-4320-9bac-f847db4148a8').version, 4);
  assert.equal(inspect('21f7f8de-8051-5b89-8680-0195ef798b6a').version, 5);
  assert.equal(inspect('5c146b14-3c52-8afd-938a-375d0df1fbf6').version, 8);
  assert.equal(inspect('919108f7-52d1-4320-9bac-f847db4148a8').timestamp, null);
});

test('nil and max UUIDs', () => {
  const nil = inspect('00000000-0000-0000-0000-000000000000');
  assert.equal(nil.isNil, true); assert.equal(nil.version, null);
  const max = inspect('ffffffff-ffff-ffff-ffff-ffffffffffff');
  assert.equal(max.isMax, true); assert.equal(max.version, null);
});

test('normalization: uppercase, braces, urn, compact', () => {
  for (const s of [V7.toUpperCase(), `{${V7}}`, `urn:uuid:${V7}`, V7.replace(/-/g, '')]) {
    const r = inspect(s);
    assert.equal(r.valid, true, s);
    assert.equal(r.canonical, V7);
    assert.ok(r.warnings.length >= 1, s);
  }
  assert.equal(inspect(V7).warnings.length, 0);
});

test('variants: NCS / Microsoft / future flagged', () => {
  assert.equal(inspect('919108f7-52d1-4320-0bac-f847db4148a8').variant, 'ncs');
  assert.equal(inspect('919108f7-52d1-4320-cbac-f847db4148a8').variant, 'microsoft');
  assert.equal(inspect('919108f7-52d1-4320-ebac-f847db4148a8').variant, 'future');
  assert.ok(inspect('919108f7-52d1-4320-cbac-f847db4148a8').warnings.some((w) => w.includes('variant')));
});

test('unassigned version warned, still structurally valid', () => {
  const r = inspect('919108f7-52d1-9320-9bac-f847db4148a8');
  assert.equal(r.valid, true); assert.equal(r.version, 9);
  assert.ok(r.warnings.some((w) => w.includes('unassigned')));
});

test('invalid inputs carry a reason', () => {
  for (const s of ['', 'hello', 'zzzzzzzz-52d1-4320-9bac-f847db4148a8',
    '919108f7-52d1-4320-9bac', '919108f752d143209bacf847db4148a',
    '919108f-752d1-4320-9bac-f847db4148a8', '{919108f7-52d1-4320-9bac-f847db4148a8']) {
    const r = inspect(s);
    assert.equal(r.valid, false, JSON.stringify(s));
    assert.ok(r.error, s);
  }
});

test('future v7 timestamp warned', () => {
  const future = generateV7(Date.now() + 7 * 24 * 3600 * 1000);
  assert.ok(inspect(future).warnings.some((w) => w.includes('future')));
});

test('generateV4 / generateV7 round-trip through inspect', () => {
  const v4 = inspect(generateV4());
  assert.equal(v4.version, 4); assert.equal(v4.variant, 'rfc9562');
  const before = Date.now();
  const v7 = inspect(generateV7());
  assert.equal(v7.version, 7); assert.equal(v7.variant, 'rfc9562');
  assert.ok(Math.abs(v7.timestampMs - before) < 5000);
  assert.notEqual(generateV7(), generateV7());
});

test('v7 generation is time-ordered', () => {
  const a = generateV7(1700000000000);
  const b = generateV7(1700000001000);
  assert.ok(a < b);
});

test('splitBatch: lines, commas, comments, blanks', () => {
  assert.deepEqual(splitBatch(`${V7}\n\n# comment\n${V1}, ${V6};\n`), [V7, V1, V6]);
});
