#!/usr/bin/env node
// Regenerate families.json from the WP-Fonts repo tree. A folder that ships a
// Regular face and a license becomes a family; an entry already there keeps
// its curated title, description and build settings (hinting), with its
// styles re-read from upstream. The reading of the tree is lib/resync.mjs;
// this is the command around it.
//
// Usage: node scripts/gen-families.mjs [--dry-run] [--prune]
//
//   --dry-run  report what would change, write nothing
//   --prune    also drop the entries whose folder is gone upstream
//
// Exits 1 while families.json disagrees with upstream (an entry whose folder
// or Regular face is gone), so that cannot pass unnoticed.
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchTree } from './lib/github-tree.mjs';
import { sourceFile } from './lib/plan.mjs';
import { resync } from './lib/resync.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DRY = process.argv.includes('--dry-run');
const PRUNE = process.argv.includes('--prune');

// Folders the generic rules cannot read. `name`: a stem another family
// already uses (upstream names two fonts "WPSuperlegible"); `title`: one the
// folder name does not give; `files`: a face spelled against the rule;
// `licenseUrl`: a folder that ships no license file, where the license text
// is taken from instead (each one checked against the copyright the font
// itself carries).
const GOOGLE_FONTS = 'https://raw.githubusercontent.com/google/fonts/main/ofl';
const OVERRIDES = {
  'Modified Fonts/Atkinson Hyperlegible Mono - WP Superlegible Mono': { files: { italic: 'WPSuperlegibleMono-Italic.ttf' } },
  'Modified Fonts/Atkinson Hyperlegible Next - WP Superlegible': { name: 'WPSuperlegibleNext' },
  'Unmodified Fonts/Agrave Pro': { title: 'Agràve Pro' },
  'Unmodified Fonts/Asap Sharp': { licenseUrl: `${GOOGLE_FONTS}/asapsharp/OFL.txt` },
  'Unmodified Fonts/BreezeSans': { title: 'Breeze Sans' },
  'Unmodified Fonts/Irradiant': { licenseUrl: 'https://raw.githubusercontent.com/psb1558/Irradiant-font/master/OFL.txt' },
  'Unmodified Fonts/Joan': { licenseUrl: `${GOOGLE_FONTS}/joan/OFL.txt` },
  'Unmodified Fonts/Kufam': { licenseUrl: `${GOOGLE_FONTS}/kufam/OFL.txt` },
  'Unmodified Fonts/Questrial': { licenseUrl: `${GOOGLE_FONTS}/questrial/OFL.txt` },
  'Unmodified Fonts/Teachers': { licenseUrl: `${GOOGLE_FONTS}/teachers/OFL.txt` },
};

// ---- main ------------------------------------------------------------------

const config = JSON.parse(await readFile(join(ROOT, 'families.json'), 'utf8'));
const shas = fetchTree(config.upstream, config.upstreamRef);
const folders = new Map(); // 'Modified Fonts/<folder>' -> [files]
for (const path of shas.keys()) {
  const m = path.match(/^(Modified Fonts|Unmodified Fonts)\/([^/]+)\/([^/]+)$/);
  if (!m) continue;
  const source = `${m[1]}/${m[2]}`;
  if (!folders.has(source)) folders.set(source, []);
  folders.get(source).push(m[3]);
}

const out = resync(config, folders, OVERRIDES);
const spelled = (styles) => styles.map(([style]) => style).join(', ');

console.log(`upstream ${config.upstream}@${config.upstreamRef}: ${folders.size} folders; families.json declares ${config.families.length} families`);
console.log(`pinned families (not read from ${config.upstream}): ${out.pinned.length}`);
console.log(`new families: ${out.fresh.length}`);
for (const f of out.fresh) {
  console.log(`  + ${f.name}  "${f.title}"  [${Object.keys(f.files).join(', ')}]  ${f.licenseFile}${f.licenseUrl ? ' (license elsewhere)' : ''}`);
}
console.log(`families whose styles upstream changed: ${out.restyled.length}`);
for (const r of out.restyled) console.log(`  ~ ${r.name}: ${spelled(r.now)} (was ${spelled(r.was) || 'none'})`);
console.log(`skipped folders: ${out.skipped.length}`);
for (const s of out.skipped) console.log(`  - ${s}`);
console.log(`entries no longer backed upstream: ${out.stale.length + out.broken.length}`);
for (const f of out.stale) console.log(`  STALE  ${f.name} -> ${f.source}${PRUNE ? '  (dropped)' : ''}`);
for (const f of out.broken) console.log(`  BROKEN ${f.name}: ${sourceFile(f, 'Regular')} is not in ${f.source}`);
console.log(`existing families found as declared: ${out.read.size - out.restyled.length}, not recognised by the rules: ${out.unread.length}`);
for (const f of out.unread) console.log(`  UNREAD ${f.name}: ${sourceFile(f, 'Regular')} is not a Regular face for these rules`);

if (!DRY) {
  const byName = new Map(config.families.map((f) => [f.name, f]));
  for (const { name, now } of out.restyled) byName.get(name).files = Object.fromEntries(now);
  config.families = config.families.filter((f) => !(PRUNE && out.stale.includes(f)));
  config.families = [...config.families, ...out.fresh];
  if (out.fresh.length || out.restyled.length || (PRUNE && out.stale.length)) {
    await writeFile(join(ROOT, 'families.json'), JSON.stringify(config, null, 2) + '\n');
    console.log(`families.json now has ${config.families.length} families`);
  } else {
    console.log('families.json unchanged');
  }
}
// Left for a human decision, these must not pass as a clean resync.
process.exitCode = out.stale.length + out.broken.length ? 1 : 0;
