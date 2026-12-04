// The resync: what families.json declares against what the upstream
// repository holds, sorted out. Pure — it writes nothing; gen-families.mjs
// applies what it decides. `folders` is Map(source -> file names), as the
// tree of the repository lists them; `overrides` is keyed by source, for the
// folders the generic rules cannot read.
import { isPinned, NAME_RE, sourceFile, STYLES } from './plan.mjs';

const FONT_RE = /\.(ttf|otf)$/i;
// A date some foundries stamp on file names (BreezeSans-Regular_20150728.ttf).
const STAMP_RE = /[-_]\d{6,}$/;
// The base face is -Regular, or -Roman/-Book/-Text/-Rg in families that spell
// it so.
const BASE_RE = /^(.+?)[-_ ]?(?:regular|roman|book|rg|text)$/i;
// A style follows the family, with or without a separator (-, _ or space).
const STYLED_RE = /[-_ ]?(?:bold|bd|italic|it)$/i;
// A weight this catalog does not take: the face of a family, never a family.
const OTHER_WEIGHT_RE = /[-_ ](thin|hairline|extralight|ultralight|light|medium|demi ?bold|semi ?bold|extrabold|ultrabold|black|heavy)$/i;
const LICENSE_RE = /^(ofl|oifl|.*licen[sc]e|copying|ufl)/i;
const OFL_BY_NAME_RE = /^(ofl|oifl)\b|sil open font license|license-ofl|font-license/i;
const STYLES_LOWER = STYLES.map((style) => style.toLowerCase());
const trim = (s) => s.replace(/[-_ ]+$/, '');

// Which style of `family` a font file's stem names, or null: another family,
// or a face this catalog does not take.
function styleOf(stem, family) {
  if (stem === family) return 'regular'; // no -Regular face: the bare name is it
  const head = `^${family.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[-_ ]?`;
  const base = '(?:regular|roman|book|rg|text)[-_ ]?';
  const re = (tail) => new RegExp(head + tail, 'i').test(stem);
  if (re(`(?:${base})?(?:bold|bd)[-_ ]?(?:italic|it)$`)) return 'bolditalic';
  if (re('(?:bold|bd)$')) return 'bold';
  if (re(`(?:${base})?(?:italic|it)$`)) return 'italic';
  if (re('(?:regular|roman|book|rg|text)$')) return 'regular';
  return null;
}

// [style, file] pairs, in the canonical order, for the faces of `family` the
// folder ships. Of faces that spell a style differently, the plain one wins
// (-Italic over -TextItalic); the base face is -Regular when there is one.
function stylesOf(files, family, extra) {
  const styles = STYLES_LOWER.map((style) => {
    const found = files.filter((file) => FONT_RE.test(file)
      && styleOf(file.replace(FONT_RE, '').replace(STAMP_RE, ''), family) === style)
      .sort((a, b) => a.length - b.length || a.localeCompare(b));
    return [style, (files.includes(extra[style]) && extra[style])
      || (style === 'regular' && found.find((f) => /[-_ ]regular\./i.test(f))) || found[0]];
  });
  return styles.filter(([, file]) => file);
}

// The families a folder holds: one per stem with a base face. Without a
// -Regular face, a bare stem is one only if no named family contains it.
function familiesOf(files, extra = {}) {
  const stems = files.filter((f) => FONT_RE.test(f)).map((f) => f.replace(FONT_RE, '').replace(STAMP_RE, ''));
  const named = stems.map((s) => (s.match(BASE_RE) || [])[1]).filter(Boolean).map(trim);
  const bare = stems.filter((s) => !STYLED_RE.test(s) && !OTHER_WEIGHT_RE.test(s) && !named.some((n) => s.startsWith(n)));
  return [...new Set([...named, ...bare])].map((stem) => ({ stem, styles: stylesOf(files, stem, extra) }));
}

// What an entry declares and upstream still has, in the same shape.
const declaredStyles = (fam, files) => STYLES
  .map((style) => [style.toLowerCase(), sourceFile(fam, style)])
  .filter(([, file]) => files.includes(file));

// The entry, of one source, that a folder's base face belongs to: the one
// whose Regular file is that face — or, for a renamed family, the one that
// used to be named after it.
function entryFor(entries, regularFile) {
  return entries.find((f) => sourceFile(f, 'Regular') === regularFile)
    || entries.find((f) => (f.renamedFrom || []).some((old) => `${old}-Regular.ttf` === regularFile));
}

export function resync(config, folders, overrides = {}) {
  // A pinned family is built from another repository: it is neither looked
  // for here nor matched to a folder of this one.
  const families = config.families.filter((f) => !isPinned(f));
  const pinned = config.families.filter(isPinned);
  const bySource = new Map();
  for (const fam of families) {
    if (!bySource.has(fam.source)) bySource.set(fam.source, []);
    bySource.get(fam.source).push(fam);
  }
  const known = new Set(config.families.map((f) => f.name));
  const fresh = [], restyled = [], skipped = [], read = new Set();
  for (const [source, files] of [...folders].sort()) {
    const [category, folder] = source.split('/');
    const over = overrides[source] || {};
    const found = familiesOf(files, over.files);
    if (!found.length) { skipped.push(`${source} (no Regular face)`); continue; }
    const licenseFile = [...files].sort().find((f) => LICENSE_RE.test(f));
    const licenseUrl = over.licenseUrl;
    if (!licenseFile && !licenseUrl) { skipped.push(`${source} (no license file)`); continue; }

    for (const { stem, styles } of found) {
      const entry = entryFor(bySource.get(source) || [], styles[0][1]);
      if (entry) {
        read.add(entry);
        const was = declaredStyles(entry, files);
        if (JSON.stringify(was) !== JSON.stringify(styles)) restyled.push({ name: entry.name, was, now: styles });
        continue;
      }
      const name = over.name || stem.replace(/ /g, '');
      if (!NAME_RE.test(name)) { skipped.push(`${source} (bad name "${name}")`); continue; }
      if (known.has(name)) { skipped.push(`${source} ("${name}" is already another family: name it in OVERRIDES)`); continue; }
      known.add(name);
      fresh.push({
        name,
        source,
        // A folder name upstream may end in a space ("M PLUS Code Latin ").
        title: (over.title || (category === 'Modified Fonts' ? folder.split(' - ')[0] : folder)).trim(),
        description: '',
        license: licenseUrl || OFL_BY_NAME_RE.test(licenseFile) ? 'OFL' : 'see license file',
        licenseFile: licenseFile || 'OFL.txt',
        ...(licenseUrl ? { licenseUrl, $licenseNote: `WP-Fonts ships no license file for this folder; the license text is carried from ${licenseUrl}.` } : {}),
        files: Object.fromEntries(styles),
      });
    }
  }

  // A vanished family stays in the catalog for its users, but it cannot be
  // built again: families.json has to say so, not hide it.
  const stale = families.filter((f) => !folders.has(f.source));
  const broken = families.filter((f) => folders.has(f.source)
    && !folders.get(f.source).includes(sourceFile(f, 'Regular')));
  // An entry whose Regular face the rules do not recognise as one is left as
  // declared — but its styles are then not being kept in step.
  const unread = families.filter((f) => !read.has(f) && !stale.includes(f) && !broken.includes(f));
  return { fresh, restyled, skipped, stale, broken, unread, read, pinned };
}
