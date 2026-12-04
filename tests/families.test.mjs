import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { catalogExtras, isPinned, NAME_RE, TAGS } from '../scripts/lib/plan.mjs';
import { checkDownload, renameFamily, validateConfig, validateFamily } from '../scripts/lib/families.mjs';

const HEX = (seed) => createHash('sha256').update(seed).digest('hex');
const fam = (name, extra = {}) => ({
  name, source: 'Modified Fonts/' + name, title: name, description: '', license: 'OFL', licenseFile: 'OFL.txt', ...extra,
});
const config = (families) => ({
  upstream: 'someone/fonts', upstreamRef: 'HEAD', sizes: [6, 14], intervals: 'reading',
  previewSizes: [6, 14], device: 'x4', families,
});
// A family pinned to its own repository, its Regular face and licence hashed.
const pinned = (name, extra = {}) => fam(name, {
  upstream: 'some/fonts', upstreamRef: 'a'.repeat(40),
  sha256: { regular: HEX(name + ' regular'), license: HEX(name + ' license') }, ...extra,
});
// [name, first error] of every family that has one, in declaration order.
const errors = (families) => [...validateConfig(config(families))].map(([name, errs]) => [name, errs[0]]);

test('the catalogue fields are the tags and the former names, each only when there are any', () => {
  assert.deepEqual(TAGS, ['dyslexia', 'low-vision', 'literacy']);
  assert.ok(NAME_RE.test('Latium_Book-2'));
  assert.ok(!NAME_RE.test('Bad Name'));
  assert.deepEqual(catalogExtras(fam('A')), {});
  assert.deepEqual(catalogExtras(fam('A', { tags: ['dyslexia'], renamedFrom: ['B'] })),
    { tags: ['dyslexia'], previousNames: ['B'] });
  assert.deepEqual(catalogExtras(fam('A', { tags: [], renamedFrom: [] })), {});
  // Lists only: a kept entry passes through here too, and a bare word is not a list.
  assert.deepEqual(catalogExtras(fam('A', { tags: 'dyslexia', renamedFrom: 'B' })), {});
});

test('a family is pinned by its own upstream or ref, not by a hash', () => {
  assert.equal(isPinned(fam('A')), false);
  assert.equal(isPinned(fam('A', { upstream: 'some/fonts' })), true);
  assert.equal(isPinned(fam('A', { upstreamRef: 'b'.repeat(40) })), true);
  assert.equal(isPinned(fam('A', { sha256: { regular: HEX('r') } })), false);
});

test('validateConfig lists only the families with errors, in declaration order', () => {
  assert.equal(validateConfig(config([fam('A'), pinned('B')])).size, 0);
  const invalid = validateConfig(config([fam('A'), fam('Bad Name'), fam('B'), fam('B', { tags: ['friendly'] })]));
  assert.deepEqual([...invalid.keys()], ['Bad Name', 'B']);
  assert.deepEqual(invalid.get('B'), ['name "B" is declared twice', 'tag "friendly" is not one of dyslexia, low-vision, literacy']);
});

test('a name the reader cannot show is named with the rule', () => {
  assert.deepEqual(errors([fam('Bad Name')]),
    [['Bad Name', 'name "Bad Name" must match [A-Za-z0-9_-]+ (the reader cannot show it)']]);
});

test('a tag outside the vocabulary names the three values', () => {
  const [[, err]] = errors([fam('A', { tags: ['friendly'] })]);
  assert.match(err, /friendly/);
  assert.match(err, /dyslexia, low-vision, literacy/);
});

test('sha256 belongs to a pinned family, and a pinned family hashes what it fetches', () => {
  const [[, loose]] = errors([fam('A', { sha256: { regular: HEX('r') } })]);
  assert.match(loose, /pinned family/);
  const [[, noHash]] = errors([fam('A', { upstream: 'some/fonts' })]);
  assert.match(noHash, /sha256\.regular/);
  const [[, noLicense]] = errors([fam('A', { upstream: 'some/fonts', sha256: { regular: HEX('r') } })]);
  assert.match(noLicense, /sha256\.license/);
  const [[, notFetched]] = errors([pinned('A', { sha256: { regular: HEX('r'), license: HEX('l'), thin: HEX('t') } })]);
  assert.match(notFetched, /sha256 has "thin"/);
  const [[, notHex]] = errors([pinned('A', { sha256: { regular: 'zz', license: HEX('l') } })]);
  assert.match(notHex, /is not a sha256/);
  assert.equal(validateConfig(config([
    pinned('A'),
    pinned('B', { sha256: { regular: HEX('r').toUpperCase(), bold: HEX('b'), license: HEX('l') } }),
  ])).size, 0);
});

test('a former name is well-formed, not a current name, and claimed by one family', () => {
  const [[, bad]] = errors([fam('A', { renamedFrom: ['Bad Name'] })]);
  assert.match(bad, /renamedFrom/);
  const [[, current]] = errors([fam('A', { renamedFrom: ['B'] }), fam('B')]);
  assert.match(current, /is a family's current name/);
  assert.deepEqual(errors([fam('A', { renamedFrom: ['Z'] }), fam('B', { renamedFrom: ['Z'] })]),
    [['B', 'renamedFrom "Z" is also claimed by A']]);
  // `claimedBy` is what the caller has seen so far: the first claim is not an error.
  assert.deepEqual(
    validateFamily(fam('A', { renamedFrom: ['Z'] }), { names: new Set(['A']), claimedBy: new Map([['Z', 'Q']]) }),
    ['renamedFrom "Z" is also claimed by Q']);
});

test('tags and renamedFrom are lists: a bare word is refused, not read as one value', () => {
  // Read as a list of one, `"tags": "dyslexia"` publishes a tag per letter …
  assert.deepEqual(errors([fam('A', { tags: 'dyslexia' })]), [['A', 'tags must be a list']]);
  // … and `"renamedFrom": "Lato"` makes the build retire Lato's files.
  assert.deepEqual(errors([fam('A', { renamedFrom: 'Lato' })]), [['A', 'renamedFrom must be a list']]);
  assert.deepEqual(errors([fam('A', { tags: ['dyslexia'], renamedFrom: ['Z'] })]), []);
});

test('rfnOverride holds an agreement in words', () => {
  assert.match(errors([fam('A', { rfnOverride: true })])[0][1], /rfnOverride must be a non-empty sentence/);
  assert.match(errors([fam('A', { rfnOverride: '' })])[0][1], /rfnOverride must be a non-empty sentence/);
  assert.deepEqual(errors([fam('A', { rfnOverride: 'The author agreed in writing on 2026-12-03 that the name stays.' })]), []);
});

test('a download is used only when it hashes to the declared sha256', () => {
  const bytes = Buffer.from('face');
  assert.equal(checkDownload('A-Regular.ttf', bytes, HEX('face')), null);
  assert.equal(checkDownload('A-Regular.ttf', bytes, undefined), 'A-Regular.ttf has no declared sha256');
  assert.match(checkDownload('A-Regular.ttf', bytes, HEX('other')), /^A-Regular\.ttf: sha256 /);
});

test('renameFamily renames in place, keeps the entry and never touches its input', () => {
  const lato = fam('Lato', { files: { regular: 'Lato-Regular.ttf' }, description: 'Lato, as upstream ships it.' });
  const before = JSON.stringify(lato);
  const cfg = config([lato, fam('B')]);
  const out = renameFamily(cfg, 'Lato', 'Verano', { title: 'Verano' });
  assert.notEqual(out, cfg);
  assert.equal(out.families.length, 2);
  const [verano] = out.families;
  assert.equal(verano.name, 'Verano');
  assert.equal(verano.title, 'Verano');
  assert.deepEqual(verano.renamedFrom, ['Lato']);
  assert.equal(verano.source, 'Modified Fonts/Lato');
  assert.deepEqual(verano.files, { regular: 'Lato-Regular.ttf' });
  assert.equal(verano.description, 'Lato, as upstream ships it.');
  assert.equal(JSON.stringify(lato), before);
  assert.equal(cfg.families[0].name, 'Lato');
  assert.equal(renameFamily(cfg, 'Lato', 'Verano', {}).families[0].title, 'Verano');
  assert.equal(renameFamily(cfg, 'Lato', 'Verano', { description: 'Lato, rasterized.' }).families[0].description, 'Lato, rasterized.');
  assert.deepEqual(renameFamily(out, 'Verano', 'Sol', {}).families[0].renamedFrom, ['Lato', 'Verano']);
  // An agreement about the old name says nothing about the new one.
  const agreed = fam('Lato', { rfnOverride: 'The author agreed in writing that the name stays.' });
  const renamed = renameFamily(config([agreed]), 'Lato', 'Verano', {}).families[0];
  assert.equal('rfnOverride' in renamed, false);
  assert.equal(agreed.rfnOverride, 'The author agreed in writing that the name stays.');
});

test('renameFamily refuses what would leave families.json wrong', () => {
  const cfg = config([fam('Lato'), fam('B')]);
  assert.throws(() => renameFamily(cfg, 'Nope', 'Verano', {}), /not in families.json/);
  assert.throws(() => renameFamily(cfg, 'Lato', 'B', {}), /already another family/);
  assert.throws(() => renameFamily(cfg, 'Lato', 'Bad Name', {}), /\[A-Za-z0-9_-\]\+/);
  assert.throws(() => renameFamily(cfg, 'Lato', 'Lato', {}), /is already its name/);
});
