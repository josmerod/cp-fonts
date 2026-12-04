import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fetchSources } from '../scripts/lib/sources.mjs';

const HEX = (seed) => createHash('sha256').update(seed).digest('hex');
const fam = (name, extra = {}) => ({
  name, source: 'Modified Fonts/' + name, title: name, description: '', license: 'OFL', licenseFile: 'OFL.txt', ...extra,
});
// A family pinned to its own repository, its Regular face and licence hashed.
const pinned = (name, extra = {}) => fam(name, {
  upstream: 'some/fonts', upstreamRef: 'a'.repeat(40),
  sha256: { regular: HEX(name + ' face'), license: HEX('licence') }, ...extra,
});
const config = (families) => ({ upstream: 'someone/fonts', upstreamRef: 'HEAD', families });
const missing = (path) => stat(path).then(() => false, () => true);

// A root folder of the build, a download that answers from a table keyed by
// file name (lower-cased) and fails the way the network does for the rest.
async function withRoot(run) {
  const root = await mkdtemp(join(tmpdir(), 'cp-fonts-sources-'));
  const files = {};
  const fetchBin = async (url, dest) => {
    const key = decodeURIComponent(url.split('/').pop()).toLowerCase();
    if (!(key in files)) throw new Error(`HTTP 404 (${url})`);
    const bytes = Buffer.from(files[key]);
    await writeFile(dest, bytes);
    return bytes;
  };
  const options = { root, fetchBin, jobs: 1, log: () => {} };
  try { return await run({ root, files, options }); } finally { await rm(root, { recursive: true, force: true }); }
}

test('a pinned family is used only when each file hashes to what it declares', async () => withRoot(async ({ root, files, options }) => {
  files['a-regular.ttf'] = 'the face';
  files['ofl.txt'] = 'the licence';
  const good = pinned('A', { sha256: { regular: HEX('the face'), license: HEX('the licence') } });
  assert.deepEqual(await fetchSources(config([good]), [good], options), [{ fam: good, styles: ['Regular'], error: null }]);

  // A Regular face that is not what was declared: the family fails by name.
  const [badFace] = await fetchSources(config([good]), [pinned('A')], options);
  assert.match(badFace.error, /^A-Regular\.ttf: sha256 [0-9a-f]{64}, declared [0-9a-f]{64}$/);
  assert.deepEqual(badFace.styles, []);

  // The licence is one of the checked files: unchecked, it is not left in licenses/ either.
  files['c-regular.ttf'] = 'the face';
  const [badLicence] = await fetchSources(config([pinned('C')]),
    [pinned('C', { sha256: { regular: HEX('the face'), license: HEX('other') } })], options);
  assert.match(badLicence.error, /^license file: OFL\.txt: sha256 [0-9a-f]{64}, declared [0-9a-f]{64}$/);
  assert.equal(await missing(join(root, 'licenses', 'C-OFL.txt')), true);

  // Only what a pinned family declares a hash for is fetched of it; once its
  // face failed, its licence is not fetched at all.
  const [thin] = await fetchSources(config([pinned('B')]),
    [pinned('B', { sha256: { regular: HEX('no such file'), license: HEX('the licence') } })], options);
  assert.match(thin.error, /^HTTP 404 \(.*\/B-Regular\.ttf\)$/);
  assert.deepEqual(thin.styles, []);
  assert.equal(await missing(join(root, 'licenses', 'B-OFL.txt')), true);
}));

test('a family that is not pinned goes on without a licence it cannot fetch, and needs its Regular face', async () => withRoot(async ({ root, files, options }) => {
  files['a-regular.otf'] = 'the face';
  const lato = fam('A', { files: { regular: 'A-Regular.otf' } });
  const notes = [];
  // families.json maps its Regular face to an OTF: what is mapped is fetched, under the standard stem.
  assert.deepEqual(await fetchSources(config([lato]), [lato], { ...options, log: (m) => notes.push(m) }),
    [{ fam: lato, styles: ['Regular'], error: null }]);
  assert.equal(await readFile(join(root, 'workspace', 'fonts', 'A', 'A-Regular.otf'), 'utf8'), 'the face');
  assert.deepEqual(notes, [
    '  note: A: license file not fetched (HTTP 404 (https://raw.githubusercontent.com/someone/fonts/HEAD/Modified%20Fonts/A/OFL.txt))',
    '  A: Regular',
  ]);

  delete files['a-regular.otf'];
  const [none] = await fetchSources(config([lato]), [lato], options);
  assert.match(none.error, /^no Regular face upstream \(HTTP 404/);
}));
