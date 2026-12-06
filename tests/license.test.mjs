import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyLicense, licenseLink, nameChecks, noLicenseMessage, reservedFontNames, reservedNameHits, rfnDecision, rfnMessage } from '../scripts/lib/license.mjs';

const OFL = 'SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007';
const MIT = 'Permission is hereby granted, free of charge, to any person obtaining a copy';

test('a license file with spaces in its name is linked encoded', () => {
  // WP-Fonts calls some of them "SIL Open Font License.txt", and a space is
  // no URL character: a link with one is refused by everything but a browser.
  const base = 'https://raw.githubusercontent.com/josmerod/cp-fonts/main/';
  assert.equal(licenseLink(base, 'licenses/WPBane-SIL Open Font License.txt'),
    base + 'licenses/WPBane-SIL%20Open%20Font%20License.txt');
  assert.equal(licenseLink('https://example.dev/a', 'licenses/A-OFL.txt'), 'https://example.dev/a/licenses/A-OFL.txt');
});

test('a license is named by its text, whatever its file is called', () => {
  assert.equal(classifyLicense('Copyright someone\n\n' + OFL + '\n\nPREAMBLE'), 'OFL');
  assert.equal(classifyLicense('GNU GENERAL PUBLIC LICENSE\nVersion 2, June 1991'), 'GPL');
  assert.equal(classifyLicense('APACHE LICENSE\nVersion 2.0, January 2004'), 'Apache-2.0');
  assert.equal(classifyLicense('GUST FONT LICENSE\nThis is version 1.0'), 'GUST');
  assert.equal(classifyLicense('IPA FONT LICENSE\nVersion 1.0'), 'IPA');
  assert.equal(classifyLicense('M+ FONTS LICENSE'), 'M+');
  assert.equal(classifyLicense('Redistribution and use in source and binary forms'), 'BSD');
  assert.equal(classifyLicense(MIT + ' of this software'), 'MIT');
  assert.equal(classifyLicense('CC0 1.0 Universal'), 'CC0/PD');
  assert.equal(classifyLicense('Some terms nobody has seen yet'), null);
  assert.equal(classifyLicense(''), null);
});

test('a licence that quotes a generic one is still its own', () => {
  // The Ubuntu Font Licence opens with the MIT wording.
  assert.equal(classifyLicense('UBUNTU FONT LICENCE Version 1.0\n\n' + MIT + ' of the Font Software'), 'UFL');
});

test('Creative Commons and Design Science licences get their own names', () => {
  assert.equal(classifyLicense('under Licence publique Creative Commons Attribution 4.0 International'), 'CC-BY-4.0');
  assert.equal(classifyLicense('Creative Commons Attribution-ShareAlike 3.0 Unported'), 'CC-BY-SA-3.0');
  assert.equal(classifyLicense('Creative Commons Attribution'), 'CC-BY');
  assert.equal(classifyLicense('DESIGN SCIENCE LICENSE\n\nTERMS AND CONDITIONS FOR COPYING'), 'DSL');
});

test('the OFL is the OFL in French too, and the Bitstream Charter licence is not it', () => {
  // Adelphe ships its licence as a French restatement of the SIL OFL.
  assert.equal(classifyLicense('OIFL - Open Inclusif·ve Fonte Licence\n\nCette fonte est licenciée sous la licence SIL Open Font Licence, Version 1.1'), 'OFL');
  const charter = 'Original Bitstream Free font license:\n\nYou are hereby granted permission under all Bitstream propriety rights '
    + 'to use, copy, modify, sublicense, sell, and redistribute the 4 Bitstream Charter (r) Type 1 outline fonts for any purpose';
  assert.equal(classifyLicense(charter), 'Bitstream');
  // DejaVu cites Bitstream too: what follows is the Vera licence, an MIT-style
  // grant that also requires modified versions to be renamed.
  const vera = 'Fonts are (c) Bitstream (see below). DejaVu changes are in public domain.\nBitstream Vera Fonts Copyright\n' + MIT;
  assert.equal(classifyLicense(vera), 'Bitstream Vera');
  assert.equal(classifyLicense(MIT + ' of the Font Software'), 'MIT', 'without the Vera heading it is the MIT');
  // Hack quotes the Vera licence for what it inherited, under an MIT headline.
  const hack = 'The work in the Hack project is Copyright 2018 Source Foundry Authors and licensed under the MIT License\n'
    + 'Bitstream Vera Sans Mono Copyright 2003 Bitstream Inc. and licensed under the Bitstream Vera License\n'
    + '### MIT License\n' + MIT + '\n### BITSTREAM VERA LICENSE\n' + MIT;
  assert.equal(classifyLicense(hack), 'MIT');
});

test('reserved font names are read from every header shape the catalog carries', () => {
  // Lines as they stand in licenses/, one per shape.
  const cases = [
    ['with Reserved Font Names "Andika" and "SIL".', ['Andika', 'SIL']],
    ['Copyright (c) 2012, LatinoType (luciano@latinotype.com), with Reserved Font Names \'Sanchez\'', ['Sanchez']],
    ['with reserved font name\nWP Unoriginal. Based on Leluja Original v.1.0.', ['WP Unoriginal']],
    ['Copyright 2011 The Alegreya Project Authors (https://github.com/huertatipografica/Alegreya), with Reserved Font Names "Alegreya" and "Alegreya SC"',
      ['Alegreya', 'Alegreya SC']],
    ['with Reserved Font Name: Marta. All Rights Reserved.', ['Marta']],
    ['…, with Reserved Font Name “RevReading Lexend”.\n\n(c) 2026 Winston Payne/Chairzard, with reserved font name WP Luthor. Based on Lexend 1.007.',
      ['RevReading Lexend', 'WP Luthor']],
    // Opened with a straight quote, closed with a curly one.
    ['…, with Reserved Font Name \'Stilu’.', ['Stilu']],
    ['…, with reserved font name "WP MS", including subfamilies: "A", "N", "X", "R", and "K". Based on Monaspace version 001.400.', ['WP MS']],
    ['with Reserved Font Names "Overlock" "Overlock SC"', ['Overlock', 'Overlock SC']],
    // The name on the line after the declaration.
    ['Karenni (Copyright (c) 2016-2019, Khu Oo Reh), with Reserved Font Name\n\'Kay Pho Du\'.', ['Kay Pho Du']],
    // A repository in brackets after the name.
    ['with Reserved Font Name Dihjau (github.com/tchristopherwhite/Dihjau)', ['Dihjau']],
    // "with" ends the line and the keyword opens the next one: the three
    // files of licenses/ that break there (CRLF kept as the files carry it).
    ['Copyright (c) 2020, Darren Embry (<https://webonastick.com/>), with\r\nReserved Font Name DSE Typewriter.\r\n\r\n'
      + '(c) 2026 Winston Payne/Chairzard (https://github.com/Chairzard/WP-Fonts), with reserved font name WP Charles.\r\n',
      ['DSE Typewriter', 'WP Charles']],
    ['(c) 2026 Winston Payne/Chairzard (https://github.com/Chairzard/WP-Fonts), with\r\n'
      + 'reserved font name WP Bxtter. Based on Bitter v.3.021.\r\n', ['WP Bxtter']],
    // A sentence of its own, the name in quotes.
    ['"GFS Galatea" is a Reserved Font Name for this Font Software.', ['GFS Galatea']],
    ['‘Kay Pho Du’ is a Reserved Font Name for this Font Software.', ['Kay Pho Du']],
    ['GFS Galatea is a reserved font name for this Font Software.', ['GFS Galatea']],
  ];
  for (const [text, names] of cases) assert.deepEqual(reservedFontNames(text), names, names.join(', '));
  // The licence's own definition of the term declares nothing.
  assert.deepEqual(reservedFontNames('"Reserved Font Name" refers to any names specified as such after the copyright statement(s).'), []);
  assert.deepEqual(reservedFontNames(''), []);
  assert.deepEqual(reservedFontNames(null), []);
  // Angle brackets come off: an author may bracket the name. What the OFL
  // template leaves in them declares nothing.
  assert.deepEqual(reservedFontNames('with Reserved Font Name <Walleye>.'), ['Walleye']);
  assert.deepEqual(reservedFontNames('with Reserved Font Names <KpRoman-Regular, KpRoman-Bold, KpRoman-Italic, KpRoman-BoldItalic>.'),
    ['KpRoman-Regular', 'KpRoman-Bold', 'KpRoman-Italic', 'KpRoman-BoldItalic']);
  const template = 'Copyright (c) <dates>, <Copyright Holder> (<URL|email>),\nwith Reserved Font Name <Reserved Font Name>.\n'
    + 'Copyright (c) <dates>, <additional Copyright Holder> (<URL|email>),\nwith Reserved Font Name <additional Reserved Font Name>.';
  assert.deepEqual(reservedFontNames(template), []);
  assert.deepEqual(reservedNameHits('WPNameSans', template), []);
});

test('a family name collides with a reserved name by equality, by containment, or by one of its words', () => {
  const luthor = 'with reserved font name WP Luthor. Based on Lexend 1.007.';
  for (const name of ['WPLuthor', 'wpluthor', 'WP Luthor', 'WPLuthorBold']) {
    assert.deepEqual(reservedNameHits(name, luthor), ['WP Luthor'], name);
  }
  assert.deepEqual(reservedNameHits('WPXluthor', luthor), ['WP Luthor'], 'the word "luthor"');
  assert.deepEqual(reservedNameHits('SomethingElse', luthor), []);
  const monaspace = 'with reserved font name "WP MS", including subfamilies: "A", "N", "X", "R", and "K". Based on Monaspace version 001.400.';
  assert.deepEqual(reservedNameHits('WPMSA', monaspace), ['WP MS']);
  assert.deepEqual(reservedNameHits('GentiumBook', 'with Reserved Font Name "Gentium".'), ['Gentium']);
  assert.deepEqual(reservedNameHits('Silabario', 'with Reserved Font Names "Andika" and "SIL".'), ['SIL']);
  assert.deepEqual(reservedNameHits('MyTextFont', 'with Reserved Font Name "Text".'), [], '"text" is not a reserved word');
  assert.deepEqual(reservedNameHits('NiceTextSans', 'with Reserved Font Name "Text Sans".'), ['Text Sans'], 'a whole name of two words');
  assert.deepEqual(reservedNameHits('WPNameSans', 'with Reserved Font Name <Reserved Font Name>.'), []);
  // What the missed shapes change: WPDSE is under its original author's name.
  const dse = 'Copyright (c) 2020, Darren Embry (<https://webonastick.com/>), with\r\nReserved Font Name DSE Typewriter.\r\n\r\n'
    + '(c) 2026 Winston Payne/Chairzard (https://github.com/Chairzard/WP-Fonts), with reserved font name WP Charles.\r\n';
  assert.deepEqual(reservedNameHits('WPDSE', dse), ['DSE Typewriter']);
  assert.deepEqual(reservedNameHits('WPBxtter', 'with\r\nreserved font name WP Bxtter. Based on Bitter v.3.021.'), ['WP Bxtter']);
  // A licence's body text breaks a line after "with" as well: nothing is declared there.
  assert.deepEqual(reservedFontNames('reproduction, and distribution of the Work otherwise complies with\r\nthe license.'), []);
  // WP-Fonts 9.0 breaks a declaration between "font" and "name" (IBM Plex Serif - WP Marquee).
  const marquee = 'Copyright © 2017 IBM Corp. with Reserved Font Name "Plex"\n\n'
    + '(c) 2026 Winston Payne/Chairzard (https://github.com/Chairzard/WP-Fonts), with reserved font\nname WP Marquee. Based on IBM Plex Serif v.1.0.';
  assert.deepEqual(reservedFontNames(marquee), ['Plex', 'WP Marquee']);
  assert.deepEqual(reservedNameHits('WPMarquee', marquee), ['WP Marquee']);
});

test('a reserved name fails a family, or leaves it as published, by the rule and what is out', () => {
  const text = 'Copyright 2018 The Lexend Project Authors, with Reserved Font Name “RevReading Lexend”.\n\n'
    + '(c) 2026 Winston Payne/Chairzard (https://github.com/Chairzard/WP-Fonts), with reserved font name WP Luthor. Based on Lexend 1.007.';
  const decision = (extra) => rfnDecision({ name: 'WPLuthor', text, strict: true, published: true, ...extra });
  assert.equal(decision({}), 'fail');
  assert.equal(decision({ strict: false }), 'kept');
  assert.equal(decision({ strict: false, published: false }), 'fail');
  assert.equal(decision({ override: 'Winston Payne agreed in writing on 2026-12-03 that the name stays.' }), 'ok');
  assert.equal(decision({ name: 'Verano' }), 'ok');
  assert.equal(decision({ text: null }), 'ok');
  assert.equal(rfnMessage('WPLuthor', ['WP Luthor']),
    'WPLuthor uses a Reserved Font Name of its licence (declared: WP Luthor): a rasterized family needs another name or an `rfnOverride`');
});

test('a family that is not published yet is refused when its licence cannot be read', () => {
  // The check needs the licence. Without one a new family would be published
  // unchecked — and without a licence file.
  assert.equal(rfnDecision({ name: 'Fresh', text: null, published: false }), 'unreadable');
  assert.equal(rfnDecision({ name: 'Fresh', text: null, published: false, strict: false }), 'unreadable');
  assert.equal(rfnDecision({ name: 'Old', text: null, published: true }), 'ok', 'what readers have stays');
  assert.equal(noLicenseMessage({ name: 'Fresh', licenseFile: 'OFL.txt' }),
    'Fresh is not published yet and its licence text could not be read (OFL.txt was not fetched): a new family is not built unchecked');
  assert.equal(noLicenseMessage({ name: 'Fresh' }),
    'Fresh is not published yet and its licence text could not be read (no licenseFile is declared): a new family is not built unchecked');
});

test('the name check of a configuration refuses, keeps and lists by what is published', () => {
  const luthor = 'with reserved font name WP Luthor.';
  const config = { families: [
    { name: 'WPLuthor', licenseFile: 'OFL.txt' },          // published under a reserved name
    { name: 'Fresh', licenseFile: 'OFL.txt' },             // new, a clean name
    { name: 'FreshLuthor', licenseFile: 'OFL.txt' },       // new, under a reserved name
    { name: 'NoLicence', licenseFile: 'OFL.txt' },         // new, its licence not on disk
    { name: 'OldNoLicence' },                              // published without a readable licence
    { name: 'Agreed', rfnOverride: 'The holder agreed in writing on 2026-12-03 that the name stays.' },
  ] };
  const texts = new Map([['WPLuthor', luthor], ['Fresh', OFL], ['FreshLuthor', luthor], ['OldNoLicence', ''], ['Agreed', luthor]]);
  const published = new Set(['WPLuthor', 'OldNoLicence', 'Agreed']);
  const check = (strict) => nameChecks({ config, texts, strict, published });
  // rfnStrict off: what is published stays, and is listed; a new name is refused whatever the flag says.
  const off = check(false);
  assert.deepEqual([...off.refused.keys()].sort(), ['FreshLuthor', 'NoLicence']);
  assert.match(off.refused.get('FreshLuthor'), /uses a Reserved Font Name of its licence \(declared: WP Luthor\)/);
  assert.match(off.refused.get('NoLicence'), /OFL\.txt was not fetched/);
  assert.deepEqual([...off.kept], ['WPLuthor']);
  assert.deepEqual([...off.overrides], ['Agreed']);
  assert.deepEqual([...check(true).refused.keys()].sort(), ['FreshLuthor', 'NoLicence', 'WPLuthor']);
  assert.deepEqual([...check(true).kept], []);
});

test('a family the run does not build is not refused for a licence the run did not fetch', () => {
  const luthor = 'with reserved font name WP Luthor.';
  const config = { families: [
    { name: 'Fresh', licenseFile: 'OFL.txt' },        // this run builds it
    { name: 'FreshLuthor', licenseFile: 'OFL.txt' },  // new, under a reserved name
    { name: 'NoLicence', licenseFile: 'OFL.txt' },    // outside the run: its licence was not fetched
  ] };
  const texts = new Map([['Fresh', OFL], ['FreshLuthor', luthor]]);
  // `--only Fresh` fetched Fresh's licence and nobody else's: NoLicence is left alone …
  const outside = nameChecks({ config, texts, strict: true, published: new Set(), building: new Set(['Fresh']) });
  assert.deepEqual([...outside.refused.keys()], ['FreshLuthor']);
  // … and a run that builds it refuses it.
  const inside = nameChecks({ config, texts, strict: true, published: new Set(), building: new Set(['Fresh', 'NoLicence']) });
  assert.deepEqual([...inside.refused.keys()], ['FreshLuthor', 'NoLicence']);
});
