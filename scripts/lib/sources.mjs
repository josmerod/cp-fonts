// The sources of the families a run builds: downloaded into a folder of their
// own, from a clean folder, and — for a family pinned to a repository of its
// own — every file checked against the sha256 the entry declares before
// anything of it is used. `root` is the repository; `fetchBin(url, dest)`
// downloads and returns the bytes, as build-fonts.mjs does.
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { checkDownload } from './families.mjs';
import { isPinned, sourceFile, STYLES } from './plan.mjs';

const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');

// Run `worker` over `items`, at most `limit` at a time.
export async function mapLimit(items, limit, worker) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await worker(items[next++]);
  }));
}

// One record per family: the styles it has and why it cannot be built, if it
// cannot. A family without a Regular face is reported, not thrown: it must not
// sink the other families.
export async function fetchSources(config, families, { root, fetchBin, jobs = 1, log = () => {} }) {
  const cpfonts = join(root, 'workspace', 'fonts', 'cpfonts');
  const summary = [];
  await mapLimit(families, jobs, async (fam) => {
    const famDir = join(root, 'workspace', 'fonts', fam.name);
    await rm(famDir, { recursive: true, force: true });
    await rm(join(cpfonts, fam.name), { recursive: true, force: true });
    await mkdir(famDir, { recursive: true });
    // A pinned family comes from a repository of its own, at a fixed commit.
    const raw = `https://raw.githubusercontent.com/${fam.upstream || config.upstream}/${fam.upstreamRef || config.upstreamRef}/`;
    const pinned = isPinned(fam);
    const hashes = (pinned && fam.sha256) || {};
    const styles = [];
    let error = null;
    for (const style of STYLES) {
      // families.json may map styles to exact upstream filenames (OTF
      // extensions, TeX-style -Roman base faces); the local copy always uses
      // the standard <Name>-<Style> stem so crossglyph resolves the family.
      const src = sourceFile(fam, style);
      const local = `${fam.name}-${style}.${src.toLowerCase().endsWith('.otf') ? 'otf' : 'ttf'}`;
      // A pinned family fetches what it declares a hash for, and nothing else.
      if (pinned && hashes[style.toLowerCase()] === undefined) {
        if (style === 'Regular') error = 'a pinned family must declare sha256.regular';
        continue;
      }
      try {
        const bytes = await fetchBin(`${raw}${encPath(fam.source)}/${encPath(src)}`, join(famDir, local));
        const problem = pinned ? checkDownload(src, bytes, hashes[style.toLowerCase()]) : null;
        if (problem) throw new Error(problem);
        styles.push(style);
      } catch (e) {
        if (style === 'Regular' || pinned) {
          error = pinned ? e.message : `no Regular face upstream (${e.message})`;
          break;
        }
      }
    }
    const licFile = join(root, 'licenses', `${fam.name}-${fam.licenseFile}`);
    if (!error && fam.licenseFile) {
      try {
        await mkdir(join(root, 'licenses'), { recursive: true });
        // licenseUrl overrides the WP-Fonts folder (for families whose
        // upstream folder ships no license file).
        const licUrl = fam.licenseUrl || `${raw}${encPath(fam.source)}/${encPath(fam.licenseFile)}`;
        const bytes = await fetchBin(licUrl, licFile);
        if (pinned) {
          const problem = checkDownload(fam.licenseFile, bytes, hashes.license);
          if (problem) throw new Error(problem);
        }
      } catch (e) {
        if (!pinned) log(`  note: ${fam.name}: license file not fetched (${e.message})`);
        else {
          // One of a pinned family's checked files: unchecked, it is not left
          // in licenses/ either.
          error = `license file: ${e.message}`;
          await rm(licFile, { force: true });
        }
      }
    }
    summary.push({ fam, styles, error });
    log(`  ${fam.name}: ${error ? 'FAILED: ' + error : styles.join(', ')}`);
  });
  return summary;
}
