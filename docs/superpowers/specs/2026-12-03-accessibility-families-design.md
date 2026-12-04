# cp-fonts: accessibility families and reserved names

Status: proposed 2026-12-03, revised the same day with the licence report, the
Reserved Font Name audit and its builder check. The owner chose the scope: tag
the accessibility families the catalogue already has, and add the ones that
are missing. The Fonts plugin shows them under an "Accessibility" filter (see
its design,
`fonts.crosspoint-plugin/docs/superpowers/specs/2026-12-03-specimen-panel-design.md`).
Nothing here is built until the owner approves this document, and the choice
in "Reserved names" is theirs.

## Intent

The catalogue holds 325 pre-rasterized families, among them the best-known
fonts made for dyslexic, low-vision and beginner readers, but nothing marks
them. And the pipeline can only build from one repository
(`Chairzard/WP-Fonts`), although the README says a family can be added by
hand: the Atkinson Hyperlegible of 2020, the one most people mean by the
name, is missing for that reason.

The licence report written for this change found something larger. Converting
a font to another format is a Modified Version under the SIL Open Font License
(FAQ 2.2, 2.3, 5.9), and a Modified Version may not use a Reserved Font Name
as the name the user sees (FAQ 5.3). The name the reader shows in its font
menu is the catalogue's `name`. Of the licence files the catalogue ships, 204
declare a reserved name, and 195 families are published under a name that
uses one. The README asks for the opposite of what the licences require.

This change tags what the catalogue has, lets a family be added from any
pinned git ref with its files verified, adds the one missing family whose
licence allows it, makes the build refuse a reserved name from now on, and
gives a published family a rename path. Which families are renamed is the
owner's decision (Reserved names).

## Goals

1. An optional `tags` array on catalogue entries, curated by hand in
   `families.json`, that reaches the live catalogue without a rebuild.
2. The existing accessibility families tagged.
3. Families from other repositories: pinned to a ref, every file checked
   against a declared sha256, no listing of that repository needed.
4. Atkinson Hyperlegible (2020) added.
5. A Reserved Font Name check on every family the build produces.
6. Family names validated against `[A-Za-z0-9_-]+`, which the firmware
   requires and nothing checks today.
7. A rename path for a published family: the catalogue remembers the old name,
   so the Fonts plugin replaces what is installed instead of leaving an orphan.

## Non-goals

- Renaming anything before the owner chooses, or writing to WP-Fonts' author
  without the owner's OK.
- Changing `title` or `description` of a family that keeps its name (the two
  corrections are the Mono and the Luciole descriptions, below).
- Other sizes (20, 22 pt), TTF distribution, per-family CrossGlyph settings
  beyond `hinting`.
- Following an external upstream automatically: external families are pinned
  and move only when someone edits `families.json`.
- Changing what `group` means or how it is derived.
- Adding the families listed under "Not added".
- A pull-request trigger for CI.

## Constraints, verified

**Pipeline**

- `families.json` has one top-level `upstream` and `upstreamRef`
  (`Chairzard/WP-Fonts`, `HEAD`). `build-fonts.mjs` lists that repository's
  tree once (`fetchTree`, which throws when the listing is truncated), finds a
  family's files by path in that listing (`plan.mjs:57`), and downloads them
  from `raw.githubusercontent.com/<upstream>/<ref>/<source>/<file>`
  (`build-fonts.mjs:263,279`).
- An entry without a `files` map takes its file names from its own `name`
  (`plan.mjs:13-15`). Ten of the WP families in the colliding set are like
  that.
- `scripts/gen-families.mjs` resyncs `families.json` with WP-Fonts: an entry
  whose folder is not in that tree is STALE, dropped by `--prune`, and makes
  the resync exit 1. It matches an existing entry to its folder by `source`
  and by the Regular file name (`gen-families.mjs:117-135`), so a renamed
  entry stays matched as long as its Regular file is the one upstream.
  Existing entries keep their hand-written fields.
- A family's fingerprint (`plan.mjs:20-40`) holds the blob shas of its source
  and licence files, the sizes, `hinting`, the CrossGlyph version and the
  `name`. A family is rebuilt only when its fingerprint moves; a renamed one
  is, as it must be, since the name is what the reader shows.
- The catalogue is composed in `compose()` (`build-fonts.mjs:431-535`): a
  family built in the run gets a fresh entry; a family not built keeps its
  previous entry with title, description and licence refreshed from
  `families.json`; a family whose build fails keeps its previous entry and
  its published files, and is reported by name. `--catalog-only` runs only the
  kept path and records no state.
- Only a full run retires, and only a family that has left `families.json`:
  its entry, licence file and previews go from `main` and its `.cpfont` files
  from the `fonts` branch (`build-fonts.mjs:436-453`). The publish step
  refuses to remove more than half of the branch unless it is given
  `--allow-prune` (`published.mjs:87`), which only a manual workflow run
  passes (`build-fonts.yml:81`).
- `scripts/lib/` is the tested part of the repo; `build-fonts.mjs` and
  `gen-families.mjs` act at import, so nothing in them can be unit-tested
  where it stands.
- CrossGlyph 0.9.1 rasterizes variable fonts at `wght` 400 and 700; the
  cp-fonts layer cannot pin other axis coordinates.
- `classifyLicense()` (`license.mjs:27-35`) has no allowlist and no Reserved
  Font Name handling; the README only asks to keep WP-Fonts' names. Seven
  families already point at a licence elsewhere with `licenseUrl`.
- CI (`build-fonts.yml`) runs on pushes to `main` touching `families.json` or
  `scripts/**`, weekly, and by hand; it builds, publishes to the `fonts`
  branch and commits the catalogue, previews and licences back to `main`. It
  has no pull-request trigger.

**Licences** (report and audit of 2026-12-03)

- OFL FAQ (v1.1-update5): 2.2 "A change in font format normally is considered
  modification, and Reserved Font Names (RFNs) cannot be used." 5.3: the
  restriction "applies to the font menu name"; "It would be fine, however, to
  keep a text reference to the original fonts in the description field", but
  "you cannot use the Reserved Font Names in any way to identify the font to
  the user (unless the Copyright Holder(s) allow(s) it through a separate
  agreement)". 5.4: no individual word of a reserved name may be used. 5.8: a
  copyright holder may allow named parties "through separate written
  agreements", and the existence of such an agreement should be clear to
  downstream users.
- The plugin's reading-font list (`renderActive` in `plugin.js`) and the
  reader's font menu show the catalogue `name`; `title` appears only in the
  panel's rows.
- WP-Fonts' modified families carry two declarations in their licence file:
  the original's (e.g. "RevReading Lexend") and Chairzard's own (e.g. "WP
  Luthor"). Both bind a conversion of those files.
- Audit of `licenses/` against `catalog/fonts.json`: 204 of 325 licence files
  declare a reserved name. 195 families are published under a name that uses
  one:
  - identical to a reserved name: 184 (20 stock fonts, 164 WP-Fonts names,
    e.g. `WPLuthor` for "WP Luthor");
  - containing a whole multi-word reserved name: 6 (`WPSuperlegibleNext`,
    `WPMSA`, `WPMSK`, `WPMSN`, `WPMSR`, `WPMSX`);
  - containing a reserved word of three letters or more: 5 (`GentiumBook`,
    `IBMPlexSans`, `Petrona`, `WPBittersweet`, `WPSuperlegible`).
  By whose name: 22 belong to the original font's author (the table under
  Reserved names), 173 are names WP-Fonts' author reserved for his own
  derivatives (Petrona included: its file declares "WP Petrona").
- The declarations come in more shapes than one: double, single or curly
  quotes (`'Sanchez'`, `'Share'`), no quotes (`Name Bezovka.`), a colon
  (`Name: Marta.`), the name on the next line (`WP Unoriginal`), and
  subfamilies (`"WP MS", including subfamilies: "A", "N"…`).
- Seven OFL files carry no copyright line before the licence body (Cadman,
  Garamontio, GoogleSans, LINESeedJP, Minipax, Munson, SourceSerif4): the
  header was dropped upstream of this repo. Checked in google/fonts for three
  (Google Sans, LINE Seed JP, Source Serif 4): no reserved name, and a
  copyright line that the catalogue's copy lacks. The other four are not in
  google/fonts under that id. A text without a declaration passes the check.
- Luciole is CC BY 4.0: attribution and an indication of the change are due;
  there is no reserved name. `licenses/Luciole-LICENSE.txt` credits the
  authors.

## Approaches for other sources

- **A. Pinned files per family (chosen).** A family may name its own
  `upstream`, `upstreamRef` and a `sha256` for each file. No listing of that
  repository; the build downloads, verifies, rasterizes. One code path for
  every external source that is a file in a git ref.
- **B. Generalize the tree listing.** Fetch one tree per distinct
  `(upstream, ref)` and look files up as today. Keeps change detection for
  free, but needs a listing per repository, which fails on truncated trees
  (google/fonts) and tracks moving sources nobody chose to track.
- **C. Zip and member map.** For release archives: a URL, a sha256 of the
  archive, and a map from styles to member paths. Adds unpacking and a second
  kind of source; not needed for the family in scope.

## Schema

`families.json`, top level unchanged except for `rfnStrict` (below). Per
family, all optional:

```json
{
  "name": "AtkinsonHyperlegible",
  "title": "Atkinson Hyperlegible",
  "description": "Atkinson Hyperlegible: the Braille Institute's low-vision sans of 2020, told apart by shape rather than size.",
  "group": "Reading",
  "tags": ["low-vision"],
  "upstream": "google/fonts",
  "upstreamRef": "<commit sha>",
  "source": "ofl/atkinsonhyperlegible",
  "files": {
    "regular": "AtkinsonHyperlegible-Regular.ttf",
    "bold": "AtkinsonHyperlegible-Bold.ttf",
    "italic": "AtkinsonHyperlegible-Italic.ttf",
    "bolditalic": "AtkinsonHyperlegible-BoldItalic.ttf"
  },
  "sha256": { "regular": "<hex>", "bold": "<hex>", "italic": "<hex>", "bolditalic": "<hex>", "license": "<hex>" },
  "license": "OFL",
  "licenseFile": "OFL.txt"
}
```

- **`tags`**: zero or more of `dyslexia`, `low-vision`, `literacy`. A tag is a
  neutral noun for what the font was made for, backed by its designer's
  statement (the table names the source). Anything else is a validation
  error. Not part of the fingerprint.
- **A pinned family** sets `upstream` or `upstreamRef` of its own. It must
  declare `sha256.regular` and `sha256.license`; every other file it
  downloads must have a declared sha256 too, or the family fails. A family
  with neither field behaves exactly as today. Local copies keep the
  `<Name>-<Style>.ttf` stems.
- **`renamedFrom`**: an array of earlier catalogue names of this family. Each
  must match the name rule, must not be any family's current `name`, and no
  name may appear in two families. It reaches the catalogue as
  `previousNames` and is not part of the fingerprint.
- **`rfnOverride`**: a non-empty sentence, the reason a family may keep a name
  its licence reserves (Reserved names). Printed in the build summary.
- **`rfnStrict`** (top level, default `true`): see step 5.

## Build changes

Everything the tests touch goes into `scripts/lib/`, the repo's tested part;
`build-fonts.mjs` and `gen-families.mjs` only call it.

1. **`scripts/lib/plan.mjs`.** `familyFingerprint` uses the declared sha256
   values in place of blob shas for a pinned family and includes its
   `upstream` and `upstreamRef`. `hasSource` is true for a pinned family with
   `sha256.regular`, without any tree lookup. A new pure function validates a
   family: name against `[A-Za-z0-9_-]+` and unique, tags against the
   vocabulary, sha256 keys against the files the family will fetch,
   `renamedFrom` by its rules. A pure function maps a family to the catalogue
   fields `tags` and `previousNames`. **An invalid family is treated exactly
   like a failed build**: reported by name, nothing built from it, its
   previous catalogue entry and published files kept. A failure never retires
   a family; only leaving `families.json` does.
2. **`fetchSources`** (`build-fonts.mjs:262-298`). The raw base comes from the
   family's `upstream` and `upstreamRef`, defaulting to the top level. After
   each download of a pinned family, the file's sha256 is compared with the
   declared one (a pure function in `scripts/lib/`); a mismatch, or a file
   with no declared hash, fails that family with a message naming the file.
   The licence file is fetched from the same folder and checked the same
   way. For a pinned family a failed licence download fails the family; for a
   WP-Fonts family it stays what it is today, a note.
3. **`compose()`.** A built entry carries `tags` and `previousNames` when the
   family has any. A kept entry gets them from `families.json`, like its
   description, so `--catalog-only` publishes them without a rebuild. The
   catalogue's `version` stays 1: the fields are additive and the plugin
   ignores them until its own release.
4. **`gen-families.mjs`.** Pinned families are not WP-Fonts entries: they are
   neither STALE, BROKEN nor UNREAD, `--prune` leaves them, the resync does
   not exit 1 because of them, and the summary prints them on a line of their
   own. A renamed entry is matched like any existing one, by its folder and
   its Regular file, and is counted under "existing families found as
   declared"; it is not added again under the folder's name.
5. **Reserved Font Name check**, a pure function in
   `scripts/lib/license.mjs`, run for every family, built or kept, on the
   licence text the build already reads.
   - A parser for the header shapes found in the audit: `with Reserved Font
     Name "X".`, `Names "X" and "Y".`, `Names "X" "Y"`, names in double,
     single or curly quotes, unquoted `Name X.`, `Name: X.`, the name on the
     next line, `including subfamilies: "A", "N"…`, a second declaration by
     the derivative's author, and any letter case.
   - Comparison ignores case, spaces, hyphens and underscores, and is a
     substring test, the conservative reading of FAQ 5.4: a name collides
     when it equals a reserved name, contains a whole multi-word reserved
     name, or contains a reserved word of three letters or more (not counting
     "sans", "serif", "mono", "text", "font"). So "Silabario" would collide
     with SIL's "SIL", which is why none of the proposed names below contains
     any such string.
   - With `rfnStrict: true` a collision fails the family unless it has an
   `rfnOverride`; "fails" as in step 1: kept as published, reported, never
   retired. The message is "WPLuthor is a Reserved Font Name in its licence:
     a rasterized family needs another name or an `rfnOverride`".
   - With `rfnStrict: false` (this repository until the decision under
     Reserved names is carried out) the same family fails only when it is new
     to the catalogue, and every build ends with the list: "Reserved Font
     Names: 173 families are published under a reserved name" (195 today).
   - The `title` is not checked: it is the catalogue's description of the
     typeface (FAQ 5.3 allows a text reference), and the panel shows the
     name the reader will use beside it.
6. **Renaming a published family.** In `families.json`: change `name` to the
   new one, set `title` to the new name, make `description` start with the
   original typeface ("Lato, rasterized: humanist sans by Lukasz Dziedzic."),
   add `renamedFrom: ["Lato"]`, drop any `rfnOverride`. An entry without a
   `files` map gets one naming the files it already builds from, whose stems
   follow the old name (`WPIlliterata-Regular.ttf` and so on); without it the
   renamed family would look for files that do not exist. The build treats
   the old name as a family that left: the next full run retires it, removing
   its entry, licence file and previews from `main` and its `.cpfont` files
   from the `fonts` branch. **Found while planning (added 2026-12-03):** a
   rename must not be able to lose a family. The old name is retired only by
   a run in which the new one is published — built in that run, or already in
   the catalogue. A run where the renamed family fails keeps the old entry
   and its files, reports "Lato kept until Verano is published", and retires
   the old name in the first full run that has the new one. A reader that has
   the old family keeps it installed and working; the plugin's design turns
   `previousNames` into a Replace button. Nothing can reinstall the old files
   once that run is over.
7. **The seven files without a header.** The implementer looks up each
   family's licence at its original distributor during the plan, says where
   in the pull request, and sets `licenseUrl` to that text for all seven. If
   one of them reserves the family's name, the family joins the renames in
   the same pull request; if the original cannot be found, the family stays
   as it is and the pull request says so.
8. **Docs.** README: replace "keep those names when adding families from it"
   with the rule (a converted font may not carry a reserved name; rename, or
   record the holder's agreement), a "From another repository" part under
   "Adding a family", the `tags` vocabulary, and the text or link of any
   agreement under "Licenses". `docs/design.md`: the "other sources are
   deferred until there is a quality filter" note gives way to this design.

## Tests

In `tests/plan.test.mjs` and `tests/license.test.mjs`, same style as today
(pure functions, fixtures), against the functions in `scripts/lib/`:

- a pinned family's fingerprint and `hasSource` with an empty tree;
- the validator: bad name, duplicate name, unknown tag, missing
  `sha256.regular`, a declared style without a hash, a `renamedFrom` entry
  that is a current name or is claimed by two families;
- a download whose sha256 does not match fails that family and only that one;
- `tags` and `previousNames` reach the catalogue on the built path and on the
  kept path, and do not move the fingerprint;
- the parser on each header shape above, taken verbatim from the audit;
- the check on a name equal to a reserved name, on one that contains a whole
  reserved name, on one that contains a reserved word, and on one that
  differs only by separator or case; `rfnStrict` false letting a published
  family through and failing a new one; `rfnOverride` letting one through;
- the resync's classification, as a pure function: a pinned family and a
  renamed family (with and without a `files` map) are neither stale nor
  broken, and a renamed one is not proposed again.

A local run of `node scripts/build-fonts.mjs --only <Name>` on the new
families, on a copy of the repository, before anything is pushed; the
catalogue diff after `--catalog-only` is exactly the fields added.

## Families

### Tagged, already published

| Catalogue id | Title | Group | Tags | Source of the tag |
| --- | --- | --- | --- | --- |
| WPLuthor | Lexend | Reading | dyslexia | Designer: "Initially they were designed with dyslexia and struggling readers in mind" (`ofl/lexend/DESCRIPTION.en_us.html`) |
| WPOD2 | OpenDyslexic 2 | Reading | dyslexia | Designer: "aims to help with some of the symptoms of dyslexia" (upstream README) |
| WPOD4 | OpenDyslexic 4 | Reading | dyslexia | Same |
| Cadman | Cadman | Interface | dyslexia | Designer and distributors: "a highly legible font friendly to people with dyslexia" |
| WPSuperlegibleNext | Atkinson Hyperlegible Next | Reading | low-vision | "developed specifically to increase legibility for readers with low vision" (the Next repository's README) |
| Luciole | Luciole | Interface | low-vision | "developed explicitly for visually impaired people" (luciole-vision.com) |
| Andika | Andika | Reading | literacy | SIL: "designed especially for literacy use, taking into account the needs of beginning readers" |

Changes that come with the table:

- `WPSuperlegible` (Atkinson Hyperlegible Mono) gets no tag: its README calls
  it "an entirely new typeface inspired by Atkinson Hyperlegible", made for
  "table-based and coding environments". Its description is corrected to say
  that (it now calls it a cut of the low-vision face).
- `Luciole`'s description says that this is a rasterization, which CC BY
  asks for: "Luciole, rasterized: sans with a large x-height by Laurent
  Bourcellier and Jonathan Perez, made for low-vision readers."
- No study is claimed anywhere: the designers' statements are what the tags
  rest on, and the plugin's copy says "made for", never "proven to help".

### Added

**Atkinson Hyperlegible (2020)**, `name: AtkinsonHyperlegible`, group Reading,
tag `low-vision`. `google/fonts`, `ofl/atkinsonhyperlegible`, pinned to the
commit of the day it is added. Four static TrueType files (v1.006): Regular,
Bold, Italic, Bold Italic, and `OFL.txt`. Header: "Copyright 2020 Braille
Institute of America, Inc." under OFL 1.1, no reserved name. Latin-1 complete
(Spanish covered); no Greek or Cyrillic. The same repository was archived in
2021 and google/fonts tracks that commit, so the pin is stable. Static files
mean no Windows/CI difference.

### Not added

| Family | Why not |
| --- | --- |
| Readex Pro | Libre, but for a Latin reader it is Lexend again with an Arabic extension; the owner can ask for it later (it is one pinned entry). |
| Lexend Exa, Giga, Mega, Peta, Tera, Zetta | Their names use the reserved word "Lexend"; width variants of a family the catalogue has. |
| OpenDyslexic, current upstream | CFF-only OTF; reserved name; `WPOD2` and `WPOD4` already cover it. |
| Andika 7.000 | Would come in under Andika's new name if the owner wants it; it changes metrics. |
| Luciole Math | A maths companion, not a reading face. |
| B612, Jost | Libre, but made for cockpit screens and for 1920s revivals; not accessibility fonts. |
| Sylexiad | Its EULA forbids editing the files and uploading them to font sites. |
| Dyslexie | Commercial. |
| Tiresias, Read Regular | No verifiable libre licence. |

## Reserved names: the owner's decision

The catalogue is live since 2026-11-26 and the plugin since 2026-11-27, with
no public post yet (how many readers have installed families is not known):
a rename costs less now than it ever will. Three ways:

- **A. Rename the 22, ask WP-Fonts about the 173 (recommended).** The 22
  stock families are renamed now: their reserved names belong to the original
  fonts' authors, SIL among them, and nobody here can speak for them. For the
  173 WP names, one person holds the reserved names: Winston Payne
  (Chairzard), who invented them for his derivatives. FAQ 5.8 exists for
  exactly this: a written statement allowing converted fonts to keep the
  "WP" names, quoted in the README and referenced from each family's
  `rfnOverride`. His repository has issues enabled and was pushed on
  2026-12-03. The message is drafted for the owner; sending it is their call.
  Until the answer, those names stay as they are. If the answer is no, or
  none comes, the 173 are renamed under B.
- **B. Rename all 195 now.** Compliant today without depending on anyone.
  The cost: each WP family needs a second name that uses neither "WP" nor the
  distinctive word, so the match with WP-Fonts' own table is lost, and 173
  names are an editorial job the builder proposes for the owner's approval as
  its own step. The first publish after it removes about 60 % of the files on
  the `fonts` branch (195 families of 325), past the publish step's guard:
  the run the merge triggers stops at the publish step, before the catalogue
  commit, and the manual workflow run with pruning allowed then builds,
  publishes and commits. Or two pull requests of about 98 renames each.
- **C. Keep the names.** The README is corrected, the audit is recorded, the
  check stays non-strict for the families already published and strict for
  new ones. Not recommended: the licences say otherwise and the exposure
  grows with every family added.

Under A or B, the rename is one catalogue change together with the tags and
Atkinson Hyperlegible, so a reader's installed families are migrated once.

**Proposed names for the 22** (owner may change any). Each was checked
against its own licence's reserved words with the rule of step 5, against
every name and title in the catalogue, and against the others: no hit.

| Now | Reserved in its licence by | Proposed name, used as `name` and `title` |
| --- | --- | --- |
| Andika | SIL International | Cartilla |
| BadComic | GGBotNet | GagPanel |
| Bezovka | The Bezovka Project Authors | Elderberry |
| CabinSketch | The Cabin Project Authors | Aframe |
| Charis | SIL International | Gratia |
| Cochineal | Sebastian Kosch | Kermes |
| Coelacanth | The Coelacanth authors | Latimeria |
| CooperHewitt | Cooper Hewitt Smithsonian Design Museum | East91 |
| Flamenco | The Flamenco authors | Taranto |
| Gentium | SIL International | Latium |
| GentiumBook | SIL International | LatiumBook |
| IBMPlexSans | IBM | StrandSans |
| JosefinSans | The Josefin Sans Project Authors | LunaSans |
| Kurland | GGBotNet | Daugava |
| Lato | tyPoland, Lukasz Dziedzic | Verano |
| Marta | Marta's author | Paloma |
| Neuton | The Neuton Project Authors | Axiom |
| Raleway | The Raleway Project Authors | Boardwalk |
| Sanchez | LatinoType | Ladrillo |
| Share | Carrois Type Design, Ralph du Carrois | Reparto |
| Temprano | Temprano's authors | Madrugada |
| Turpis | GGBotNet | Prodigium |

Where a name has a reason: Cartilla is a reading primer (Andika is a
literacy font), Verano is Spanish for summer, which is what "lato" means in
Polish, Madrugada is Spanish for the early hours ("temprano" means early),
Kermes is the dye insect next to cochineal, Latimeria is the coelacanth's
genus, East91 is the museum's address, Prodigium is Latin for what is out of
nature ("turpis" is Latin for ugly), Aframe for Cabin Sketch, Ladrillo
(brick) for a slab, Reparto (a share-out) for Share.

The reader's font menu will show the new name, so each description starts
with the original ("Lato, rasterized: …"), the panel's search covers the
description, and the plugin replaces the installed old family.

## What is left to the builder

- Where in `scripts/lib/` the validator lives (a new `families.mjs`, or
  beside `planBuild`) and its exact error wording.
- The names of the pure functions and how `build-fonts.mjs` and
  `gen-families.mjs` are cut to call them, behaviour unchanged.
- The commit sha Atkinson Hyperlegible is pinned to (the `main` of
  google/fonts when the family is added) and the sha256 of its five files.
- The `description` of each renamed family, after the pattern above.
- Where the seven licences without a header are found upstream.
- The wording of the README parts.
- Under B: the table of names for the 173, as a proposal for the owner.

## Verification

- `node --test tests/*.test.mjs` passes.
- `node scripts/build-fonts.mjs --only AtkinsonHyperlegible` on a copy of the
  repository builds the family with no blank-glyph report and two previews.
- `node scripts/gen-families.mjs --dry-run` exits 0, lists the pinned
  families on their own line, and counts every renamed family among
  "existing families found as declared".
- The build summary prints the Reserved Font Name list; after the renames it
  counts 173 under A (each with the agreement in `rfnOverride`) or 0 under B.
- The live catalogue, after CI: `tags` on the tagged families, Atkinson
  Hyperlegible with a licence link that answers 200, the renamed families
  with `previousNames`, and no old name left.

## Risks

- WP-Fonts' author does not agree, or does not answer. Then B, as a second
  migration; the plugin is a week old and unannounced, so few readers should
  see two.
- A renamed family is an orphan on a reader until the plugin replaces it.
  With plugin 0.6.1 it keeps working under its old name and takes its 128
  families slot; the new plugin offers Replace. Its old files cannot be
  downloaded again once CI has run.
- Under B, the catalogue on `main` and the files on the `fonts` branch
  disagree between the merge and the manual run with pruning allowed.
- The audit rests on the licence files WP-Fonts ship. Seven had lost their
  copyright header and are looked up at their distributor.
- The plugin shows no Accessibility chip and no Replace until its own
  release; the catalogue fields are harmless until then.

## Release

Branch `feat/accessibility-families`, small Conventional Commits.

- **Pull request 1**, after the owner's decision: the validator, the pinned
  source and the check with `rfnStrict: false`; the tags and the two
  descriptions; Atkinson Hyperlegible; the seven `licenseUrl`s; the README
  rule; and, under A or B, the renames. Under B it carries `rfnStrict: true`.
- **Pull request 2**, under A and when WP-Fonts' author has answered: the
  `rfnOverride` line on the 173 with its reference to the agreement, the
  agreement quoted in the README, and `rfnStrict: true`. Under C there is no
  second pull request, and the README says that the check is strict for new
  families only.

CI gets no pull-request trigger: it publishes, so it runs after the merge,
and the branch is checked by the local runs listed under Tests. Push, merge,
the CI run that publishes, the manual run with pruning allowed under B, and
the message to WP-Fonts' author wait for the owner's OK.
