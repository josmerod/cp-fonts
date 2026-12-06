import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { validateConfig } from '../scripts/lib/families.mjs';
import { reservedNameHits } from '../scripts/lib/license.mjs';
import { isPinned, TAGS } from '../scripts/lib/plan.mjs';

// The repository's own data: families.json as it is committed, against the
// catalogue and the license files. `CP_FONTS_ROOT` points the checks at a
// copy of them — the way to see these fail on data that is wrong.
const ROOT = process.env.CP_FONTS_ROOT
  ? resolve(process.env.CP_FONTS_ROOT)
  : resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const license = (file) => (existsSync(join(ROOT, 'licenses', file)) ? read(`licenses/${file}`) : null);

const config = JSON.parse(read('families.json'));
const catalogNames = new Set(JSON.parse(read('catalog/fonts.json')).families.map((f) => f.name));

test('every family in families.json validates', () => {
  assert.deepEqual([...validateConfig(config)], []);
});

// The licence a family is checked against. Until the build fetches a renamed
// family's licence under its new name, only the one published under the old is
// in the tree.
const licenseOf = (fam) => license(`${fam.name}-${fam.licenseFile}`)
  ?? ((fam.renamedFrom || []).map((old) => license(`${old}-${fam.licenseFile}`)).find(Boolean) ?? null);
// A Reserved Font Name that the author of WP-Fonts declares ("WP Sour",
// "WP MS", "WP46"): the only kind their permission covers. Spelled as they
// spell it, with a capital WP.
const isWpName = (hit) => /^WP(?:\b|(?=[A-Z0-9]))/.test(hit);

test('no family new to the catalogue, and no renamed family, carries a reserved name without a recorded permission', () => {
  // A renamed family is checked before its rename is published and after, when
  // the catalogue lists its new name; a family the catalogue does not have yet
  // is checked from the day it is declared.
  const checked = config.families.filter((f) => !catalogNames.has(f.name) || f.renamedFrom);
  assert.ok(checked.length > 0, 'the renamed families, and any family new to the catalogue, are among those checked');
  for (const fam of checked) {
    if (fam.rfnOverride) continue; // what it may keep is checked below
    assert.deepEqual(reservedNameHits(fam.name, licenseOf(fam)), [], fam.name);
  }
});

test('an rfnOverride covers a name the author of WP-Fonts declares, never one of an original author', () => {
  const agreed = config.families.filter((f) => f.rfnOverride);
  assert.ok(agreed.length > 0, 'the families that keep a reserved name record the permission');
  for (const fam of agreed) {
    const own = license(`${fam.name}-${fam.licenseFile}`);
    const text = licenseOf(fam);
    assert.ok(text, `${fam.name}: no licence to read`);
    const hits = reservedNameHits(fam.name, text);
    for (const hit of hits) assert.ok(isWpName(hit), `${fam.name}: "${hit}" is not a name the author of WP-Fonts declares`);
    // Under the licence a build fetched for it, the entry is under a name:
    // the permission is recorded for a reason.
    if (own) assert.ok(hits.length, `${fam.name}: carries an rfnOverride under a licence that reserves no name it touches`);
  }
});

test('tags come from the vocabulary, and Atkinson Hyperlegible is pinned', () => {
  for (const fam of config.families) {
    for (const tag of fam.tags || []) assert.ok(TAGS.includes(tag), `${fam.name}: ${tag}`);
  }
  const atkinson = config.families.find((f) => f.name === 'AtkinsonHyperlegible');
  assert.ok(atkinson, 'Atkinson Hyperlegible is in the catalog');
  assert.ok(isPinned(atkinson), 'built from a repository of its own');
  assert.match(atkinson.upstream, /^[\w.-]+\/[\w.-]+$/);
  assert.match(atkinson.upstreamRef, /^[0-9a-f]{40}$/, 'at a commit, not a branch');
  assert.deepEqual(Object.keys(atkinson.sha256).sort(), ['bold', 'bolditalic', 'italic', 'license', 'regular']);
  for (const sha of Object.values(atkinson.sha256)) assert.match(sha, /^[0-9a-f]{64}$/);
});
