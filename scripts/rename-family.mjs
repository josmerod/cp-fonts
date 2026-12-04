#!/usr/bin/env node
// Rename a family in families.json. The reader shows a family by its `name`,
// and under the OFL a converted font may not carry a Reserved Font Name of
// its licence: a family that does is renamed here. `renamedFrom` keeps the
// name its readers have, so the build retires the old files only once the new
// name is published.
//
// Usage: node scripts/rename-family.mjs <from> <to> --description "<text>" [--title "<text>"] [--dry-run]
//
//   --description  what the catalog says of the family under its new name
//                  (required: the old text usually names the old name)
//   --title        the name the reader lists; <to> when not given
//   --dry-run      print the entry as it would be written; change nothing
//
// Exits 2 on a wrong command line, 1 when the rename cannot be made.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renameFamily, validateConfig } from './lib/families.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const USAGE = 'usage: node scripts/rename-family.mjs <from> <to> --description "<text>" [--title "<text>"] [--dry-run]';

const argv = process.argv.slice(2);
const OPTIONS = ['--description', '--title'];
const value = (flag) => { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] : undefined; };
// The two names: what is neither an option nor the text of one.
const [from, to] = argv.filter((a, i) => !a.startsWith('--') && !OPTIONS.includes(argv[i - 1]));
const description = value('--description');
const title = value('--title');
const DRY = argv.includes('--dry-run');

if (!from || !to) { console.error(USAGE); process.exit(2); }
if (!description || !description.trim()) {
  console.error('--description is required: the catalog says of the family what it says here, and the old text names the old name');
  process.exit(2);
}

const file = join(ROOT, 'families.json');
let config;
try {
  config = renameFamily(JSON.parse(await readFile(file, 'utf8')), from, to, { title, description });
} catch (e) { console.error(e.message); process.exit(1); }
// The new name may be one an earlier entry claims, or taken: the entry has to
// stand on its own before it is written.
const invalid = validateConfig(config).get(to);
if (invalid) { console.error(`the renamed entry would not validate: ${invalid.join('; ')}`); process.exit(1); }

if (DRY) {
  console.log(JSON.stringify(config.families.find((f) => f.name === to), null, 2));
} else {
  // The way gen-families.mjs writes it, so a resync does not reformat it.
  await writeFile(file, JSON.stringify(config, null, 2) + '\n');
  console.log(`${from} is now ${to}: ${config.families.length} families, ${from} retired by the build once ${to} is published`);
}
