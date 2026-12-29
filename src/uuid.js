'use strict';
const crypto = require('node:crypto');

const NIL = '00000000-0000-0000-0000-000000000000';
const MAX = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
// 100-ns intervals between 1582-10-15T00:00:00Z (UUID epoch) and Unix epoch.
const GREGORIAN_OFFSET_100NS = 122192928000000000n;

const VERSION_NAMES = {
  1: 'time-based (Gregorian, MAC node)',
  2: 'DCE Security',
  3: 'name-based (MD5)',
  4: 'random',
  5: 'name-based (SHA-1)',
  6: 'time-based, reordered (Gregorian, sortable)',
  7: 'time-based (Unix epoch ms, sortable)',
  8: 'custom / vendor-specific',
};

function variantOf(byte8) {
  if ((byte8 & 0x80) === 0x00) return { id: 'ncs', name: 'NCS (reserved, backward compatibility)' };
  if ((byte8 & 0xc0) === 0x80) return { id: 'rfc9562', name: 'RFC 9562 (formerly RFC 4122)' };
  if ((byte8 & 0xe0) === 0xc0) return { id: 'microsoft', name: 'Microsoft (reserved)' };
  return { id: 'future', name: 'reserved for future definition' };
}

function gregorianToUnixMs(ticks100ns) {
  // BigInt division truncates toward zero; ticks are >= 0 in practice.
  return Number((ticks100ns - GREGORIAN_OFFSET_100NS) / 10000n);
}

function inspect(input, opts = {}) {
  const raw = String(input);
  const warnings = [];
  let s = raw.trim();
  if (s !== raw) warnings.push('surrounding whitespace trimmed');
  if (/^urn:uuid:/i.test(s)) { s = s.slice(9); warnings.push('urn:uuid: prefix stripped'); }
  if (s.startsWith('{') && s.endsWith('}')) { s = s.slice(1, -1); warnings.push('curly braces stripped'); }
  else if (s.startsWith('{') || s.endsWith('}')) return invalid(raw, 'unbalanced curly braces');

  let hex;
  if (/^[0-9a-fA-F]{32}$/.test(s)) {
    hex = s.toLowerCase();
    warnings.push('no hyphens (32 hex digits); normalized');
  } else if (/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(s)) {
    hex = s.replace(/-/g, '').toLowerCase();
  } else {
    return invalid(raw, describeInvalid(s));
  }
  if (/[A-F]/.test(s)) warnings.push('uppercase hex; normalized to lowercase');

  const canonical = [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
  const bytes = Buffer.from(hex, 'hex');
  const isNil = canonical === NIL;
  const isMax = canonical === MAX;
  const versionNibble = bytes[6] >> 4;
  const variant = variantOf(bytes[8]);

  const result = {
    input: raw,
    valid: true,
    canonical,
    compact: hex,
    urn: `urn:uuid:${canonical}`,
    isNil,
    isMax,
    version: isNil || isMax ? null : versionNibble,
    versionName: isNil ? 'Nil UUID (all zero)' : isMax ? 'Max UUID (all ones)'
      : (VERSION_NAMES[versionNibble] || 'unknown / unassigned'),
    variant: variant.id,
    variantName: variant.name,
    timestampMs: null,
    timestamp: null,
    clockSeq: null,
    node: null,
    warnings,
  };

  if (!isNil && !isMax) {
    if (variant.id !== 'rfc9562') {
      warnings.push(`variant is ${variant.name}, not RFC 9562 — version field may not mean what you expect`);
    }
    if (!VERSION_NAMES[versionNibble]) {
      warnings.push(`version ${versionNibble} is unassigned in RFC 9562`);
    }
  }

  let ms = null;
  if (versionNibble === 1 && !isNil) {
    const ticks = (BigInt(((bytes[6] & 0x0f) << 8) | bytes[7]) << 48n)
      | (BigInt(bytes.readUInt16BE(4)) << 32n)
      | BigInt(bytes.readUInt32BE(0));
    ms = gregorianToUnixMs(ticks);
    result.clockSeq = ((bytes[8] & 0x3f) << 8) | bytes[9];
    result.node = hex.slice(20);
  } else if (versionNibble === 6) {
    const ticks = (BigInt(bytes.readUInt32BE(0)) << 28n)
      | (BigInt(bytes.readUInt16BE(4)) << 12n)
      | BigInt(((bytes[6] & 0x0f) << 8) | bytes[7]);
    ms = gregorianToUnixMs(ticks);
    result.clockSeq = ((bytes[8] & 0x3f) << 8) | bytes[9];
    result.node = hex.slice(20);
  } else if (versionNibble === 7) {
    ms = bytes.readUIntBE(0, 6); // 48-bit Unix ms
  }

  if (ms !== null) {
    result.timestampMs = ms;
    const d = new Date(ms);
    result.timestamp = Number.isNaN(d.getTime()) ? null : d.toISOString();
    const now = opts.now ?? Date.now();
    if (ms > now + 24 * 3600 * 1000) warnings.push('timestamp is more than a day in the future');
    if (ms < 0) warnings.push('timestamp is before the Unix epoch (1970)');
  }
  if (result.node && (parseInt(result.node.slice(0, 2), 16) & 0x01)) {
    warnings.push('node multicast bit set — node id is random/pseudonymous, not a real MAC address');
  }
  return result;
}

function invalid(input, reason) {
  return {
    input, valid: false, canonical: null, compact: null, urn: null,
    isNil: false, isMax: false, version: null, versionName: null,
    variant: null, variantName: null, timestampMs: null, timestamp: null,
    clockSeq: null, node: null, warnings: [], error: reason,
  };
}

function describeInvalid(s) {
  if (s.length === 0) return 'empty input';
  if (/[^0-9a-fA-F{}-]/.test(s)) return 'contains non-hex characters';
  const hyphens = (s.match(/-/g) || []).length;
  if (hyphens > 0 && hyphens !== 4) return `expected 4 hyphens (8-4-4-4-12), found ${hyphens}`;
  if (hyphens === 4) return 'hyphen groups must be 8-4-4-4-12 hex digits';
  return `expected 32 hex digits, found ${s.length} characters`;
}

function generateV4() {
  return crypto.randomUUID();
}

function generateV7(nowMs = Date.now()) {
  const bytes = crypto.randomBytes(16);
  bytes.writeUIntBE(nowMs, 0, 6);
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

function splitBatch(text) {
  const noComments = text.split('\n').map((l) => l.replace(/#.*$/, '')).join('\n');
  return noComments.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean);
}

module.exports = { inspect, generateV4, generateV7, splitBatch, NIL, MAX, VERSION_NAMES };
