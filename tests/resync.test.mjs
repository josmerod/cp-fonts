import assert from 'node:assert/strict';
import test from 'node:test';
import { resync } from '../scripts/lib/resync.mjs';

const fam = (name, extra = {}) => ({
  name, source: 'Modified Fonts/' + name, title: name, description: '', licenseFile: 'OFL.txt', ...extra,
});
const config = (families) => ({ upstream: 'someone/fonts', upstreamRef: 'HEAD', families });
const folders = (entries) => new Map(entries);
const Lato = ['Unmodified Fonts/Lato', ['Lato-Regular.ttf', 'Lato-Bold.ttf', 'Lato-Italic.ttf', 'Lato-BoldItalic.ttf', 'OFL.txt']];
const latoFaces = [
  ['regular', 'Lato-Regular.ttf'], ['bold', 'Lato-Bold.ttf'], ['italic', 'Lato-Italic.ttf'], ['bolditalic', 'Lato-BoldItalic.ttf'],
];
const filesOf = (faces) => Object.fromEntries(faces);

test('a folder with a Regular face and a licence becomes a family, or is found as one', () => {
  const undeclared = resync(config([]), folders([[...Lato]]));
  assert.deepEqual(undeclared.fresh.map((f) => f.name), ['Lato']);
  const [entry] = undeclared.fresh;
  assert.equal(entry.source, 'Unmodified Fonts/Lato');
  assert.equal(entry.license, 'OFL');
  assert.deepEqual(entry.files, filesOf(latoFaces));
  assert.deepEqual(undeclared.read.size, 0);

  const declared = fam('Lato', { source: 'Unmodified Fonts/Lato', files: filesOf(latoFaces) });
  const found = resync(config([declared]), folders([Lato]));
  assert.deepEqual([...found.read], [declared]);
  for (const out of [undeclared, found]) {
    for (const key of ['restyled', 'skipped', 'stale', 'broken', 'unread', 'pinned']) assert.deepEqual(out[key], [], key);
  }
  assert.deepEqual(found.fresh, []);
});

test('a declared family whose folder, or whose Regular face, is gone is stale or broken', () => {
  const gone = resync(config([fam('Lato')]), folders([]));
  assert.deepEqual(gone.stale.map((f) => f.name), ['Lato']);
  assert.deepEqual(gone.broken, []);

  const noRegular = folders([['Unmodified Fonts/Lato', ['Lato-Bold.ttf', 'OFL.txt']]]);
  const broken = resync(config([fam('Lato', { source: 'Unmodified Fonts/Lato' })]), noRegular);
  assert.deepEqual(broken.broken.map((f) => f.name), ['Lato']);
  assert.deepEqual(broken.stale, []);
  assert.deepEqual(broken.fresh, [], 'a folder without a Regular face makes no family');
  assert.deepEqual(broken.skipped, ['Unmodified Fonts/Lato (no Regular face)']);
  assert.deepEqual(resync(config([]), folders([['Unmodified Fonts/X', ['X-Regular.ttf']]])).skipped,
    ['Unmodified Fonts/X (no license file)']);
});

test('a renamed family is found through its files map, or, without one, through the name it had', () => {
  const renamed = (extra) => fam('Verano', { source: 'Unmodified Fonts/Lato', renamedFrom: ['Lato'], ...extra });
  const mapped = resync(config([renamed({ files: filesOf(latoFaces) })]), folders([Lato]));
  assert.equal(mapped.read.size, 1);
  assert.deepEqual(mapped.fresh, []);
  assert.deepEqual(mapped.restyled, []);

  const bare = config([renamed()]);
  const out = resync(bare, folders([Lato]));
  assert.equal(out.read.size, 1);
  assert.deepEqual(out.fresh, [], 'not a new family beside the renamed one');
  assert.deepEqual(out.restyled, [{ name: 'Verano', was: [], now: latoFaces }]);
  assert.equal(bare.families[0].files, undefined, 'the function writes nothing');
});

test('a pinned family is not looked for in the tree the others are read from', () => {
  const pinned = fam('Atkinson', { source: 'ofl/atkinsonhyperlegible', upstream: 'some/fonts', upstreamRef: 'a'.repeat(40) });
  const lato = fam('Lato', { source: 'Unmodified Fonts/Lato', files: filesOf(latoFaces) });
  const out = resync(config([pinned, lato]), folders([Lato]));
  assert.deepEqual(out.pinned, [pinned]);
  for (const key of ['stale', 'broken', 'unread']) assert.deepEqual(out[key], [], key);
  assert.deepEqual([...out.read], [lato]);
});

test('an override names a fresh family, and says where its license is when the folder ships none', () => {
  const overrides = { 'Unmodified Fonts/Lato': { name: 'Verano', licenseUrl: 'https://example.dev/ofl.txt' } };
  const [entry] = resync(config([]), folders([Lato]), overrides).fresh;
  assert.equal(entry.name, 'Verano');
  assert.equal(entry.licenseUrl, 'https://example.dev/ofl.txt');
  assert.equal(entry.license, 'OFL');
  assert.equal(entry.$licenseNote, 'WP-Fonts ships no license file for this folder; the license text is carried from https://example.dev/ofl.txt.');

  const bare = folders([['Unmodified Fonts/X', ['X-Regular.ttf']]]);
  const [rescued] = resync(config([]), bare, { 'Unmodified Fonts/X': { licenseUrl: 'https://example.dev/ofl.txt' } }).fresh;
  assert.equal(rescued.licenseFile, 'OFL.txt');
  assert.deepEqual(resync(config([]), bare).fresh, [], 'without the override the folder is skipped');
});
