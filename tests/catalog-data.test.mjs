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

test('no family new to the catalogue, and no renamed family, carries a reserved name', () => {
  // A renamed family is checked before its rename is published and after, when
  // the catalogue lists its new name; a family the catalogue does not have yet
  // is checked from the day it is declared.
  const checked = config.families.filter((f) => !catalogNames.has(f.name) || f.renamedFrom);
  assert.ok(checked.length > 0, 'the renamed families, and any family new to the catalogue, are among those checked');
  for (const fam of checked) {
    // The license a build fetches under the new name is the one published
    // under the old; a family never built here has none to read yet.
    const text = license(`${(fam.renamedFrom && fam.renamedFrom[0]) || fam.name}-${fam.licenseFile}`)
      ?? license(`${fam.name}-${fam.licenseFile}`);
    assert.deepEqual(reservedNameHits(fam.name, text), [], fam.name);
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
