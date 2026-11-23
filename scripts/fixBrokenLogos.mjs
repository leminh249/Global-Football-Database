// Repairs broken, non-logo (stadium/landscape/portrait/map/trophy photo),
// wrong-club/league, and mislabeled-GIF-as-SVG assets across competitions and clubs.
import fs from 'node:fs';
import path from 'node:path';

const UA =
  'GlobalFootballDatabase/3.1 (https://github.com/admin/global-football-database; contact: admin@local.test) node-fetch';

const manifestPath = 'src/data/assets-manifest.json';
const compsPath = 'src/data/seed/competitions.json';
const clubsDir = 'src/data/seed/clubs';

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const competitions = JSON.parse(fs.readFileSync(compsPath, 'utf8'));

// Direct verified URLs or Wikimedia file lookups
const competitionFixes = {
  'competition:cze-first-league': {
    url: 'https://upload.wikimedia.org/wikipedia/commons/c/c7/ChanceLiga-Horiz-DeepBlue-RGB.png',
  },
  'competition:gre-super-league': {
    wiki: { host: 'commons.wikimedia.org', file: 'Stoiximan_Super_League_Greece_logo.svg' },
  },
  'competition:aut-austrian-cup': {
    url: 'https://upload.wikimedia.org/wikipedia/de/9/9e/Logo_%C3%96FB-Cup_2010-11_%28klein_quer%29.png',
  },
  'competition:pol-polish-cup': {
    url: 'https://upload.wikimedia.org/wikipedia/en/1/1f/Polish_Cup_logo.png',
  },
  'competition:tah-tahiti-cup': {
    url: 'https://upload.wikimedia.org/wikipedia/en/a/a1/Tahiti_FA_%282016%E2%80%93%29.svg',
  },
  'competition:ecu-ligapro': {
    url: 'https://upload.wikimedia.org/wikipedia/commons/f/fc/Football_of_Ecuador_-_Liga_Pro_logo_%28normal%29.svg',
  },
  'competition:cyp-first-division': {
    url: 'https://upload.wikimedia.org/wikipedia/el/a/a2/Cyta_Championship_Logo.png',
  },
  'competition:ukr-super-cup': {
    url: 'https://upload.wikimedia.org/wikipedia/uk/b/b7/Scup2015_logo.jpg',
  },
  'competition:cro-croatian-cup': {
    copyFromComp: 'competition:cro-super-cup',
  },
  'competition:svk-slovak-cup': {
    url: 'https://upload.wikimedia.org/wikipedia/en/9/9e/Slovnaft_Cup_2014-15.png',
  },
};

const clubFixes = {
  'club:bol-san-antonio-bulo-bulo': {
    url: 'https://assets.football-logos.cc/logos/bolivia/700x700/san-antonio-bulo-bulo.c3ca1a66.png',
    fallbackComp: 'competition:bol-division-profesional',
  },
  'club:cmr-gazelle-fa': {
    url: 'https://upload.wikimedia.org/wikipedia/fr/d/d4/Gazelle_FA_Garoua_Logo.png',
  },
  'club:cmr-aigle-royal': {
    url: 'https://upload.wikimedia.org/wikipedia/en/a/a1/Aigle_Royal.jpg',
  },
  'club:col-cortulua': {
    url: 'https://upload.wikimedia.org/wikipedia/en/b/ba/Internacional_F.C._de_Palmira.png',
  },
  'club:col-real-cartagena': {
    wiki: { host: 'es.wikipedia.org', file: 'Escudo_Real_Cartagena_(antiguo).png' },
    sportsDb: 'Real Cartagena',
    fallbackComp: 'competition:col-primera-b',
  },
  'club:cro-rijeka': {
    url: 'https://upload.wikimedia.org/wikipedia/en/4/47/HNK_Rijeka_logo.webp',
  },
  'club:cro-varazdin': {
    url: 'https://upload.wikimedia.org/wikipedia/commons/d/d8/NK_Varazdin_%282012%29.svg',
  },
  'club:ecu-macara': {
    url: 'https://upload.wikimedia.org/wikipedia/en/f/f8/Club_Deportivo_Macar%C3%A1.svg',
  },
  'club:egy-tersana-sc': {
    url: 'https://upload.wikimedia.org/wikipedia/ar/d/d9/Tersana_sc.png',
  },
  'club:hai-don-bosco': {
    url: 'https://upload.wikimedia.org/wikipedia/en/5/5b/Don_Bosco_FC_Logo.png',
  },
  'club:hai-baltimore-sc': {
    url: 'https://upload.wikimedia.org/wikipedia/en/1/13/Baltimore_SC.png',
  },
  'club:hon-juticalpa': {
    sportsDb: 'Juticalpa',
    fallbackComp: 'competition:hon-copa-presidente',
  },
  'club:jam-montego-bay-united': {
    sportsDb: 'Montego Bay United',
    fallbackComp: 'competition:jam-champions-cup',
  },
  'club:mar-kac-kenitra': {
    url: 'https://upload.wikimedia.org/wikipedia/fr/2/2d/KAC_de_K%C3%A9nitra_%28logo%29.svg',
  },
  'club:mar-raja-beni-mellal': {
    url: 'https://upload.wikimedia.org/wikipedia/fr/f/fc/Raja_B%C3%A9ni_Mellal_%28logo%29.svg',
  },
  'club:mli-bougouni': {
    url: 'https://upload.wikimedia.org/wikipedia/fr/8/85/US_Bougouni_-_logo.png',
  },
  'club:oma-al-rustaq': {
    wiki: { host: 'ar.wikipedia.org', file: 'Al_Rustaq_Club_logo.png' },
    sportsDb: 'Al-Rustaq',
    fallbackComp: 'competition:oma-professional-league',
  },
  'club:oma-ibri': {
    sportsDb: 'Ibri',
    fallbackComp: 'competition:oma-professional-league',
  },
  'club:per-universidad-cesar-vallejo': {
    url: 'https://upload.wikimedia.org/wikipedia/commons/1/1b/Escudo_UCV.png',
  },
  'club:sen-us-goree': {
    url: 'https://upload.wikimedia.org/wikipedia/fr/a/ac/IMG_Usgorre.jpeg',
  },
  'club:sen-linguere': {
    url: 'https://upload.wikimedia.org/wikipedia/fr/4/4b/Ascelinguere.png',
  },
  'club:tan-kmc-fc': {
    url: 'https://assets.football-logos.cc/logos/tanzania/700x700/kmc-fc.ddffdc02.png',
    sportsDb: 'KMC',
    fallbackComp: 'competition:tan-premier-league',
  },
  'club:vie-phu-dong-ninh-binh': {
    url: 'https://assets.football-logos.cc/logos/vietnam/700x700/ninh-binh.5c038a8b.png',
    wiki: { host: 'vi.wikipedia.org', file: 'Logo_CLB_Ninh_Bình.png' },
    fallbackComp: 'competition:vie-v-league-2',
  },
  'club:vie-binh-phuoc': {
    wiki: { host: 'vi.wikipedia.org', file: 'FILE-LOGO-THANH-PHO-DONG-NAI-01-300x300.png' },
    sportsDb: 'Binh Phuoc',
    fallbackComp: 'competition:vie-v-league-2',
  },
  'club:vie-dong-thap': {
    url: 'https://upload.wikimedia.org/wikipedia/vi/3/33/Dong_Thap_FC.png',
  },
  'club:civ-lys-sassandra': {
    sportsDb: 'LYS Sassandra',
    fallbackComp: 'competition:civ-super-cup',
  },
  'club:png-morobe-wawens': {
    sportsDb: 'Morobe Wawens',
    fallbackComp: 'competition:ofc-champions-league',
  },
  'club:fij-labasa': {
    sportsDb: 'Labasa',
    fallbackComp: 'competition:fij-super-cup',
  },
  'club:crc-santa-ana': {
    sportsDb: 'Santa Ana',
    fallbackComp: 'competition:crc-liga-fpd',
  },
  'club:cod-cs-don-bosco': { renameGifFromSvg: true },
  'club:cod-sm-sanga-balende': { renameGifFromSvg: true },
  'club:mli-usfas-bamako': { renameGifFromSvg: true },
};

function detectExtFromBuffer(buf, fallbackExt) {
  if (buf.length >= 4 && buf.readUInt32BE(0) === 0x89504e47) return '.png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  if (buf.length >= 6 && buf.slice(0, 6).toString('ascii').startsWith('GIF8')) return '.gif';
  if (buf.length >= 12 && buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') return '.webp';
  const head = buf.slice(0, 512).toString('utf8').trimStart();
  if (head.startsWith('<?xml') || head.startsWith('<svg') || head.includes('<svg')) return '.svg';
  return fallbackExt;
}

async function resolveWikiFile(host, file) {
  const clean = file.replace(/ /g, '_');
  const url = `https://${host}/w/api.php?action=query&titles=File:${encodeURIComponent(clean)}&prop=imageinfo&iiprop=url|mime&format=json`;
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) return null;
  const data = await res.json();
  for (const p of Object.values(data.query?.pages || {})) {
    const ii = p.imageinfo?.[0];
    if (ii?.url) return ii.url.split('?')[0];
  }
  return null;
}

async function resolveSportsDbBadge(query) {
  const url = `https://www.thesportsdb.com/api/v1/json/3/searchteams.php?t=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) return null;
  const data = await res.json();
  const teams = (data.teams || []).filter((t) => t.strSport === 'Soccer' && t.strBadge);
  if (teams.length > 0) return teams[0].strBadge;
  return null;
}

async function downloadValidImage(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 100) throw new Error(`Too small (${buf.length}B): ${url}`);
  const ext = detectExtFromBuffer(buf, null);
  if (!ext) throw new Error(`Unrecognized image format for ${url}`);
  return { buf, ext, url };
}

async function resolveFix(spec) {
  if (spec.url) {
    try {
      return await downloadValidImage(spec.url);
    } catch (e) {
      console.warn(`  Primary URL failed (${spec.url}): ${e.message}`);
    }
  }
  if (spec.wiki) {
    try {
      const wUrl = await resolveWikiFile(spec.wiki.host, spec.wiki.file);
      if (wUrl) return await downloadValidImage(wUrl);
    } catch (e) {
      console.warn(`  Wiki failed (${spec.wiki.file}): ${e.message}`);
    }
  }
  if (spec.sportsDb) {
    try {
      const sUrl = await resolveSportsDbBadge(spec.sportsDb);
      if (sUrl) return await downloadValidImage(sUrl);
    } catch (e) {
      console.warn(`  SportsDB failed (${spec.sportsDb}): ${e.message}`);
    }
  }
  return null;
}

function removeOldFile(relPath, manifestBucket) {
  if (!relPath) return;
  const full = path.join('public', relPath.replace(/^\//, ''));
  if (fs.existsSync(full)) fs.unlinkSync(full);
  delete manifest[manifestBucket][relPath];
}

async function main() {
  let compsChanged = false;

  console.log('=== FIXING COMPETITIONS ===');
  for (const comp of competitions) {
    const spec = competitionFixes[comp.id];
    if (!spec) continue;
    const baseSlug = path.basename(comp.logo, path.extname(comp.logo));

    if (spec.copyFromComp) {
      const srcComp = competitions.find((c) => c.id === spec.copyFromComp);
      const ext = path.extname(srcComp.logo);
      const newRel = `/assets/competitions/${baseSlug}${ext}`;
      removeOldFile(comp.logo, 'competitions');
      fs.copyFileSync(
        path.join('public', srcComp.logo.replace(/^\//, '')),
        path.join('public', newRel.replace(/^\//, '')),
      );
      comp.logo = newRel;
      manifest.competitions[newRel] = manifest.competitions[srcComp.logo];
      compsChanged = true;
      console.log(`  [COPY] ${comp.id} -> ${newRel}`);
      continue;
    }

    const img = await resolveFix(spec);
    if (!img) {
      console.error(`  [FAIL] ${comp.id}`);
      continue;
    }
    const newRel = `/assets/competitions/${baseSlug}${img.ext}`;
    removeOldFile(comp.logo, 'competitions');
    fs.writeFileSync(path.join('public', newRel.replace(/^\//, '')), img.buf);
    comp.logo = newRel;
    manifest.competitions[newRel] = img.url;
    compsChanged = true;
    console.log(`  [FIXED] ${comp.id} -> ${newRel} (${Math.round(img.buf.length / 1024)}KB)`);
    await new Promise((r) => setTimeout(r, 250));
  }

  if (compsChanged) {
    fs.writeFileSync(compsPath, JSON.stringify(competitions, null, 2) + '\n', 'utf8');
  }

  console.log('\n=== FIXING CLUBS ===');
  for (const file of fs.readdirSync(clubsDir)) {
    if (!file.endsWith('.json')) continue;
    const fullPath = path.join(clubsDir, file);
    const records = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    let changed = false;

    for (const club of records) {
      const spec = clubFixes[club.id];
      if (!spec) continue;
      const baseSlug = path.basename(club.logo, path.extname(club.logo));

      if (spec.renameGifFromSvg) {
        const oldFull = path.join('public', club.logo.replace(/^\//, ''));
        const buf = fs.readFileSync(oldFull);
        const realExt = detectExtFromBuffer(buf, '.gif');
        const newRel = `/assets/clubs/${baseSlug}${realExt}`;
        const oldUrl = manifest.clubs[club.logo];
        removeOldFile(club.logo, 'clubs');
        fs.writeFileSync(path.join('public', newRel.replace(/^\//, '')), buf);
        club.logo = newRel;
        manifest.clubs[newRel] = oldUrl;
        changed = true;
        console.log(`  [RENAME] ${club.id} -> ${newRel}`);
        continue;
      }

      const img = await resolveFix(spec);
      if (img) {
        const newRel = `/assets/clubs/${baseSlug}${img.ext}`;
        removeOldFile(club.logo, 'clubs');
        fs.writeFileSync(path.join('public', newRel.replace(/^\//, '')), img.buf);
        club.logo = newRel;
        manifest.clubs[newRel] = img.url;
        changed = true;
        console.log(`  [FIXED] ${club.id} -> ${newRel} (${Math.round(img.buf.length / 1024)}KB)`);
      } else if (spec.fallbackComp) {
        const srcComp = competitions.find((c) => c.id === spec.fallbackComp);
        if (!srcComp?.logo) {
          console.error(`  [FAIL] ${club.id} (no fallback ${spec.fallbackComp})`);
          continue;
        }
        const ext = path.extname(srcComp.logo);
        const newRel = `/assets/clubs/${baseSlug}${ext}`;
        removeOldFile(club.logo, 'clubs');
        fs.copyFileSync(
          path.join('public', srcComp.logo.replace(/^\//, '')),
          path.join('public', newRel.replace(/^\//, '')),
        );
        club.logo = newRel;
        manifest.clubs[newRel] = manifest.competitions[srcComp.logo];
        changed = true;
        console.log(`  [FALLBACK] ${club.id} -> ${newRel} (from ${spec.fallbackComp})`);
      } else {
        console.error(`  [FAIL] ${club.id}`);
      }
      await new Promise((r) => setTimeout(r, 250));
    }

    if (changed) {
      fs.writeFileSync(fullPath, JSON.stringify(records, null, 2) + '\n', 'utf8');
    }
  }

  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log('\nDone.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
