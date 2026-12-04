import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { carriedOver, familyConfs, familyFingerprint, planBuild, STYLES, toRetire } from '../scripts/lib/plan.mjs';

const TOOL = '0.9.1';
const fam = (name, extra = {}) => ({
  name, source: 'Modified Fonts/' + name, title: name, description: '', licenseFile: 'OFL.txt', ...extra,
});
function config(families = [fam('A'), fam('B'), fam('C')], extra = {}) {
  return {
    upstream: 'someone/fonts', upstreamRef: 'HEAD', sizes: [6, 14], intervals: 'reading',
    previewSizes: [6, 14], device: 'x4', families, ...extra,
  };
}
// Every family has four faces upstream; `gone` removes paths, `changed`
// re-stamps them (an upstream edit).
function upstream(cfg, { gone = [], changed = [] } = {}) {
  const shas = new Map();
  for (const f of cfg.families) {
    for (const style of STYLES) {
      const path = `${f.source}/${f.name}-${style}.ttf`;
      if (!gone.includes(path)) shas.set(path, (changed.includes(path) ? 'new:' : 'old:') + path);
    }
    shas.set(`${f.source}/OFL.txt`, 'lic:' + f.name);
  }
  return shas;
}
// The state a run leaves behind once it built `names` from `cfg`.
function stateAfter(cfg, shas, names = cfg.families.map((f) => f.name)) {
  const families = {};
  for (const f of cfg.families.filter((x) => names.includes(x.name))) {
    const output = {};
    for (const pt of cfg.sizes) output[`${f.name}_${pt}.cpfont`] = `blob:${f.name}:${pt}`;
    families[f.name] = { fingerprint: familyFingerprint(cfg, f, shas, TOOL), status: 'built', group: 'Reading', output };
  }
  return { version: 1, tool: TOOL, families };
}
// Keyed the way fetchPublished() lists the `fonts` ref: <File>.cpfont, no path.
const publishedAfter = (state) => new Map(
  Object.values(state.families).flatMap((f) => Object.entries(f.output).map(([name, sha]) => [name, sha])));

const names = (plan, action) => plan.rows.filter((r) => r.action === action).map((r) => r.fam.name);

test('without a previous state every family is built', () => {
  const cfg = config();
  const plan = planBuild({ config: cfg, state: null, shas: upstream(cfg), published: new Map(), tool: TOOL });
  assert.deepEqual(names(plan, 'build'), ['A', 'B', 'C']);
  assert.deepEqual(plan.retired, []);
});

test('a family is kept while its input and its published files are unchanged', () => {
  const cfg = config();
  const shas = upstream(cfg);
  const state = stateAfter(cfg, shas);
  const plan = planBuild({ config: cfg, state, shas, published: publishedAfter(state), tool: TOOL });
  assert.deepEqual(names(plan, 'keep'), ['A', 'B', 'C']);
  assert.deepEqual(plan.rows.filter((r) => r.isNewProblem), []);
});

test('a family is rebuilt when any of its source files changes upstream', () => {
  const cfg = config();
  const shas = upstream(cfg);
  const state = stateAfter(cfg, shas);
  const plan = planBuild({
    config: cfg, state, shas: upstream(cfg, { changed: ['Modified Fonts/B/B-Bold.ttf'] }),
    published: publishedAfter(state), tool: TOOL,
  });
  assert.deepEqual(names(plan, 'build'), ['B']);
  assert.deepEqual(names(plan, 'keep'), ['A', 'C']);
});

test('a family is rebuilt when its license file changes upstream', () => {
  const cfg = config();
  const shas = upstream(cfg);
  const state = stateAfter(cfg, shas);
  const next = upstream(cfg);
  next.set('Modified Fonts/C/OFL.txt', 'lic:new');
  const plan = planBuild({ config: cfg, state, shas: next, published: publishedAfter(state), tool: TOOL });
  assert.deepEqual(names(plan, 'build'), ['C']);
});

test('a family is rebuilt when its hinting setting changes', () => {
  const cfg = config();
  const shas = upstream(cfg);
  const state = stateAfter(cfg, shas);
  const tuned = config([fam('A', { hinting: 'light' }), fam('B'), fam('C')]);
  const plan = planBuild({ config: tuned, state, shas, published: publishedAfter(state), tool: TOOL });
  assert.deepEqual(names(plan, 'build'), ['A']);
  assert.deepEqual(names(plan, 'keep'), ['B', 'C']);
});

test('a family is rebuilt when one of its published binaries is gone', () => {
  const cfg = config();
  const shas = upstream(cfg);
  const state = stateAfter(cfg, shas);
  const published = publishedAfter(state);
  published.delete('A_14.cpfont');
  const plan = planBuild({ config: cfg, state, shas, published, tool: TOOL });
  assert.deepEqual(names(plan, 'build'), ['A']);
  assert.deepEqual(names(plan, 'keep'), ['B', 'C']);
});

test('a family is rebuilt when a published binary differs from the recorded one', () => {
  const cfg = config();
  const shas = upstream(cfg);
  const state = stateAfter(cfg, shas);
  const published = publishedAfter(state);
  published.set('B_6.cpfont', 'blob:something-else');
  const plan = planBuild({ config: cfg, state, shas, published, tool: TOOL });
  assert.deepEqual(names(plan, 'build'), ['B']);
});

test('a family removed upstream is kept for its users and reported once', () => {
  const cfg = config();
  const shas = upstream(cfg);
  const state = stateAfter(cfg, shas);
  const published = publishedAfter(state);
  const next = upstream(cfg, { gone: ['Modified Fonts/B/B-Regular.ttf'] });

  const first = planBuild({ config: cfg, state, shas: next, published, tool: TOOL });
  assert.deepEqual(names(first, 'keep'), ['A', 'B', 'C']);
  const b = first.rows.find((r) => r.fam.name === 'B');
  assert.equal(b.problem, 'missing');
  assert.equal(b.isNewProblem, true, 'a family that just vanished upstream needs a human');

  // Once recorded as missing it is not reported again on every weekly run.
  state.families.B.status = 'missing';
  const later = planBuild({ config: cfg, state, shas: next, published, tool: TOOL });
  assert.equal(later.rows.find((r) => r.fam.name === 'B').isNewProblem, false);
});

test('a family declared in families.json but absent upstream is reported and never built', () => {
  const cfg = config([fam('A'), fam('Ghost')]);
  const plan = planBuild({ config: cfg, state: null, shas: upstream(cfg, { gone: ['Modified Fonts/Ghost/Ghost-Regular.ttf'] }),
    published: new Map(), tool: TOOL });
  assert.deepEqual(names(plan, 'build'), ['A']);
  const ghost = plan.rows.find((r) => r.fam.name === 'Ghost');
  assert.equal(ghost.action, 'skip');
  assert.equal(ghost.isNewProblem, true);
});

test('a family removed from families.json is retired from the catalog', () => {
  const cfg = config([fam('A'), fam('B')]);
  const before = config([fam('A'), fam('B'), fam('C')]);
  const shas = upstream(before);
  const state = stateAfter(before, shas);
  const plan = planBuild({ config: cfg, state, shas, published: publishedAfter(state), tool: TOOL });
  assert.deepEqual(plan.retired, ['C']);
  assert.deepEqual(names(plan, 'keep'), ['A', 'B']);
});

test('a run that retires nothing keeps what families.json no longer declares', () => {
  const gone = { name: 'C', title: 'C', files: [{ name: 'C_6.cpfont' }] };
  const catalog = { version: 1, families: [{ name: 'A' }, gone] };
  const cfg = config([fam('A'), fam('B')]);
  assert.deepEqual(carriedOver(cfg, catalog), [gone]);
  assert.deepEqual(carriedOver(cfg, catalog).map((f) => f.name), ['C'], 'nothing else is touched');
  assert.deepEqual(carriedOver(cfg, null), [], 'no catalog yet');
  assert.deepEqual(carriedOver(config([fam('A'), fam('B'), fam('C')]), catalog), []);
});

test('a family that failed to build is tried again every run, and reported once per input', () => {
  const cfg = config();
  const shas = upstream(cfg);
  const state = stateAfter(cfg, shas, ['A', 'C']);
  state.families.B = { ...state.families.A, fingerprint: familyFingerprint(cfg, fam('B'), shas, TOOL), status: 'failed', output: {} };
  const published = publishedAfter(state);

  // Retried (it may have been a one-off failure), but not new: the input is
  // the one that was already reported.
  const sameInput = planBuild({ config: cfg, state, shas, published, tool: TOOL });
  assert.deepEqual(names(sameInput, 'build'), ['B']);
  assert.equal(sameInput.rows.find((r) => r.fam.name === 'B').problem, 'failed');
  assert.equal(sameInput.rows.find((r) => r.fam.name === 'B').isNewProblem, false);

  const newInput = planBuild({
    config: cfg, state, shas: upstream(cfg, { changed: ['Modified Fonts/B/B-Italic.ttf'] }), published, tool: TOOL,
  });
  assert.deepEqual(names(newInput, 'build'), ['B']);
  assert.equal(newInput.rows.find((r) => r.fam.name === 'B').isNewProblem, true, 'still failing on new input is worth a look');
});

test('a family that failed after being published is retried, keeping its last good output on record', () => {
  const cfg = config();
  const shas = upstream(cfg);
  const state = stateAfter(cfg, shas);
  const published = publishedAfter(state);
  state.families.B.status = 'failed';
  const plan = planBuild({ config: cfg, state, shas, published, tool: TOOL });
  assert.deepEqual(names(plan, 'keep'), ['A', 'C']);
  const b = plan.rows.find((r) => r.fam.name === 'B');
  assert.equal(b.action, 'build');
  assert.equal(b.problem, 'failed');
  assert.deepEqual(Object.keys(b.prev.output), ['B_6.cpfont', 'B_14.cpfont'], 'what readers can still be served');
});

test('changing the sizes or the tool version rebuilds every family', () => {
  const cfg = config();
  const shas = upstream(cfg);
  const base = familyFingerprint(cfg, fam('A'), shas, TOOL);
  assert.equal(familyFingerprint({ ...cfg, sizes: [6, 14, 18] }, fam('A'), shas, TOOL) === base, false);
  assert.equal(familyFingerprint({ ...cfg, previewSizes: [12] }, fam('A'), shas, TOOL) === base, false);
  assert.equal(familyFingerprint(cfg, fam('A'), shas, '0.9.2') === base, false);
  assert.equal(familyFingerprint(cfg, fam('A'), upstream(cfg), '0.9.1'), base, 'identical input, identical fingerprint');
});

test('--force rebuilds every family', () => {
  const cfg = config();
  const shas = upstream(cfg);
  const state = stateAfter(cfg, shas);
  const plan = planBuild({ config: cfg, state, shas, published: publishedAfter(state), tool: TOOL, force: true });
  assert.deepEqual(names(plan, 'build'), ['A', 'B', 'C']);
});

test('--only builds the listed families and retires nothing', () => {
  const cfg = config([fam('A'), fam('B')]);
  const before = config([fam('A'), fam('B'), fam('C')]);
  const shas = upstream(before);
  const state = stateAfter(before, shas);
  const plan = planBuild({ config: cfg, state, shas, published: publishedAfter(state), tool: TOOL, only: new Set(['A']) });
  assert.deepEqual(names(plan, 'build'), ['A']);
  assert.deepEqual(names(plan, 'keep'), ['B']);
  assert.deepEqual(plan.retired, []);

  const fresh = planBuild({ config: cfg, state: null, shas: upstream(cfg), published: new Map(), tool: TOOL, only: new Set(['B']) });
  assert.deepEqual(names(fresh, 'build'), ['B']);
  assert.deepEqual(names(fresh, 'skip'), ['A']);
});

test('the fingerprint of a family that is not pinned is what it has always been', () => {
  const cfg = config();
  assert.equal(familyFingerprint(cfg, fam('A'), upstream(cfg), TOOL), '56b8327b5f3e69578d0ece03a82e57eeb1ab2a50c7bffc4a174e35fe213431da');
});

const HEX = (seed) => createHash('sha256').update(seed).digest('hex');
// A family built from a repository of its own, at a fixed commit: nothing of
// it is read from the tree every other family is read from.
const pin = (name, extra = {}) => fam(name, {
  upstream: 'some/fonts', upstreamRef: 'abc123',
  sha256: { regular: HEX(name + ' Regular'), bold: HEX(name + ' Bold'), license: HEX(name + ' license') }, ...extra,
});

test('a pinned family is fingerprinted by what it declares, not by the tree', () => {
  const [p] = config([pin('P')]).families;
  const cfg = config([p]);
  const base = familyFingerprint(cfg, p, new Map(), TOOL);
  assert.equal(familyFingerprint(cfg, p, new Map(), TOOL), base);
  const other = (patch) => familyFingerprint(cfg, { ...p, ...patch }, new Map(), TOOL);
  assert.notEqual(other({ upstreamRef: 'def456' }), base);
  assert.notEqual(other({ sha256: { ...p.sha256, regular: HEX('other') } }), base);
  assert.notEqual(other({ sha256: { ...p.sha256, license: HEX('other') } }), base);
  assert.equal(other({ tags: ['low-vision'] }), base, 'a tag changes nothing in the output');

  // Built on the first run, although the tree says nothing about it.
  const empty = new Map();
  assert.deepEqual(names(planBuild({ config: cfg, state: null, shas: empty, published: new Map(), tool: TOOL }), 'build'), ['P']);
  // Without the hash of its Regular face there is nothing to check it against.
  const hashless = config([fam('P', { upstream: 'some/fonts', upstreamRef: 'abc123' })]);
  const row = planBuild({ config: hashless, state: null, shas: empty, published: new Map(), tool: TOOL }).rows[0];
  assert.equal(row.action, 'skip');
  assert.equal(row.problem, 'missing');
});

test('tags and former names do not rebuild a family', () => {
  const tagged = config([fam('A', { tags: ['dyslexia'], renamedFrom: ['Z'] }), fam('B'), fam('C')]);
  const shas = upstream(tagged);
  const state = stateAfter(tagged, shas);
  const plan = planBuild({ config: tagged, state, shas, published: publishedAfter(state), tool: TOOL });
  assert.deepEqual(names(plan, 'keep'), ['A', 'B', 'C']);
});

test('an entry that does not validate is kept as published, reported, and never built', () => {
  const cfg = config();
  const shas = upstream(cfg);
  const state = stateAfter(cfg, shas);
  const published = publishedAfter(state);
  const reason = 'tag "friendly" is not one of dyslexia, low-vision, literacy';
  const invalid = new Map([['B', reason]]);
  const plan = planBuild({ config: cfg, state, shas, published, tool: TOOL, invalid, force: true });
  const b = plan.rows.find((r) => r.fam.name === 'B');
  assert.equal(b.action, 'keep', 'not even --force builds it');
  assert.equal(b.problem, 'invalid');
  assert.equal(b.reason, reason);
  assert.equal(b.isNewProblem, true);
  assert.deepEqual(plan.retired, []);
  assert.deepEqual(names(plan, 'build'), ['A', 'C']);

  // Reported as new once: the state says this entry was already rejected.
  state.families.B.status = 'invalid';
  const later = planBuild({ config: cfg, state, shas, published, tool: TOOL, invalid });
  assert.equal(later.rows.find((r) => r.fam.name === 'B').isNewProblem, false);

  // Nothing published under its name: nothing to keep.
  const fresh = planBuild({ config: cfg, state: null, shas, published: new Map(), tool: TOOL, invalid });
  const unbuilt = fresh.rows.find((r) => r.fam.name === 'B');
  assert.equal(unbuilt.action, 'skip');
  assert.equal(unbuilt.problem, 'invalid');
  assert.equal(unbuilt.reason, reason);
});

test('a family that may not carry its name is kept as published, and never built again', () => {
  const cfg = config();
  const shas = upstream(cfg);
  const state = stateAfter(cfg, shas);
  const reason = 'WPLuthor uses a Reserved Font Name of its licence (declared: WP Luthor): …';
  const plan = planBuild({ config: cfg, state, shas, published: publishedAfter(state), tool: TOOL, rfn: new Map([['B', reason]]) });
  const b = plan.rows.find((r) => r.fam.name === 'B');
  assert.equal(b.action, 'keep');
  assert.equal(b.problem, 'rfn');
  assert.equal(b.reason, reason);
  assert.equal(b.isNewProblem, true);
  assert.deepEqual(names(plan, 'keep'), ['A', 'B', 'C']);
});

test('a renamed family retires its old name once the new one is published', () => {
  const cfg = config([fam('Verano', { renamedFrom: ['Lato'] }), fam('C')]);
  const retire = ({ planRetired = ['Lato'], undeclared = [], built = new Set(), catalogNames = new Set(), full = true } = {}) =>
    toRetire({ config: cfg, planRetired, undeclared, built, catalogNames, full });
  assert.deepEqual(retire({ built: new Set(['Verano']) }), ['Lato']);
  assert.deepEqual(retire({}), [], 'neither built nor in the catalogue: Lato stays for its users');
  assert.deepEqual(retire({ catalogNames: new Set(['Verano']) }), ['Lato']);
  assert.deepEqual(retire({ full: false }), []);
  // A name nobody renames from goes as before; the union is sorted and single.
  assert.deepEqual(retire({ planRetired: ['C', 'Lato'], undeclared: ['C'] }), ['C']);
});

test('only a hinted family that this run builds gets a conf of its own', () => {
  const cfg = config([fam('WPGalatians', { hinting: 'auto' }), fam('AtkinsonHyperlegible'), fam('Light', { hinting: 'light' })]);
  // CrossGlyph resolves every conf in the folder against the fonts on disk: one
  // for a family whose sources an incremental run did not download fails all.
  assert.deepEqual(familyConfs(cfg, ['AtkinsonHyperlegible']), {});
  assert.deepEqual(familyConfs(cfg, ['AtkinsonHyperlegible', 'WPGalatians']), { WPGalatians: 'auto' });
  assert.deepEqual(familyConfs(cfg, ['WPGalatians', 'Light']), { WPGalatians: 'auto', Light: 'light' });
});
