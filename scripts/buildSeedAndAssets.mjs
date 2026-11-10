import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

import { leaguesData } from './clubData.mjs';
import { conmebolLeagues } from './clubDataConmebol.mjs';
import { concacafLeagues } from './clubDataConcacaf.mjs';
import { afcLeagues } from './clubDataAfc.mjs';
import { cafOfcLeagues } from './clubDataCafOfc.mjs';
import { compWikiNames } from './verifyCompMappings.mjs';

function escapeXml(unsafe) {
  return String(unsafe).replace(/[<>&'"]/g, (c) => {
    switch (c) {
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '&':
        return '&amp;';
      case '\'':
        return '&apos;';
      case '"':
        return '&quot;';
      default:
        return c;
    }
  });
}

function generateClubSvg(club) {
  const p = club.colors?.primary || '#1E3A8A';
  const s = club.colors?.secondary || '#F3F4F6';
  const name = club.shortName || club.name;
  const initials = escapeXml(
    name
      .split(/\s+/)
      .map((w) => w[0])
      .join('')
      .slice(0, 3)
      .toUpperCase() || 'FC',
  );
  const safeName = escapeXml(name.length > 14 ? name.slice(0, 13) + '.' : name);
  const year = club.founded || 1900;
  const repStars =
    club.reputation >= 75 ? '★★★' : club.reputation >= 65 ? '★★' : club.reputation >= 55 ? '★' : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 240" width="200" height="240">
  <defs>
    <linearGradient id="shieldGrad_${club.slug}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${p}" />
      <stop offset="100%" stop-color="${s}" stop-opacity="0.8" />
    </linearGradient>
    <linearGradient id="goldGrad_${club.slug}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFDF00" />
      <stop offset="100%" stop-color="#D4AF37" />
    </linearGradient>
    <filter id="shadow_${club.slug}" x="-10%" y="-10%" width="130%" height="130%">
      <feDropShadow dx="2" dy="4" stdDeviation="4" flood-opacity="0.35"/>
    </filter>
  </defs>
  <!-- Outer Shield -->
  <path d="M25,25 L175,25 Q175,145 100,225 Q25,145 25,25 Z" fill="url(#shieldGrad_${club.slug})" stroke="${s}" stroke-width="6" filter="url(#shadow_${club.slug})"/>
  <!-- Inner Border -->
  <path d="M35,35 L165,35 Q165,140 100,212 Q35,140 35,35 Z" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-opacity="0.5"/>
  <!-- Top Banner / Stars -->
  <text x="100" y="55" font-family="Arial, Helvetica, sans-serif" font-size="12" font-weight="bold" fill="url(#goldGrad_${club.slug})" text-anchor="middle" letter-spacing="3">${repStars}</text>
  <!-- Center Emblem -->
  <circle cx="100" cy="115" r="42" fill="#FFFFFF" fill-opacity="0.18" stroke="${s}" stroke-width="3"/>
  <text x="100" y="125" font-family="Arial, Helvetica, sans-serif" font-size="28" font-weight="900" fill="#FFFFFF" text-anchor="middle" letter-spacing="2">${initials}</text>
  <!-- Club Name Banner -->
  <rect x="35" y="165" width="130" height="22" rx="4" fill="#000000" fill-opacity="0.35"/>
  <text x="100" y="180" font-family="Arial, Helvetica, sans-serif" font-size="11" font-weight="bold" fill="#FFFFFF" text-anchor="middle">${safeName}</text>
  <!-- Founded Year -->
  <text x="100" y="202" font-family="Arial, Helvetica, sans-serif" font-size="10" font-weight="600" fill="${s}" text-anchor="middle" letter-spacing="1">EST. ${year}</text>
</svg>`;
}

function generateCompetitionSvg(comp) {
  const shortName = escapeXml(comp.shortName || comp.name);
  const type = comp.type;
  const isCup = type === 'cup';
  const isSuperCup = type === 'domestic_super_cup';

  const primaryCol = isCup ? '#0284C7' : isSuperCup ? '#D97706' : '#15803D';
  const accentCol = isCup ? '#38BDF8' : isSuperCup ? '#FBBF24' : '#4ADE80';
  const badgeTitle = isCup ? 'NATIONAL CUP' : isSuperCup ? 'SUPER CUP' : 'CHAMPIONSHIP';
  const safeId = comp.id.replace(/[^a-zA-Z0-9_-]/g, '_');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 240" width="300" height="240">
  <defs>
    <linearGradient id="compGrad_${safeId}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${primaryCol}" />
      <stop offset="100%" stop-color="#0F172A" />
    </linearGradient>
    <filter id="compShadow_${safeId}" x="-10%" y="-10%" width="130%" height="130%">
      <feDropShadow dx="2" dy="4" stdDeviation="5" flood-opacity="0.4"/>
    </filter>
  </defs>
  <!-- Outer Badge -->
  <rect x="20" y="20" width="260" height="200" rx="20" fill="url(#compGrad_${safeId})" stroke="${accentCol}" stroke-width="4" filter="url(#compShadow_${safeId})"/>
  <rect x="28" y="28" width="244" height="184" rx="14" fill="none" stroke="#FFFFFF" stroke-width="1.5" stroke-opacity="0.3"/>
  
  <!-- Header Tag -->
  <rect x="75" y="42" width="150" height="24" rx="12" fill="${accentCol}" fill-opacity="0.25"/>
  <text x="150" y="58" font-family="Arial, Helvetica, sans-serif" font-size="11" font-weight="bold" fill="${accentCol}" text-anchor="middle" letter-spacing="2">${badgeTitle}</text>
  
  <!-- Icon Graphics -->
  ${
    isCup
      ? `
  <!-- Trophy Silhouette -->
  <path d="M125,78 L175,78 L170,120 Q150,135 130,120 Z M120,85 Q105,85 110,105 Q115,115 127,115 M180,85 Q195,85 190,105 Q185,115 173,115 M145,130 L145,145 L135,145 L135,152 L165,152 L165,145 L155,145 L155,130" fill="none" stroke="${accentCol}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  `
      : isSuperCup
        ? `
  <!-- Crown / Starburst -->
  <path d="M115,115 L125,82 L140,100 L150,75 L160,100 L175,82 L185,115 Z" fill="${accentCol}" fill-opacity="0.4" stroke="${accentCol}" stroke-width="3"/>
  <circle cx="150" cy="115" r="22" fill="#FFFFFF" fill-opacity="0.2" stroke="${accentCol}" stroke-width="2"/>
  <text x="150" y="122" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="900" fill="#FFFFFF" text-anchor="middle">★</text>
  `
        : `
  <!-- Star / League Emblem -->
  <polygon points="150,75 158,95 180,95 162,108 168,128 150,116 132,128 138,108 120,95 142,95" fill="${accentCol}" stroke="#FFFFFF" stroke-width="1.5"/>
  `
  }

  <!-- Title -->
  <text x="150" y="180" font-family="Arial, Helvetica, sans-serif" font-size="17" font-weight="800" fill="#FFFFFF" text-anchor="middle">${shortName}</text>
  <text x="150" y="200" font-family="Arial, Helvetica, sans-serif" font-size="10" font-weight="600" fill="${accentCol}" text-anchor="middle" letter-spacing="1">OFFICIAL COMPETITION</text>
</svg>`;
}

async function main() {
  console.log('--- Starting Seed Data and Asset Generation ---');

  const allLeagues = [
    ...leaguesData,
    ...conmebolLeagues,
    ...concacafLeagues,
    ...afcLeagues,
    ...cafOfcLeagues,
  ];

  console.log(`Loaded ${allLeagues.length} leagues.`);

  const manifestPath = path.resolve('src/data/assets-manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  const clubsDir = path.resolve('src/data/seed/clubs');
  const publicClubsDir = path.resolve('public/assets/clubs');
  const publicCompsDir = path.resolve('public/assets/competitions');

  fs.mkdirSync(clubsDir, { recursive: true });
  fs.mkdirSync(publicClubsDir, { recursive: true });
  fs.mkdirSync(publicCompsDir, { recursive: true });

  let totalClubsGenerated = 0;

  for (const league of allLeagues) {
    const countryCode = league.countryId.replace('country:', '');
    const clubRecords = [];

    for (const club of league.clubs) {
      const clubId = `club:${countryCode}-${club.slug}`;
      const logoPath = `/assets/clubs/${countryCode}-${club.slug}.svg`;

      const record = {
        id: clubId,
        name: club.name,
        shortName: club.shortName,
        countryId: league.countryId,
        city: club.city,
        stadium: club.stadium,
        capacity: club.capacity,
        founded: club.founded,
        colors: {
          primary: club.colors.primary,
          secondary: club.colors.secondary,
        },
        logo: logoPath,
        reputation: club.reputation,
        transferBudget: club.transferBudget,
        wageBudget: club.wageBudget,
        competitionId: `competition:${league.leagueSlug}`,
        tier: 1,
        promotionHistory: [],
      };

      clubRecords.push(record);

      // 1. Generate Club SVG
      const clubSvg = generateClubSvg({
        ...club,
        slug: `${countryCode}-${club.slug}`,
      });
      const clubFilePath = path.join(publicClubsDir, `${countryCode}-${club.slug}.svg`);
      fs.writeFileSync(clubFilePath, clubSvg, 'utf8');

      // 2. Add to assets-manifest.json
      const cleanWiki = club.wikiFile.replace(/ /g, '_');
      const hash = crypto.createHash('md5').update(cleanWiki).digest('hex');
      const wikiUrl = `https://upload.wikimedia.org/wikipedia/commons/${hash[0]}/${hash.slice(0, 2)}/${encodeURIComponent(cleanWiki)}`;
      manifest.clubs[logoPath] = wikiUrl;

      totalClubsGenerated++;
    }

    // Write league JSON
    const leagueFile = path.join(clubsDir, `${league.leagueSlug}.json`);
    fs.writeFileSync(leagueFile, JSON.stringify(clubRecords, null, 2) + '\n', 'utf8');
    console.log(`Wrote ${clubRecords.length} clubs to ${league.leagueSlug}.json`);
  }

  console.log(`Total clubs generated: ${totalClubsGenerated}`);

  // Now process the 102 competitions
  const compsPath = path.resolve('src/data/seed/competitions.json');
  const competitions = JSON.parse(fs.readFileSync(compsPath, 'utf8'));

  let totalCompsProcessed = 0;
  for (const comp of competitions) {
    if (!comp.logo) continue;
    const slug = comp.logo.replace('/assets/competitions/', '').replace('.svg', '');
    if (!compWikiNames[slug]) continue;

    // 1. Generate Competition SVG
    const compSvg = generateCompetitionSvg(comp);
    const compFilePath = path.join(publicCompsDir, `${slug}.svg`);
    fs.writeFileSync(compFilePath, compSvg, 'utf8');

    // 2. Add to assets-manifest.json
    const wikiFile = compWikiNames[slug];
    const cleanWiki = wikiFile.replace(/ /g, '_');
    const hash = crypto.createHash('md5').update(cleanWiki).digest('hex');
    const wikiUrl = `https://upload.wikimedia.org/wikipedia/commons/${hash[0]}/${hash.slice(0, 2)}/${encodeURIComponent(cleanWiki)}`;
    manifest.competitions[comp.logo] = wikiUrl;

    totalCompsProcessed++;
  }

  console.log(`Total competitions processed: ${totalCompsProcessed}`);

  // Save updated manifest
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(`Updated assets-manifest.json successfully.`);
}

main().catch((err) => {
  console.error('Error generating seed data and assets:', err);
  process.exit(1);
});
