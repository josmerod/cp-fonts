# cp-fonts accessibility families Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tag the accessibility families, add Atkinson Hyperlegible (2020) from a pinned source, make the build refuse reserved names, and rename the 22 families whose names belong to their originals' authors (owner's option A).

**Architecture:** Everything testable goes into `scripts/lib/` as pure functions: a validator and rename helper (`families.mjs`), the pinned fingerprint and the retirement rule (`plan.mjs`), the Reserved Font Name parser and decision (`license.mjs`), and the resync's classification (`resync.mjs`). `build-fonts.mjs`, `gen-families.mjs` and the new `rename-family.mjs` only call them. The data change is `families.json` only; CI builds, publishes and commits the catalogue after the merge.

**Tech Stack:** Node 22 (`node:test`, `node:assert/strict`), no dependencies; CrossGlyph 0.9.1 for the local trial; GitHub Actions unchanged.

**Spec:** `docs/superpowers/specs/2026-12-03-accessibility-families-design.md` (option A of "Reserved names").

## Global Constraints

- Branch `feat/accessibility-families` off `main` (`0b88e52`). Nothing is committed, pushed or merged until the owner says so; the commit steps are the proposed series.
- Conventional Commits, subject at most 50 characters, imperative, English.
- `node scripts/build-fonts.mjs` is never run in the real repository except with `--report`. Every build trial happens in the worktree copy of Task 9 (`--only`, `--catalog-only`, then one full run).
- `node scripts/gen-families.mjs` writes unless `--dry-run`: only `--dry-run` in the real repository.
- The fingerprint of a family that is not pinned must not change: 325 published families must not be rebuilt for this. Pinned by the golden test of Task 2.
- An invalid family, or one that fails the reserved-name check, is treated like a failed build: reported by name, never built, its previous entry and files kept. Only leaving `families.json` retires a family, and a renamed family's old name is retired only once the new name is published.
- CI gets no pull-request trigger. The workflow file is not touched.
- Catalogue `version` stays 1; `tags` and `previousNames` are additive.
- Every download of a pinned family is checked against the declared sha256; nothing of a pinned family is used unchecked.
- Tests: `node --test tests/*.test.mjs` (Git Bash expands the glob); 35 pass before this plan.

## Review Focus

1. A `sha256` typed wrong (not 64 hex characters) would fail the family on every run with a message about a mismatch. Pinned in Task 1: the validator names the key, and the message says it is not a sha256.
2. A tag removed from `families.json` would linger in a kept catalogue entry. Pinned in Task 9: the `--catalog-only` mutation check shows it gone.
3. A rename whose family then fails to build would retire the old name and lose the family. Pinned in Task 2: `toRetire` keeps the old name unless the new one is published.
4. A renamed family without a `files` map would look for files that do not exist, and the resync would add the folder again under its old name. Pinned in Task 4: the resync matches it through `renamedFrom` and writes the map; Task 9's dry run counts it as found.
5. A family declared new under a reserved name while `rfnStrict` is false. Pinned in Task 3 (`rfnDecision` returns `fail` for an unpublished name) and in Task 8 against the repository's own data.

---

### Task 1: Validation and catalogue fields

**Files:**
- Modify: `scripts/lib/plan.mjs` (exports only)
- Create: `scripts/lib/families.mjs`
- Test: `tests/families.test.mjs`

**Interfaces:**
- Produces in `plan.mjs`: `TAGS = ['dyslexia', 'low-vision', 'literacy']`; `NAME_RE = /^[A-Za-z0-9_-]+$/`; `isPinned(fam): boolean` (true when the family has `upstream` or `upstreamRef`); `catalogExtras(fam): { tags?: string[], previousNames?: string[] }` (a key only when its array is non-empty; `previousNames` comes from `renamedFrom`).
- Produces in `families.mjs`: `validateFamily(fam, { names, claimedBy }): string[]`; `validateConfig(config): Map<string, string[]>` (only families with errors, in declaration order); `checkDownload(file, bytes, declared): string | null`; `renameFamily(config, from, to, { title, description }): config` (new object; throws `Error`).

- [ ] **Step 1: Write the failing tests** in `tests/families.test.mjs`, style of `tests/plan.test.mjs`, with these assertions:

  `catalogExtras`: `{}` for a plain family; `{ tags: ['dyslexia'], previousNames: ['B'] }` for one with both; `{}` for `tags: []`.

  `isPinned`: false plain; true with `upstream`; true with `upstreamRef`; false with `sha256` only.

  `validateConfig`, first error of each family (helper `errors(families)` returning `[name, firstError]` pairs):
  - name `Bad Name` → matches `/must match \[A-Za-z0-9_-\]\+/`;
  - two entries named `A` → second gives exactly `name "A" is declared twice`;
  - `tags: ['friendly']` → matches `/friendly/` and `/dyslexia, low-vision, literacy/`;
  - `sha256` without `upstream`/`upstreamRef` → matches `/pinned family/`;
  - pinned without `sha256` → matches `/sha256\.regular/`; with `regular` only → `/sha256\.license/`;
  - pinned with `sha256.thin` → `/sha256 has "thin"/`; with `regular: 'zz'` → `/is not a sha256/`;
  - pinned with 64-hex `regular` and `license` → `validateConfig` returns an empty `Map`;
  - `renamedFrom: ['Bad Name']` → `/renamedFrom/`; `renamedFrom: ['B']` with `B` declared → `/is a family's current name/`; `Z` claimed by two families → second matches `/also claimed by/;
  - `rfnOverride: true` and `rfnOverride: ''` → `/rfnOverride must be a non-empty sentence/`; a sentence passes.

  `checkDownload`: `null` when the sha256 of `bytes` equals `declared`; `'<file> has no declared sha256'` when `declared` is undefined; a message starting `<file>: sha256 ` otherwise.

  `renameFamily` on `[Lato, B]` → `Verano` with `title: 'Verano'`: two families still; first is `name`/`title` `Verano`, `renamedFrom: ['Lato']`, the rest of the entry kept (`files`, `source`); the input object unchanged. A second rename `Verano → Sol` gives `renamedFrom: ['Lato', 'Verano']`. Throws: unknown `from` (`/not in families.json/`), `to` already declared (`/already another family/`), `to: 'Bad Name'` (`/\[A-Za-z0-9_-\]\+/`), `to` equal to `from` (`/is already its name/`).

- [ ] **Step 2: Run: `node --test tests/families.test.mjs` — fails: cannot import `families.mjs`**

- [ ] **Step 3: Implement the four exports in `plan.mjs` and the four functions in `families.mjs`**

  `validateFamily` receives `names` (every current name, for the "current name" rule) and `claimedBy` (Map earlier name → family name, filled in declaration order by `validateConfig`). Error texts, exact:
  `name "<n>" must match [A-Za-z0-9_-]+ (the reader cannot show it)` · `name "<n>" is declared twice` · `tag "<t>" is not one of dyslexia, low-vision, literacy` · `sha256 is for a pinned family: give it its own upstream or upstreamRef` · `a pinned family must declare sha256.regular` · `a pinned family must declare sha256.license` · `sha256 has "<key>", a file the family does not fetch` · `sha256 of <key> is not a sha256` · `renamedFrom "<n>" must match [A-Za-z0-9_-]+` · `renamedFrom "<n>" is a family's current name` · `renamedFrom "<n>" is also claimed by <family>` · `rfnOverride must be a non-empty sentence`.
  `checkDownload` hashes with `node:crypto` sha256 hex.
  `renameFamily` copies the entry, sets `name`, `title` (default `to`) and `description` when given, pushes `from` onto `renamedFrom`.

- [ ] **Step 4: Run: `node --test tests/families.test.mjs` — pass; then the whole suite — 35 + the new tests pass**

- [ ] **Step 5: Commit (after the owner's OK)**

```bash
git add scripts/lib/plan.mjs scripts/lib/families.mjs tests/families.test.mjs
git commit -m "feat: validate families and catalogue fields"
```

---

### Task 2: Pinned fingerprint and the retirement rule

**Files:**
- Modify: `scripts/lib/plan.mjs`
- Test: `tests/plan.test.mjs`

**Interfaces:**
- Consumes: `isPinned`, `catalogExtras` (Task 1).
- Produces: `familyFingerprint(config, fam, shas, tool)` unchanged signature; `planBuild({ …, invalid = new Map(), rfn = new Map() })` where both maps are `Map(name → reason)`; a new row shape `problem: 'invalid' | 'rfn'` with `reason`; `toRetire({ config, planRetired, undeclared, built, catalogNames, full }): string[]`.

- [ ] **Step 1: Write the failing tests** (append to `tests/plan.test.mjs`):

  Golden: `familyFingerprint(cfg, fam('A'), upstream(cfg), TOOL)` equals `56b8327b5f3e69578d0ece03a82e57eeb1ab2a50c7bffc4a174e35fe213431da`.

  Pinned (family `P` with `upstream: 'some/fonts'`, `upstreamRef: 'abc123'`, `sha256: { regular, bold, license }` of 64-hex values): the fingerprint with an empty tree is equal to itself, differs when `upstreamRef` or `sha256.regular` changes, is equal when `tags` are added; `planBuild` with an empty tree lists `P` under `build`; without `sha256.regular` the row is `skip` with problem `missing`.

  Tags and `renamedFrom` on a family that is recorded as built: still `keep`.

  Rejected rows: `invalid: new Map([['B', 'tag "friendly" …']])` on a built state → `B` is `keep`, `problem` `invalid`, `reason` that text, `isNewProblem` true, `plan.retired` empty; with `state.families.B.status = 'invalid'` → `isNewProblem` false; a new family in `invalid` is `skip`. Same shape with `rfn` gives problem `rfn`.

  `toRetire`: with a family `Verano` having `renamedFrom: ['Lato']`: `['Lato']` when `built` has `Verano`; `[]` when it does not and the catalogue lacks `Verano`; `['Lato']` when the catalogue has `Verano`; `[]` when `full` is false; a name nobody renames from (`C`) is retired as before.

- [ ] **Step 2: Run: `node --test tests/plan.test.mjs` — the new tests fail, the golden passes**

- [ ] **Step 3: Implement in `plan.mjs`**

  `familyFingerprint`: for a pinned family `files` holds `[style, fam.sha256[style] || null]`, `license` holds `fam.sha256.license || null` in place of the blob sha, and the hashed object gains `upstream` and `upstreamRef`; for any other family the hashed object is byte-identical to today's (the new keys are spread in only for a pinned family).
  `planBuild`: after the row is created, `invalid` or `rfn` for the name sets `problem`, `reason`, and `action` to `keep` when a record exists, else `skip`; nothing else runs for that row.
  `toRetire`: the union of `planRetired` and `undeclared` when `full`, sorted, minus each name that some family's `renamedFrom` claims while that family is neither in `built` nor in `catalogNames`; `[]` when not `full`.

- [ ] **Step 4: Run the suite — all pass**

- [ ] **Step 5: Commit (after the owner's OK)**

```bash
git add scripts/lib/plan.mjs tests/plan.test.mjs
git commit -m "feat: fingerprint a pinned family by its hashes"
```

---

### Task 3: Reserved Font Names

**Files:**
- Modify: `scripts/lib/license.mjs`
- Test: `tests/license.test.mjs`

**Interfaces:**
- Produces: `reservedFontNames(text): string[]`; `reservedNameHits(name, text): string[]` (the declared names the family name collides with); `rfnDecision({ name, text, strict, published, override }): 'ok' | 'fail' | 'kept'`; `rfnMessage(name, hits): string`.

- [ ] **Step 1: Write the failing tests**

  `reservedFontNames`, one assertion per header shape (verbatim from the catalogue's licence files):
  - `… (http://www.sil.org/), with Reserved Font Name "Andika".` → `['Andika']`
  - `with Reserved Font Name 'Sanchez'.` → `['Sanchez']`
  - `with reserved font name\nWP Unoriginal.` → `['WP Unoriginal']`
  - `with Reserved Font Names "Alegreya" and "Alegreya Sans".` → both
  - `with Reserved Font Name: Marta.` → `['Marta']`
  - `with Reserved Font Name “Curly”.` → `['Curly']`
  - `with Reserved Font Names "WP MS", including subfamilies: "A", "N".` → `['WP MS']`
  - two lines, `"RevReading Lexend"` then `"WP Luthor"` → both
  - the licence body's definition sentence (`"Reserved Font Name" refers to any names specified as such…`) → `[]`
  - `''` and `null` → `[]`

  `reservedNameHits`:
  - `'WPLuthor'`, `'wpluthor'`, `'WP Luthor'`, `'WPLuthorBold'` against `"WP Luthor"` → `['WP Luthor']`
  - `'WPXluthor'` → `['WP Luthor']` (the word `luthor`)
  - `'SomethingElse'` → `[]`
  - `'WPMSA'` against `"WP MS", including subfamilies…` → `['WP MS']`
  - `'GentiumBook'` against `"Gentium"` → `['Gentium']`
  - `'Silabario'` against `"SIL"` → `['SIL']`
  - `'MyTextFont'` against `"Text"` → `[]` (`text` is not a reserved word)
  - `'NiceTextSans'` against `"Text Sans"` → `['Text Sans']` (a whole name of two words)

  `rfnDecision` on `'WPLuthor'` with that licence: `fail` strict and published; `kept` when not strict and published; `fail` when not strict and not published; `ok` with an `override` sentence; `ok` for another name; `ok` with `text: null`.

  `rfnMessage('WPLuthor', ['WP Luthor'])` equals `` "WPLuthor uses a Reserved Font Name of its licence (declared: WP Luthor): a rasterized family needs another name or an `rfnOverride`" ``.

- [ ] **Step 2: Run: `node --test tests/license.test.mjs` — fails: no export named `reservedFontNames`**

- [ ] **Step 3: Implement in `license.mjs`**

  Parser: a declaration is a line matching `/\bwith\s+reserved\s+font\s+names?\b\s*:?\s*(.*)/i`; an empty remainder takes the next non-blank line; the remainder is cut at `including subfamilies` or `Based on`; quoted spans (`"…"`, `'…'`, `“…”`, `‘…’`) are the names; otherwise the head up to the first sentence end (`.\s`, a final `.`, `;\s`, `\s+All\s+Rights`) split on ` and ` and `,`, stripped of ` .;:`. Normalisation: lower case, no spaces, hyphens or underscores. A collision: equal to a reserved name; contains a reserved name written with a space in it; or contains a word of a reserved name of three letters or more, other than `sans`, `serif`, `mono`, `text`, `font`. Decision: `kept` when not strict and published; `fail` on a hit otherwise; `ok` without a hit, with an `override`, or without text.

- [ ] **Step 4: Run the suite — all pass**

- [ ] **Step 5: Commit (after the owner's OK)**

```bash
git add scripts/lib/license.mjs tests/license.test.mjs
git commit -m "feat: parse reserved font names"
```

---

### Task 4: The resync as a pure function

**Files:**
- Create: `scripts/lib/resync.mjs`
- Modify: `scripts/gen-families.mjs` (becomes the command-line around it; `OVERRIDES` stays in the script)
- Test: `tests/resync.test.mjs`

**Interfaces:**
- Consumes: `sourceFile`, `STYLES`, `isPinned` (Tasks 1–2).
- Produces: `resync(config, folders, overrides): { fresh: object[], restyled: { name, was: [style, file][], now: [style, file][] }[], skipped: string[], stale: object[], broken: object[], unread: object[], read: Set<object>, pinned: object[] }`; `folders` is `Map(source → file names[])`, as the script derives it from the tree.

- [ ] **Step 1: Write the failing tests** in `tests/resync.test.mjs`, with `folders` built from arrays like `['Unmodified Fonts/Lato', ['Lato-Regular.ttf', 'Lato-Bold.ttf', 'OFL.txt']]`:

  - a folder with a Regular face and a licence is `fresh` when undeclared, `read` when declared with its `files`; `stale`, `broken`, `unread` empty.
  - a declared family whose folder is gone is `stale`; whose Regular file is gone, `broken`.
  - a renamed family with a `files` map is `read`, not `fresh`, not `restyled`; without a `files` map it is `read` and `restyled` with `now` the folder's styles and `was` empty.
  - a pinned family is in `pinned`, and in none of `stale`, `broken`, `unread`.
  - an override `name` is used for a `fresh` entry; `licenseUrl` from an override lands on the entry.

- [ ] **Step 2: Run: `node --test tests/resync.test.mjs` — fails: cannot find `resync.mjs`**

- [ ] **Step 3: Move the classification into `resync.mjs`**

  `styleOf`, `stylesOf`, `familiesOf`, `declaredStyles`, `LICENSE_RE`, `OFL_BY_NAME_RE` move with it. The entry match gains a second rule: a family of the same `source` whose `renamedFrom` contains a name whose default Regular file (`<name>-Regular.ttf`) is the folder's base face. The function never mutates `config`. `gen-families.mjs` prints from the result, adds `pinned families (not read from <upstream>): N` on its own line, applies `restyled` (`entry.files = Object.fromEntries(now)`), appends `fresh`, prunes `stale`, and exits 1 only for `stale` or `broken`.

- [ ] **Step 4: Run the suite — all pass; `node --check scripts/gen-families.mjs`**

- [ ] **Step 5: Commit (after the owner's OK)**

```bash
git add scripts/lib/resync.mjs scripts/gen-families.mjs tests/resync.test.mjs
git commit -m "feat: classify the resync in a pure function"
```

---

### Task 5: Wiring the build

**Files:**
- Modify: `scripts/build-fonts.mjs`

**Interfaces:**
- Consumes: everything from Tasks 1–3 (`validateConfig`, `checkDownload`, `catalogExtras`, `isPinned`, `planBuild` with `invalid`/`rfn`, `toRetire`, `reservedNameHits`, `rfnDecision`, `rfnMessage`).
- Produces: the catalogue fields `tags` and `previousNames`; the report lists `invalid`, `rfn`, `held` and the count `rfnKept`.

- [ ] **Step 1: Validation and planning**

  After the `hinting` check: `const invalid = validateConfig(config)` and a log line per invalid family. `planBuild` receives `invalid`.
  After `fetchSources` (so a built family's licence is the one just fetched): for every family, `rfnDecision` with the text of `licenses/<name>-<licenseFile>` when that file exists, `strict: config.rfnStrict ?? true`, `published`: the previous catalogue has the name, `override: fam.rfnOverride`. `fail` puts `rfnMessage` into `rfn`; `kept` names go to `rfnKept`. A family to build that fails is not built, not previewed, and is reported like a failed build with that message. `planBuild` receives `rfn`.

- [ ] **Step 2: Sources**

  In `fetchSources` the raw base is `raw.githubusercontent.com/<fam.upstream || config.upstream>/<fam.upstreamRef || config.upstreamRef>/`. After each download of a pinned family, `checkDownload(src, bytes, fam.sha256[style])` failing sets `error` to that message. The licence download is checked with `fam.sha256.license`; for a pinned family a failed licence download sets `error`, for any other family it stays a note.

- [ ] **Step 3: Compose**

  `retired = toRetire({ config, planRetired: plan.retired, undeclared: undeclared.map(f => f.name), built, catalogNames: new Set(previous.keys()), full })`. The held-back names (`undeclared` minus `retired`) are carried into the catalogue in every run, counted as kept, logged `kept <old> until <new> is published`, and listed in `report.held`.
  A built entry adds `...catalogExtras(fam)` and, for a pinned family, `source: \`${fam.upstream}@${fam.upstreamRef} (${fam.source})\``.
  A kept entry is `{ ...old without tags and previousNames, title, description, source, license, licenseUrl, ...catalogExtras(fam) }`.
  A row with problem `invalid` or `rfn` that was not built: `reason` is `row.reason`; it goes to `report.invalid` or `report.rfn`; the state records `status` as that problem.

- [ ] **Step 4: Summary**

  `summary(report)` adds the sections `Invalid in families.json` and `Reserved Font Names`, the section `Kept until renamed` for `held`, and the line `Reserved Font Names: <n> families are published under a reserved name (rfnStrict <on|off>)`.

- [ ] **Step 5: Verify**

  `node --check scripts/build-fonts.mjs`; `node scripts/build-fonts.mjs --report` in the real repository prints the last run's summary unchanged; the suite passes.

- [ ] **Step 6: Commit (after the owner's OK)**

```bash
git add scripts/build-fonts.mjs
git commit -m "feat: build pinned families, check names"
```

---

### Task 6: Tags, descriptions, pinned Atkinson Hyperlegible

**Files:**
- Modify: `families.json`

- [ ] **Step 1: Look up the pin**

  `gh-as josmerod api "repos/google/fonts/commits?path=ofl/atkinsonhyperlegible&per_page=1" --jq '.[0].sha'` gives the commit. Download `AtkinsonHyperlegible-{Regular,Bold,Italic,BoldItalic}.ttf` and `OFL.txt` from `https://raw.githubusercontent.com/google/fonts/<sha>/ofl/atkinsonhyperlegible/` into a new empty directory under `%TEMP%`, and take their sha256 with `sha256sum`.

- [ ] **Step 2: Edit `families.json` with the Edit tool**

  - Top level, after `device`: `"rfnStrict": false` and `"$rfnNote": "false until the reserved names of the WP-Fonts families are settled (see README, Licenses); new families are checked from day one."`.
  - `tags` added at the end of each entry: `WPLuthor`, `WPOD2`, `WPOD4`, `Cadman` → `["dyslexia"]`; `WPSuperlegibleNext`, `Luciole` → `["low-vision"]`. (`Andika` is tagged in Task 7, with its rename.)
  - `WPSuperlegible.description` → `"Atkinson Hyperlegible Mono: a new monospace face inspired by the Braille Institute's low-vision sans, made for tables and code."`
  - `Luciole.description` → `"Luciole, rasterized: sans with a large x-height by Laurent Bourcellier and Jonathan Perez, made for low-vision readers."`
  - `licenseUrl` on the three families whose original licence google/fonts has: `GoogleSans` → `https://raw.githubusercontent.com/google/fonts/main/ofl/googlesans/OFL.txt`, `LINESeedJP` → `…/ofl/lineseedjp/OFL.txt`, `SourceSerif4` → `…/ofl/sourceserif4/OFL.txt`, each with a `$licenseNote` in the wording the seven others carry. `Cadman`, `Garamontio`, `Minipax` and `Munson` keep what they have (not found at an original distributor on 2026-12-03); the pull request says so.
  - The new entry, appended at the end of `families`, key order as the others:
    ```json
    {
      "name": "AtkinsonHyperlegible",
      "source": "ofl/atkinsonhyperlegible",
      "title": "Atkinson Hyperlegible",
      "description": "Atkinson Hyperlegible: the Braille Institute's low-vision sans of 2020, told apart by shape rather than size.",
      "license": "OFL",
      "licenseFile": "OFL.txt",
      "tags": ["low-vision"],
      "upstream": "google/fonts",
      "upstreamRef": "<sha from step 1>",
      "files": { "regular": "AtkinsonHyperlegible-Regular.ttf", "bold": "AtkinsonHyperlegible-Bold.ttf", "italic": "AtkinsonHyperlegible-Italic.ttf", "bolditalic": "AtkinsonHyperlegible-BoldItalic.ttf" },
      "sha256": { "regular": "<hex>", "bold": "<hex>", "italic": "<hex>", "bolditalic": "<hex>", "license": "<hex>" }
    }
    ```
    The file is written by the tooling as it writes the others: one key per line, 2-space indent.

- [ ] **Step 3: Verify**

  `node -e "const c=require('./families.json');"` parses; `validateConfig` returns an empty `Map` (through the data test of Task 8 once it exists, else a one-liner importing it); `git diff --stat` shows `families.json` only.

- [ ] **Step 4: Commit (after the owner's OK)**

```bash
git add families.json
git commit -m "feat: tag accessibility families, add Atkinson"
```

---

### Task 7: Rename the 22 families

**Files:**
- Create: `scripts/rename-family.mjs`
- Modify: `families.json`

**Interfaces:**
- Consumes: `renameFamily` (Task 1).
- Produces: `node scripts/rename-family.mjs <from> <to> --description "<text>" [--title "<text>"]` rewrites `families.json` with the same formatting `gen-families.mjs` uses; it refuses to run without `--description`.

- [ ] **Step 1: Write the command and try it dry**

  `--dry-run` prints the entry it would write. With `Lato Verano --dry-run --description "Lato, rasterized: …"`: prints the entry with `renamedFrom: ["Lato"]`; `families.json` unchanged (`git diff --stat` empty for it).

- [ ] **Step 2: Rename, in this order, each with `--title` when the name has two words**

  | From | To | Title | Description |
  | --- | --- | --- | --- |
  | Andika | Cartilla | — | Andika, rasterized: SIL's literacy sans, with simple, open letterforms for beginner readers. |
  | BadComic | GagPanel | Gag Panel | Bad Comic, rasterized: hand-lettered comic face by GGBotNet; regular and italic. |
  | Bezovka | Elderberry | — | Bezovka, rasterized: grotesque with an Art Nouveau lean, by Ondřej Trégler (Pils Type). |
  | CabinSketch | Aframe | — | Cabin Sketch, rasterized: hand-drawn sketch variant of Impallari's Cabin; regular and bold. |
  | Charis | Gratia | — | Charis SIL, rasterized: Charter-derived text font by SIL for Latin and Cyrillic. |
  | Cochineal | Kermes | — | Cochineal, rasterized: Michael Sharpe's fork of Crimson (Sebastian Kosch), a garalde book serif for TeX. |
  | Coelacanth | Latimeria | — | Coelacanth, rasterized: Venetian-style book serif honouring Bruce Rogers' Centaur, by Ben Whitmore. |
  | CooperHewitt | East91 | East 91 | Cooper Hewitt, rasterized: the museum's geometric sans, drawn by Village Type. |
  | Flamenco | Taranto | — | Flamenco, rasterized: monoline semi-serif slab with long extenders, by Luciano Vergara (Latinotype). |
  | Gentium | Latium | — | Gentium, rasterized: SIL's book serif for Latin, Cyrillic and Greek. |
  | GentiumBook | LatiumBook | Latium Book | Gentium Book, rasterized: SIL's literate serif in a slightly heavier weight, for Latin, Cyrillic and Greek. |
  | IBMPlexSans | StrandSans | Strand Sans | IBM Plex Sans, rasterized: in its Text weight, IBM's interface sans by Bold Monday. |
  | JosefinSans | LunaSans | Luna Sans | Josefin Sans, rasterized: geometric vintage sans in the 1920s style, by Santiago Orozco. |
  | Kurland | Daugava | — | Kurland, rasterized: grunge sans by GGBotNet; regular and italic. |
  | Lato | Verano | — | Lato, rasterized: warm humanist sans by Łukasz Dziedzic, named after a Polish summer. |
  | Marta | Paloma | — | Marta, rasterized: sturdy serif by Michael Chereda; regular, bold and italic. |
  | Neuton | Axiom | — | Neuton, rasterized: dark, compact serif with a Dutch flavour, by Brian M. Zick. |
  | Raleway | Boardwalk | — | Raleway, rasterized: elegant light sans begun by Matt McInerney, completed by Impallari Type. |
  | Sanchez | Ladrillo | — | Sanchez, rasterized: rounded slab serif in the Rockwell manner, by Daniel Hernández (Latinotype). |
  | Share | Reparto | — | Share, rasterized: square-shouldered sans by Ralph du Carrois, with bold and italics. |
  | Temprano | Madrugada | — | Temprano, rasterized: slab serif by Sergio Navarro; regular and bold. |
  | Turpis | Prodigium | — | Turpis, rasterized: narrow sans by GGBotNet. |

  Then add `"tags": ["literacy"]` to `Cartilla` with the Edit tool.

- [ ] **Step 3: Verify**

  `git diff --stat`: `families.json` plus the new command. A one-liner confirms: 326 families, each of the 22 old names in exactly one `renamedFrom`, no old name still a `name`, `validateConfig` empty, and for each renamed family `reservedNameHits(newName, text of licenses/<old>-<licenseFile>)` is `[]` with the real parser.

- [ ] **Step 4: Commit (after the owner's OK)**

```bash
git add scripts/rename-family.mjs families.json
git commit -m "feat: rename 22 families off reserved names"
```

---

### Task 8: The repository's own data, README, design note

**Files:**
- Create: `tests/catalog-data.test.mjs`
- Modify: `README.md`, `docs/design.md`

- [ ] **Step 1: Write `tests/catalog-data.test.mjs`** (reads `families.json`, `catalog/fonts.json` and `licenses/` from the repository root):

  - `every family in families.json validates`: `validateConfig(config).size` is `0`.
  - `no family new to the catalogue, and no renamed family, uses a reserved name`: for each family not in the catalogue, or with `renamedFrom`, the licence text is `licenses/<renamedFrom[0] || name>-<licenseFile>` when it exists, else `licenses/<name>-<licenseFile>`; `reservedNameHits` is `[]`.
  - `tags come from the vocabulary and Atkinson Hyperlegible is pinned`: every tag in `TAGS`; `AtkinsonHyperlegible` has `upstream`, `upstreamRef` matching `/^[0-9a-f]{40}$/`, and five sha256 values of 64 hex characters.

- [ ] **Step 2: Run the suite — all pass (Task 6 and 7 data are in place)**

- [ ] **Step 3: README**

  Replace the last sentence of "Licenses" with the rule: a converted font is a Modified Version under the OFL and may not carry a Reserved Font Name as the name the reader shows; rename the family (`node scripts/rename-family.mjs`), or record the holder's written agreement in the entry's `rfnOverride` and quote it under "Licenses"; the build checks every family, strictly for new ones. Under "Adding a family", a part "From another repository": the five keys of a pinned entry (`upstream`, `upstreamRef`, `sha256`, with `regular` and `license` required) and that nothing of it is used unchecked. A short "Tags" part: the three values and that they rest on the designers' statements. In the incremental section: a family that is invalid or fails the name check is kept as published and reported; a rename retires the old name once the new one is published. Layout table: `scripts/lib/` lists families, resync and reserved names.

- [ ] **Step 4: `docs/design.md`**

  In "Deferred", replace the "Other open-font sources" bullet with one line pointing at the pinned-family entry; in the catalogue section mention `tags` and `previousNames`.

- [ ] **Step 5: Commit (after the owner's OK)**

```bash
git add tests/catalog-data.test.mjs README.md docs/design.md
git commit -m "test: check the repository's own data"
git commit -m "docs: reserved names, tags and other sources"  # (README and design.md staged on their own)
```

---

### Task 9: Local trial in a worktree copy

**Files:** none in the repository; a disposable worktree at `C:\Users\josem\AppData\Local\Temp\cp-fonts-trial`.

- [ ] **Step 1: Build the copy**

  `git -C <repo> worktree add --detach <trial> HEAD`; apply the working tree's changes: `git -C <repo> diff HEAD | git -C <trial> apply`; copy the untracked files of the change (`scripts/lib/families.mjs`, `scripts/lib/resync.mjs`, `scripts/rename-family.mjs`, `tests/families.test.mjs`, `tests/resync.test.mjs`, `tests/catalog-data.test.mjs`). `git -C <trial> status --short` lists the same files as the real repository.

- [ ] **Step 2: Build the new family**

  In a subshell, `( cd <trial> && node scripts/build-fonts.mjs --only AtkinsonHyperlegible )`. Expected: `AtkinsonHyperlegible: 13 sizes, …`, no `SKIPPED` line, `dist/publish.json` lists 13 files to add and none to remove, `previews/AtkinsonHyperlegible-6.png` and `-14.png` exist; the 6 pt preview is looked at.

- [ ] **Step 3: Catalogue without a build, with a mutation check**

  `( cd <trial> && node scripts/build-fonts.mjs --catalog-only )`. The diff of `catalog/fonts.json` against the previous step is exactly: `tags` on six families already published plus Atkinson, the two descriptions, nothing else; the summary ends with `Reserved Font Names: 173 families are published under a reserved name (rfnStrict off)`. Then remove `tags` from `WPLuthor` in the copy, run again: the tag is gone from the catalogue; restore it.

- [ ] **Step 4: The resync**

  `GH_TOKEN="$(gh auth token --user josmerod)" node scripts/gen-families.mjs --dry-run` in the copy, the token never printed. Expected: `pinned families (not read from Chairzard/WP-Fonts): 1`; `existing families found as declared: 325`; `not recognised by the rules` and `entries no longer backed upstream` at `0`; exit 0.

- [ ] **Step 5: One full run**

  `( cd <trial> && node scripts/build-fonts.mjs )` in the background. Expected summary: `23 built, 303 unchanged, 0 failed to build, 0 missing upstream, 22 retired, 0 new problems`; `dist/publish.json`: 299 to add, 286 to remove; the catalogue has 326 families, each new name with `previousNames`, no old name; `node scripts/build-fonts.mjs --report` exits 0. The previews of `Cartilla-14.png` and `Verano-14.png` are looked at.

- [ ] **Step 6: Remove the worktree**

  `git -C <repo> worktree remove --force <trial>`; the real repository's `git status` shows only the intended changes.

---

### Task 10: Pull request and the owner's OK

- [ ] **Step 1: Write the pull request body** (English): what changes for a reader (22 families under new names, with Replace in plugin 0.7.0; one new family; tags), the licence basis (OFL FAQ 2.2, 5.3, 5.4), the option A decision and the pending question to WP-Fonts' author, the four licences not found, and the trial's numbers.

- [ ] **Step 2: Ask**

  One question: commit the series, push, open the pull request, merge, and let CI publish (it rebuilds 23 families and removes 286 files from the `fonts` branch, 6.8 % of it, under the publish guard).

---

## Self-review

- Spec coverage: build changes 1–6 are Tasks 1–5 and 7; change 7 (the seven files) is Task 6 step 2; change 8 is Task 8; the Tests section maps to Tasks 1–4 and 8; the local runs of the Tests section are Task 9; the Release section is Task 10.
- Types and names: `isPinned`, `catalogExtras`, `validateConfig`, `checkDownload`, `renameFamily`, `toRetire`, `reservedFontNames`, `reservedNameHits`, `rfnDecision`, `rfnMessage`, `resync` are each defined once and used by those names later.
- Review Focus: five lines, each pinned to a task's test or step.
- Proportion: the spec is 515 lines; the plan holds signatures, error texts, test assertions and the rename table, and no function bodies.
