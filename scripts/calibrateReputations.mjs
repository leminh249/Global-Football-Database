// Ceiling-only global club reputation calibration for lower-ranked nations (fifaRank >= 95).
// Preserves relative club order inside each league and never inflates leagues already below ceiling.
import fs from 'node:fs';
import path from 'node:path';

const countries = Object.fromEntries(
  JSON.parse(fs.readFileSync('src/data/seed/countries.json', 'utf8')).map((c) => [c.id, c]),
);
const competitions = Object.fromEntries(
  JSON.parse(fs.readFileSync('src/data/seed/competitions.json', 'utf8')).map((c) => [c.id, c]),
);
const clubsDir = path.resolve('src/data/seed/clubs');

function ceilingForCountry(country, tier) {
  const rank = country.fifaRank ?? 211;
  if (rank < 95) return null;
  let base;
  if (rank <= 125) base = 56;
  else if (rank <= 155) base = 48;
  else if (rank <= 185) base = 42;
  else base = 36;
  const devBonus = country.strength >= 2 ? 6 : 0;
  const tierPenalty = tier === 2 ? 6 : 0;
  return Math.max(30, base + devBonus - tierPenalty);
}

let adjustedLeagues = 0;
let adjustedClubs = 0;

for (const file of fs.readdirSync(clubsDir).sort()) {
  if (!file.endsWith('.json')) continue;
  const fullPath = path.join(clubsDir, file);
  const clubs = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  if (!clubs.length) continue;

  const comp = competitions[clubs[0].competitionId];
  if (!comp || comp.type !== 'league') continue;
  const country = countries[clubs[0].countryId];
  if (!country) continue;

  const ceiling = ceilingForCountry(country, comp.tier);
  if (ceiling === null) continue;

  const maxRep = Math.max(...clubs.map((c) => c.reputation));
  if (maxRep <= ceiling) continue;

  const ratio = ceiling / maxRep;
  const budgetRatio = Math.pow(ratio, 2.2);
  let minNew = 99;
  let maxNew = 0;

  const updated = clubs.map((club) => {
    const newRep = Math.max(25, Math.min(ceiling, Math.round(club.reputation * ratio)));
    minNew = Math.min(minNew, newRep);
    maxNew = Math.max(maxNew, newRep);
    const newTransfer = Math.max(10_000, Math.round((club.transferBudget * budgetRatio) / 5_000) * 5_000);
    const newWage = Math.max(25_000, Math.round((club.wageBudget * budgetRatio) / 5_000) * 5_000);
    return {
      ...club,
      reputation: newRep,
      transferBudget: newTransfer,
      wageBudget: newWage,
    };
  });

  fs.writeFileSync(fullPath, `${JSON.stringify(updated, null, 2)}\n`);
  adjustedLeagues += 1;
  adjustedClubs += updated.length;
  console.log(
    `${file} (${country.name} #${country.fifaRank}, str=${country.strength}, T${comp.tier}): max ${maxRep} -> ${minNew}-${maxNew} (cap ${ceiling})`,
  );
}

console.log(`Calibrated ${adjustedLeagues} leagues (${adjustedClubs} clubs).`);
