// Repairs Wave 3 club crests where the generic Wikipedia search picked an
// unrelated image. Clubs without a standalone crest fall back to their
// national federation badge.
import fs from 'node:fs';
import path from 'node:path';
import { wave3NewNations } from './expansionWave3Data.mjs';

const UA =
  'GlobalFootballDatabase/3.0 (https://github.com/admin/global-football-database; contact: admin@local.test) node-fetch';
const manifestPath = 'src/data/assets-manifest.json';
const compsPath = 'src/data/seed/competitions.json';
const clubsDir = 'src/data/seed/clubs';
const publicClubsDir = 'public/assets/clubs';

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const competitions = JSON.parse(fs.readFileSync(compsPath, 'utf8'));

const directCrests = {
  'club:bhr-manama': 'Manama_Club.png',
  'club:tjk-istaravshan': 'FK_Istaravshan_logo.png',
};

const federationFallbacks = new Set([
  'club:bfa-salitas',
  'club:cpv-boavista-praia',
  'club:cpv-academica-mindelo',
  'club:cpv-vulcanicos',
  'club:cub-granma',
  'club:gui-etoile-guinee',
  'club:gui-ashanti-golden-boys',
  'club:gui-santoba',
  'club:ken-kcb',
  'club:nca-jalapa',
  'club:nca-matagalpa',
  'club:sam-vaivase-tai',
  'club:sam-lepea',
  'club:sam-vaimoso',
  'club:sam-fc-samoa',
  'club:sur-notch',
  'club:van-galaxy',
  'club:van-yatel',
  'club:van-mauriki',
]);

const nationByCountry = new Map(wave3NewNations.map((n) => [n.countryId, n]));

function getExt(url, mime) {
  const clean = url.split('?')[0].toLowerCase();
  if (clean.endsWith('.svg') || mime === 'image/svg+xml') return '.svg';
  if (clean.endsWith('.png') || mime === 'image/png') return '.png';
  if (clean.endsWith('.webp') || mime === 'image/webp') return '.webp';
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg') || mime === 'image/jpeg') return '.jpg';
  return '.png';
}

async function resolveFile(wikiFile) {
  const clean = wikiFile.replace(/ /g, '_');
  for (const endpoint of [
    'https://en.wikipedia.org/w/api.php',
    'https://commons.wikimedia.org/w/api.php',
  ]) {
    const url = `${endpoint}?action=query&titles=File:${encodeURIComponent(clean)}&prop=imageinfo&iiprop=url|mime&format=json`;
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!res.ok) continue;
    const data = await res.json();
    for (const page of Object.values(data.query?.pages || {})) {
      const ii = page.imageinfo?.[0];
      if (ii?.url) return { url: ii.url.split('?')[0], mime: ii.mime };
    }
    await new Promise((r) => setTimeout(r, 800));
  }
  return null;
}

async function download(url, dest) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length < 100) throw new Error(`Too small: ${url}`);
  fs.writeFileSync(dest, buffer);
}

function removeOldAsset(record) {
  const oldPath = record.logo;
  if (oldPath && fs.existsSync(path.join('public', oldPath.replace(/^\//, '')))) {
    fs.unlinkSync(path.join('public', oldPath.replace(/^\//, '')));
  }
  if (oldPath) delete manifest.clubs[oldPath];
}

async function main() {
  for (const file of fs.readdirSync(clubsDir)) {
    if (!file.endsWith('.json')) continue;
    const full = path.join(clubsDir, file);
    const records = JSON.parse(fs.readFileSync(full, 'utf8'));
    let changed = false;

    for (const record of records) {
      if (!directCrests[record.id] && !federationFallbacks.has(record.id)) continue;
      const countryCode = record.countryId.replace('country:', '');
      const slug = record.id.replace(`club:${countryCode}-`, '');

      if (directCrests[record.id]) {
        const info = await resolveFile(directCrests[record.id]);
        if (!info) {
          console.warn(`Could not resolve ${record.id}; using federation`);
          federationFallbacks.add(record.id);
        } else {
          const ext = getExt(info.url, info.mime);
          const relPath = `/assets/clubs/${countryCode}-${slug}${ext}`;
          removeOldAsset(record);
          await download(info.url, path.join(publicClubsDir, `${countryCode}-${slug}${ext}`));
          record.logo = relPath;
          manifest.clubs[relPath] = info.url;
          changed = true;
          console.log(`Crest fixed: ${record.id} -> ${relPath}`);
          await new Promise((r) => setTimeout(r, 500));
          continue;
        }
      }

      if (federationFallbacks.has(record.id)) {
        const nation = nationByCountry.get(record.countryId);
        const cup = competitions.find((c) => c.id === nation?.cup?.id);
        if (!cup?.logo) throw new Error(`No federation logo source for ${record.id}`);
        const ext = path.extname(cup.logo);
        const relPath = `/assets/clubs/${countryCode}-${slug}${ext}`;
        removeOldAsset(record);
        fs.copyFileSync(path.join('public', cup.logo.replace(/^\//, '')), path.join(publicClubsDir, `${countryCode}-${slug}${ext}`));
        record.logo = relPath;
        manifest.clubs[relPath] = manifest.competitions[cup.logo];
        changed = true;
        console.log(`Federation fallback: ${record.id} -> ${relPath}`);
      }
    }

    if (changed) fs.writeFileSync(full, JSON.stringify(records, null, 2) + '\n', 'utf8');
  }

  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log('Wave 3 crest repair complete.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
