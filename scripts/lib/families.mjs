// Validation of families.json — pure functions, no I/O. An entry that does
// not validate is treated like a failed build: reported by name, never built.
import { createHash } from 'node:crypto';
import { NAME_RE, TAGS, isPinned } from './plan.mjs';

// The pattern without its anchors, for the messages.
const NAME_PARTS = NAME_RE.source.replace(/^\^/, '').replace(/\$$/, '');
const SHA256_RE = /^[0-9a-fA-F]{64}$/;
// The downloads a family has: its four styles and its license file.
const FETCHED = ['regular', 'bold', 'italic', 'bolditalic', 'license'];

// The list a field of families.json holds: absent is empty; anything but an
// array is named and read as empty — a bare word is not one value of the list
// (a tag per letter, a former name that would retire another family).
function listOf(value, field, errs) {
  if (value == null) return [];
  if (!Array.isArray(value)) errs.push(`${field} must be a list`);
  return Array.isArray(value) ? value : [];
}

// Why `fam` cannot be built, in the order the entry is read. `names` holds
// every current name; `claimedBy` maps each former name an earlier entry
// claims to that entry.
export function validateFamily(fam, { names, claimedBy }) {
  const errs = [];
  const { name } = fam;
  if (!NAME_RE.test(name)) errs.push(`name "${name}" must match ${NAME_PARTS} (the reader cannot show it)`);
  for (const tag of listOf(fam.tags, 'tags', errs)) {
    if (!TAGS.includes(tag)) errs.push(`tag "${tag}" is not one of ${TAGS.join(', ')}`);
  }

  const pinned = isPinned(fam);
  if (fam.sha256 != null && !pinned) errs.push('sha256 is for a pinned family: give it its own upstream or upstreamRef');
  if (pinned) {
    const sha = fam.sha256 || {};
    if (sha.regular === undefined) errs.push('a pinned family must declare sha256.regular');
    if (sha.license === undefined) errs.push('a pinned family must declare sha256.license');
    // A hash typed wrong is named here, not as a mismatch on every run.
    for (const [key, value] of Object.entries(sha)) {
      if (!FETCHED.includes(key)) errs.push(`sha256 has "${key}", a file the family does not fetch`);
      else if (!SHA256_RE.test(value)) errs.push(`sha256 of ${key} is not a sha256`);
    }
  }

  for (const old of listOf(fam.renamedFrom, 'renamedFrom', errs)) {
    if (!NAME_RE.test(old)) errs.push(`renamedFrom "${old}" must match ${NAME_PARTS}`);
    else if (names.has(old)) errs.push(`renamedFrom "${old}" is a family's current name`);
    else if (claimedBy.has(old)) errs.push(`renamedFrom "${old}" is also claimed by ${claimedBy.get(old)}`);
  }

  if (fam.rfnOverride != null && !(typeof fam.rfnOverride === 'string' && fam.rfnOverride.trim())) {
    errs.push('rfnOverride must be a non-empty sentence');
  }
  return errs;
}

// Map(name -> errors) of the families that have any, in declaration order.
export function validateConfig(config) {
  const names = new Set(config.families.map((f) => f.name));
  const claimedBy = new Map(); // former name -> the family that claims it
  const invalid = new Map();
  const seen = new Set();
  for (const fam of config.families) {
    const errs = validateFamily(fam, { names, claimedBy });
    // Only the later entries are at fault; the first one is well-formed.
    if (seen.has(fam.name)) errs.unshift(`name "${fam.name}" is declared twice`);
    seen.add(fam.name);
    if (errs.length) invalid.set(fam.name, errs);
    for (const old of Array.isArray(fam.renamedFrom) ? fam.renamedFrom : []) {
      if (!claimedBy.has(old)) claimedBy.set(old, fam.name);
    }
  }
  return invalid;
}

// null when the downloaded `bytes` hash to `declared`, else why they cannot
// be used. A pinned family never uses an unchecked download.
export function checkDownload(file, bytes, declared) {
  if (declared === undefined) return `${file} has no declared sha256`;
  const got = createHash('sha256').update(bytes).digest('hex');
  if (got === declared.toLowerCase()) return null;
  return `${file}: sha256 ${got}, declared ${declared}`;
}

// A copy of `config` with the family `from` named `to`, its earlier names
// kept in `renamedFrom` so the build retires them once `to` is published.
export function renameFamily(config, from, to, { title, description } = {}) {
  const fam = config.families.find((f) => f.name === from);
  if (!fam) throw new Error(`${from} is not in families.json`);
  if (!NAME_RE.test(to)) throw new Error(`the new name "${to}" must match ${NAME_PARTS} (the reader cannot show it)`);
  if (to === from) throw new Error(`${from} is already its name`);
  if (config.families.some((f) => f.name === to)) throw new Error(`${to} is already another family`);
  const rest = { ...fam };
  // An agreement about the old name says nothing about the new one.
  delete rest.rfnOverride;
  const renamed = {
    ...rest,
    name: to,
    title: title || to,
    ...(description ? { description } : {}),
    renamedFrom: [...(Array.isArray(fam.renamedFrom) ? fam.renamedFrom : []), from],
  };
  return { ...config, families: config.families.map((f) => (f === fam ? renamed : f)) };
}
