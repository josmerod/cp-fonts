// Planning for the incremental build: which families have to be built again,
// given what each one is built from, what the previous run recorded, and what
// is actually published on the `fonts` ref. Pure functions, no I/O.
import { createHash } from 'node:crypto';

export const STYLES = ['Regular', 'Bold', 'Italic', 'BoldItalic'];

// What families.json may say in a family's `hinting`, CrossGlyph's values.
export const HINTING_MODES = ['normal', 'light', 'none', 'auto'];

// The tags a family may carry, each resting on its designers' own statement.
export const TAGS = ['dyslexia', 'low-vision', 'literacy'];

// The one spelling of a family name the reader can show.
export const NAME_RE = /^[A-Za-z0-9_-]+$/;

// True for a family built from a repository of its own (or at a fixed commit
// of it), every download checked against the hashes it declares.
export const isPinned = (fam) => Boolean(fam.upstream || fam.upstreamRef);

// What a catalogue entry carries beyond the fields every entry has: `tags`,
// and the names the family was published under before it was renamed.
export function catalogExtras(fam) {
  const out = {};
  // Lists only: a kept entry passes through here too.
  if (Array.isArray(fam.tags) && fam.tags.length) out.tags = [...fam.tags];
  if (Array.isArray(fam.renamedFrom) && fam.renamedFrom.length) out.previousNames = [...fam.renamedFrom];
  return out;
}

// The catalogue entry of a family a run does not build: what was published
// (`old`), with what families.json says refreshed — title, description,
// licence, where it comes from — and tags and former names from families.json
// alone. `read` is what the run could read of its licence file ({ license,
// licenseUrl }), or null.
export function keptEntry(old, fam, read, source) {
  const { tags, previousNames, ...rest } = old;
  return {
    ...rest,
    title: fam.title,
    description: fam.description || old.description,
    source,
    license: (read && read.license) || (fam.license !== 'see license file' && fam.license) || old.license,
    licenseUrl: (read && read.licenseUrl) || old.licenseUrl,
    ...catalogExtras(fam),
  };
}

// The upstream file a style comes from. families.json may map styles to exact
// upstream filenames (OTF extensions, TeX-style -Roman base faces).
export function sourceFile(fam, style) {
  return (fam.files && fam.files[style.toLowerCase()]) || `${fam.name}-${style}.ttf`;
}

// The confs of a family's own, `name` to `hinting`, for the families a run
// builds. CrossGlyph resolves every conf in the folder against the fonts on
// disk, so a conf for a family whose sources were not downloaded — one an
// incremental run leaves alone — fails the whole build.
export function familyConfs(config, names) {
  const building = new Set(names);
  const out = {};
  for (const fam of config.families) if (fam.hinting && building.has(fam.name)) out[fam.name] = fam.hinting;
  return out;
}

// What the conf folder must hold when the run is over: `write` is each conf
// to write, file name to hinting — written whether or not one is there, as on
// a clean checkout — and `remove` the confs of families the run leaves alone.
// `existing` is the folder's listing, `all.conf` included.
export function confFiles(existing, confs) {
  const write = Object.fromEntries(Object.entries(confs).map(([name, hinting]) => [`${name}.conf`, hinting]));
  const remove = existing.filter((file) => file !== 'all.conf' && file.endsWith('.conf') && !(file in write));
  return { write, remove };
}

// Everything that can change a family's output: its source files (by git blob
// sha, so an upstream edit is detected without downloading anything), its
// license file, the rasterization settings and the converter version. A
// pinned family is not read from that tree: what it declares stands in — its
// own upstream and ref, and the sha256 of each file.
export function familyFingerprint(config, fam, shas, tool) {
  const pinned = isPinned(fam);
  // An entry that lacks its hashes is still fingerprinted: the validator reports it.
  const content = (path, key) => (pinned ? (fam.sha256 || {})[key] || null : shas.get(path) ?? null);
  const files = STYLES.map((style) => {
    const path = `${fam.source}/${sourceFile(fam, style)}`;
    return [style, content(path, style.toLowerCase())];
  });
  const license = fam.licenseFile
    ? [fam.licenseFile, content(`${fam.source}/${fam.licenseFile}`, 'license'), fam.licenseUrl || null]
    : null;
  return createHash('sha256').update(JSON.stringify({
    tool,
    sizes: config.sizes,
    intervals: config.intervals,
    previewSizes: config.previewSizes,
    device: config.device,
    name: fam.name,
    source: fam.source,
    files,
    license,
    hinting: fam.hinting || null,
    // Where the build reads a pinned family from, as it names it: its own, or the catalog's.
    ...(pinned && { upstream: fam.upstream || config.upstream, upstreamRef: fam.upstreamRef || config.upstreamRef }),
  })).digest('hex');
}

// One row per family. `action` is 'build' (rasterize it again), 'keep' (leave
// its catalog entry and published files alone) or 'skip' (nothing to keep).
// `published` is the listing of the `fonts` ref as fetchPublished() returns
// it: Map(<File>.cpfont -> blob sha). `problem` says why a kept family needs
// attention, and `isNewProblem` is true
// only on the run that first saw it, so a known issue does not turn every
// weekly run red. `retired` lists recorded families that families.json no
// longer declares: they leave the catalog and the published set.
// `invalid` and `rfn` (Map(name -> reason)) hold the entries that may not be
// built: one that does not validate, one that may not carry its name. Each
// gets its `problem` and its `reason`, and what it published stays.
export function planBuild({ config, state, shas, published, tool, only = null, force = false, invalid = new Map(), rfn = new Map() }) {
  const previous = new Map(Object.entries((state && state.families) || {}));
  const declared = new Set(config.families.map((f) => f.name));

  const rows = config.families.map((fam) => {
    const prev = previous.get(fam.name);
    const row = { fam, fingerprint: familyFingerprint(config, fam, shas, tool), prev, action: 'keep', problem: null, reason: null, isNewProblem: false };
    const rejected = invalid.has(fam.name) ? invalid : rfn.has(fam.name) ? rfn : null;
    if (rejected) {
      row.problem = rejected === invalid ? 'invalid' : 'rfn';
      row.reason = rejected.get(fam.name);
      row.action = prev ? 'keep' : 'skip';
      return row;
    }
    // A pinned family's Regular face is declared, not looked up in the tree.
    const hasSource = isPinned(fam) ? Boolean(fam.sha256 && fam.sha256.regular)
      : shas.has(`${fam.source}/${sourceFile(fam, 'Regular')}`);

    if (only && !only.has(fam.name) && !prev) { row.action = 'skip'; return row; }

    if (!prev || force || (only && only.has(fam.name))) {
      // A declared family with no Regular face upstream can never be built.
      if (!hasSource && !prev) { row.action = 'skip'; row.problem = 'missing'; }
      else if (!hasSource) row.problem = 'missing';
      else row.action = 'build';
      return row;
    }
    if (only) return row; // outside --only: leave it exactly as it is

    if (!hasSource) {
      // Upstream dropped the family. What it published still works, so it
      // stays in the catalog until families.json is cleaned up.
      row.problem = 'missing';
      return row;
    }
    row.problem = prev.status === 'built' ? null : prev.status;

    const sameInput = prev.fingerprint === row.fingerprint;
    // `published` is what fetchPublished() listed: <File>.cpfont -> blob sha.
    const stillPublished = Object.entries(prev.output || {}).every(([name, sha]) => published.get(name) === sha);
    if (prev.status === 'built' && sameInput && stillPublished) return row;
    // A failed build is tried again on every run — a download or the
    // rasterizer can fail once — and reported as new once per input.
    row.action = 'build';
    return row;
  });

  // New: no record of this very problem for this very input.
  for (const row of rows) row.isNewProblem = isNewProblem(row, row.problem);

  const retired = only ? [] : [...previous.keys()].filter((name) => !declared.has(name));
  return { rows, retired };
}

// The catalog entries of the families families.json no longer declares. A run
// that retires nothing (--catalog-only, --only) carries them into the new
// catalog as they are: left out, they would drop out unrecorded, their
// published files still served. A full build run retires them instead.
export function carriedOver(config, catalog) {
  const declared = new Set(config.families.map((f) => f.name));
  return ((catalog && catalog.families) || []).filter((f) => !declared.has(f.name));
}

// True when `problem` is not what an earlier run already recorded for the
// row's input, so a known issue does not turn every weekly run red.
export function isNewProblem(row, problem = row.problem) {
  const { prev } = row;
  if (problem === null) return false;
  if (!prev || prev.status !== problem) return true;
  // A vanished source changes the fingerprint all by itself; that is the same
  // problem, not a new one.
  return problem !== 'missing' && prev.fingerprint !== row.fingerprint;
}

// What a run takes out of the catalogue and the published set: what the plan
// retired and what earlier runs carried. Not the former name of a renamed
// family until the new name is out — `built` in this run, or already in the
// catalogue: until then the old name is what readers have.
export function toRetire({ config, planRetired, undeclared, built, catalogNames, full }) {
  if (!full) return [];
  const held = new Set();
  for (const fam of config.families) {
    if (!built.has(fam.name) && !catalogNames.has(fam.name)) {
      for (const old of fam.renamedFrom || []) held.add(old);
    }
  }
  return [...new Set([...planRetired, ...undeclared])].filter((name) => !held.has(name)).sort();
}
