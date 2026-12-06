// Classify a license file by its content — the file is the source of truth,
// the filename is not (WP-Fonts ships OFL text under several names). The
// licences of their own come first: their texts quote the generic ones (the
// Ubuntu Font Licence opens with the MIT wording).
const SIGNATURES = [
  // LICENCE: the French restatement Adelphe ships.
  [/SIL OPEN FONT LICEN[CS]E/i, 'OFL'],
  [/GUST FONT LICEN[CS]E/i, 'GUST'],
  [/IPA FONT LICEN[CS]E/i, 'IPA'],
  [/M\+ FONTS? LICEN[CS]E/i, 'M+'],
  [/UBUNTU FONT LICEN[CS]E/i, 'UFL'],
  [/DESIGN SCIENCE LICENSE/i, 'DSL'],
  // XCharter's: permissive, but not the OFL (DejaVu cites Bitstream too).
  [/BITSTREAM CHARTER/i, 'Bitstream'],
  [/GNU GENERAL PUBLIC LICENSE/i, 'GPL'],
  [/APACHE LICENSE/i, 'Apache-2.0'],
  [/REDISTRIBUTION AND USE IN SOURCE/i, 'BSD'],
  // DejaVu's: the Vera licence (the MIT wording plus a naming clause), its own
  // changes public domain. Hack cites the Vera licence too, as an ancestor's,
  // under a headline of its own (the MIT).
  [/DejaVu changes are in public domain/i, 'Bitstream Vera'],
  [/(MIT LICEN[CS]E|Permission is hereby granted, free of charge)/i, 'MIT'],
  [/CC0|PUBLIC DOMAIN/i, 'CC0/PD'],
];

// The short name a catalog lists, or null for a text none of this knows.
export function classifyLicense(text) {
  if (!text) return null;
  // "Creative Commons Attribution 4.0": the version is part of the name.
  const cc = text.match(/CREATIVE COMMONS ATTRIBUTION(-| ?SHAREALIKE)?[^\n]*?(\d\.\d)/i);
  if (cc) return `CC-BY${cc[1] ? '-SA' : ''}-${cc[2]}`;
  if (/CREATIVE COMMONS ATTRIBUTION/i.test(text)) return 'CC-BY';
  for (const [re, name] of SIGNATURES) if (re.test(text)) return name;
  return null;
}

// Where the catalog links a family's license: its path in the repository as
// served under rawBase, each segment encoded — WP-Fonts has files called
// "SIL Open Font License.txt", and a space is no URL character.
export function licenseLink(rawBase, licensePath) {
  return rawBase.replace(/\/*$/, '/') + licensePath.split('/').map(encodeURIComponent).join('/');
}

// ---- Reserved Font Names ---------------------------------------------------

// A converted font is a Modified Version under the OFL, and a Modified Version
// may not carry a Reserved Font Name (FAQ 2.2, 5.3, 5.4). A licence declares
// them on a line reading "with Reserved Font Name(s) …", in the spellings
// the catalog's licence files carry, or in a sentence of the name's own.
const DECLARATION = /\bwith\s+reserved\s+font\s+names?\b\s*:?\s*(.*)/i;
// `"GFS Galatea" is a Reserved Font Name for this Font Software.`: the name in
// quotes, or opening the line.
const OWN_SENTENCE = /^\s*(?:"([^"\n]+)"|“([^”\n]+)”|'([^'\n]+)'|‘([^’\n]+)’|([A-Z][\w.,' -]*?))\s+(?:is|are)\s+(?:an?\s+)?reserved\s+font\s+names?\b/im;
// What closes each opening quote: a straight one may be closed by a curly.
const CLOSERS = { '"': '"', "'": "'’", '“': '”', '‘': '’' };
// Where a declaration ends: the sentence, or a bracketed remark after the name.
const SENTENCE_END = /^(?:\.(?=\s|$)|;(?=\s)|(?=\s+All\s+Rights)|(?=\s+\())/i;

// The names one declaration states: those in quotes when there are any, else
// the head of the sentence. What the OFL template leaves in angle brackets
// (`<Reserved Font Name>`) is a placeholder nobody filled: no name.
const PLACEHOLDER = /^(?:additional )?reserved font name$/i;
function declaredNames(declaration) {
  const rest = declaration.split(/including subfamilies|Based on/i)[0];
  const quoted = [];
  let head = rest;
  for (let i = 0; i < rest.length; i++) {
    if (SENTENCE_END.test(rest.slice(i))) { head = rest.slice(0, i); break; }
    // An apostrophe inside a word (Ondřej's) opens nothing.
    if (CLOSERS[rest[i]] && !(rest[i] === "'" && /[\p{L}\p{N}]/u.test(rest[i - 1] || ''))) {
      const end = rest.slice(i + 1).search(new RegExp(`[${CLOSERS[rest[i]]}]`));
      if (end !== -1) { quoted.push(rest.slice(i + 1, i + 1 + end)); i += end + 1; }
    }
  }
  const names = quoted.length ? quoted
    : head.split(/ and |, /).map((s) => s.replace(/^[ .;:<>]+|[ .;:<>]+$/g, '')).filter(Boolean);
  return names.filter((name) => !PLACEHOLDER.test(name));
}

// Every Reserved Font Name a license text declares, in the order it does.
export function reservedFontNames(text) {
  if (!text) return [];
  // A line may break after any of the words of the declaration — right after
  // "with", or between "font" and "name" (WP Marquee in WP-Fonts 9.0) — so
  // they are joined first, where the next line goes on with the keyword.
  const joined = text.replace(/\b(with|reserved|font)[ \t]*\r?\n\s*(?=(?:reserved\s+font\s+|font\s+)?names?\b)/gi, '$1 ');
  const names = [];
  joined.split(/\r?\n/).forEach((line, i, lines) => {
    const m = line.match(DECLARATION);
    if (m) {
      // "with Reserved Font Name" at the end of a line: the name is the next one.
      const declaration = m[1].trim() ? m[1] : (lines.slice(i + 1).find((l) => l.trim()) || '');
      names.push(...declaredNames(declaration));
      return;
    }
    const own = line.match(OWN_SENTENCE);
    if (own) names.push(own.slice(1).find(Boolean).trim());
  });
  return names;
}

const flatten = (s) => s.toLowerCase().replace(/[\s_-]/g, '');
// The words found inside a family name: long enough to be a word, and not
// one that half of the catalog carries.
const GENERIC = ['sans', 'serif', 'mono', 'text', 'font'];
const wordsOf = (reserved) => reserved.split(/\s+/).map(flatten)
  .filter((w) => w.length >= 3 && !GENERIC.includes(w));

// The names a licence declares that `name` collides with: it is the name, it
// contains the name (written with a space), or it contains one of its words.
export function reservedNameHits(name, text) {
  const flat = flatten(name);
  return [...new Set(reservedFontNames(text).filter((reserved) => {
    const whole = flatten(reserved);
    return flat === whole || (/\s/.test(reserved) && flat.includes(whole)) || wordsOf(reserved).some((w) => flat.includes(w));
  }))];
}

// What the build does with a family over a reserved name. A family already
// published may stay while `strict` is off — its readers keep what they have —
// and `override` is the holder's written agreement, recorded in the entry.
// One that is not published yet has to have its licence read: nothing new is
// built unchecked.
export function rfnDecision({ name, text, strict = true, published = false, override = null }) {
  if (typeof override === 'string' && override.trim()) return 'ok';
  if (!text) return published ? 'ok' : 'unreadable';
  if (!reservedNameHits(name, text).length) return 'ok';
  if (!strict && published) return 'kept';
  return 'fail';
}

export function rfnMessage(name, hits) {
  return `${name} uses a Reserved Font Name of its licence (declared: ${hits.join(', ')}): `
    + 'a rasterized family needs another name or an `rfnOverride`';
}

export function noLicenseMessage(fam) {
  const why = fam.licenseFile ? `${fam.licenseFile} was not fetched` : 'no licenseFile is declared';
  return `${fam.name} is not published yet and its licence text could not be read (${why}): a new family is not built unchecked`;
}

// The name check of a whole configuration, run before anything is built.
// `texts` holds each family's licence text as the run has it (null when there
// is none to read), `published` the names the catalog already carries, and
// `building` the families the run is about to build: one outside it was not
// fetched, so its licence is not missing — the run never looked — and it is
// not refused for that.
// `refused` maps a family to why it may not be built; `kept` are the published
// families that stay under a reserved name while `strict` is off; `overrides`
// the entries that carry one.
export function nameChecks({ config, texts, strict = true, published = new Set(), building = null }) {
  const refused = new Map();
  const kept = new Set();
  const overrides = new Set();
  for (const fam of config.families) {
    const text = texts.get(fam.name) ?? null;
    if (typeof fam.rfnOverride === 'string' && fam.rfnOverride.trim()) overrides.add(fam.name);
    const decision = rfnDecision({ name: fam.name, text, strict, published: published.has(fam.name), override: fam.rfnOverride });
    if (decision === 'unreadable' && building && !building.has(fam.name)) continue;
    if (decision === 'fail') refused.set(fam.name, rfnMessage(fam.name, reservedNameHits(fam.name, text)));
    else if (decision === 'unreadable') refused.set(fam.name, noLicenseMessage(fam));
    else if (decision === 'kept') kept.add(fam.name);
  }
  return { refused, kept, overrides };
}
