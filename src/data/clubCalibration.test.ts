import { describe, expect, it } from 'vitest';
import { loadClubs, loadCompetitions } from './seedData';

describe('global club reputation calibration (317 leagues / 3,271 clubs)', () => {
  const clubs = loadClubs();
  const competitions = loadCompetitions();
  const leagues = competitions.filter((c) => c.type === 'league');

  const byLeague = new Map<string, typeof clubs>();
  for (const club of clubs) {
    const list = byLeague.get(club.competitionId);
    if (list) list.push(club);
    else byLeague.set(club.competitionId, [club]);
  }

  const avgRep = (competitionId: string): number => {
    const list = byLeague.get(competitionId) ?? [];
    expect(list.length, competitionId).toBeGreaterThan(0);
    return list.reduce((sum, club) => sum + club.reputation, 0) / list.length;
  };

  const clubRep = (clubId: string): number => {
    const club = clubs.find((c) => c.id === clubId);
    expect(club, clubId).toBeDefined();
    return club!.reputation;
  };

  it('keeps every club reputation integer in [25, 99] and every Tier 2 club <= 79', () => {
    for (const club of clubs) {
      expect(Number.isInteger(club.reputation), club.id).toBe(true);
      expect(club.reputation, club.id).toBeGreaterThanOrEqual(25);
      expect(club.reputation, club.id).toBeLessThanOrEqual(99);
      if (club.tier === 2) {
        expect(club.reputation, `${club.id} (Tier 2)`).toBeLessThanOrEqual(79);
      }
    }
  });

  it('guarantees Tier 1 > Tier 2 by at least 5 reputation points in all 106 Tier-2 countries', () => {
    const tier1ByCountry = new Map<string, string>();
    const tier2ByCountry = new Map<string, string>();
    for (const league of leagues) {
      if (!league.countryId) continue;
      if (league.tier === 1) tier1ByCountry.set(league.countryId, league.id);
      if (league.tier === 2) tier2ByCountry.set(league.countryId, league.id);
    }
    expect(tier2ByCountry.size).toBe(106);

    for (const [countryId, t2Id] of tier2ByCountry) {
      const t1Id = tier1ByCountry.get(countryId)!;
      const t1Clubs = byLeague.get(t1Id)!;
      const t2Clubs = byLeague.get(t2Id)!;
      const t1Avg = avgRep(t1Id);
      const t2Avg = avgRep(t2Id);
      const t1Min = Math.min(...t1Clubs.map((c) => c.reputation));
      const t2Max = Math.max(...t2Clubs.map((c) => c.reputation));

      expect(t1Avg - t2Avg, `${countryId}: ${t1Id} (${t1Avg.toFixed(1)}) vs ${t2Id} (${t2Avg.toFixed(1)})`)
        .toBeGreaterThanOrEqual(5);
      expect(t2Max, `${countryId}: ${t2Id} max (${t2Max}) vs ${t1Id} min (${t1Min})`)
        .toBeLessThanOrEqual(t1Min + 4);
    }
  });

  it('matches real-world EA FC cross-league hierarchy across all 6 confederations', () => {
    // Top 5 Europe
    const epl = avgRep('competition:eng-premier-league');
    const laLiga = avgRep('competition:esp-la-liga');
    const bundesliga = avgRep('competition:ger-bundesliga');
    const serieA = avgRep('competition:ita-serie-a');
    const ligue1 = avgRep('competition:fra-ligue-1');
    expect(epl).toBeGreaterThanOrEqual(80);
    expect(epl).toBeLessThanOrEqual(86);
    for (const rep of [laLiga, bundesliga, serieA, ligue1]) {
      expect(rep).toBeGreaterThanOrEqual(75);
      expect(rep).toBeLessThanOrEqual(82);
      expect(epl).toBeGreaterThan(rep);
    }

    // England Championship sits clearly above developing Tier-1 and weaker Tier-2 leagues
    const championship = avgRep('competition:eng-championship');
    expect(championship).toBeGreaterThanOrEqual(68);
    expect(championship).toBeLessThanOrEqual(73);
    expect(championship).toBeGreaterThan(avgRep('competition:tha-thai-league-1'));
    expect(championship).toBeGreaterThan(avgRep('competition:vie-v-league-1'));
    expect(championship).toBeGreaterThan(avgRep('competition:idn-liga-1'));
    expect(championship).toBeGreaterThan(avgRep('competition:ksa-first-division'));
    expect(championship).toBeGreaterThan(avgRep('competition:kor-k-league-2'));
    expect(championship).toBeGreaterThan(avgRep('competition:usa-usl-championship'));

    // Established UEFA mid-tier ordering (Portugal/Netherlands/Belgium > Poland/Sweden)
    const pol = avgRep('competition:pol-ekstraklasa');
    const swe = avgRep('competition:swe-allsvenskan');
    for (const strongEuro of [
      avgRep('competition:por-primeira-liga'),
      avgRep('competition:ned-eredivisie'),
      avgRep('competition:bel-pro-league'),
    ]) {
      expect(strongEuro).toBeGreaterThan(pol);
      expect(strongEuro).toBeGreaterThan(swe);
    }

    // Americas & AFC/ASEAN/Micro-nation ordering
    const bra = avgRep('competition:bra-serie-a');
    const arg = avgRep('competition:arg-primera-division');
    const ksa = avgRep('competition:ksa-pro-league');
    const j1 = avgRep('competition:jpn-j1-league');
    const k1 = avgRep('competition:kor-k-league-1');
    const tha = avgRep('competition:tha-thai-league-1');
    const vie1 = avgRep('competition:vie-v-league-1');
    const vie2 = avgRep('competition:vie-v-league-2');
    const smr = avgRep('competition:smr-campionato');

    expect(bra).toBeGreaterThanOrEqual(72);
    expect(bra).toBeLessThanOrEqual(77);
    expect(arg).toBeGreaterThanOrEqual(70);
    expect(arg).toBeLessThanOrEqual(75);
    expect(bra).toBeGreaterThan(arg);

    expect(ksa).toBeGreaterThanOrEqual(69);
    expect(ksa).toBeLessThanOrEqual(75);
    expect(j1).toBeGreaterThanOrEqual(65);
    expect(j1).toBeLessThanOrEqual(70);
    expect(k1).toBeGreaterThanOrEqual(64);
    expect(k1).toBeLessThanOrEqual(69);
    expect(tha).toBeGreaterThanOrEqual(58);
    expect(tha).toBeLessThanOrEqual(63);
    expect(vie1).toBeGreaterThanOrEqual(52);
    expect(vie1).toBeLessThanOrEqual(57);
    expect(vie2).toBeGreaterThanOrEqual(44);
    expect(vie2).toBeLessThanOrEqual(49);
    expect(smr).toBeGreaterThanOrEqual(26);
    expect(smr).toBeLessThanOrEqual(33);

    expect(ksa).toBeGreaterThan(tha);
    expect(j1).toBeGreaterThan(tha);
    expect(k1).toBeGreaterThan(tha);
    expect(tha).toBeGreaterThan(vie1);
    expect(vie1).toBeGreaterThan(vie2);
    expect(vie2).toBeGreaterThan(smr);
  });

  it('calibrates marquee global powerhouses accurately', () => {
    expect(clubRep('club:esp-real-madrid')).toBeGreaterThanOrEqual(96);
    expect(clubRep('club:eng-manchester-city')).toBeGreaterThanOrEqual(95);
    expect(clubRep('club:ger-bayern-munich')).toBeGreaterThanOrEqual(95);
    expect(clubRep('club:eng-arsenal')).toBeGreaterThanOrEqual(94);
    expect(clubRep('club:fra-paris-saint-germain')).toBeGreaterThanOrEqual(93);
    expect(clubRep('club:ksa-al-hilal')).toBeGreaterThanOrEqual(84);
    expect(clubRep('club:mas-johor-darul-tazim')).toBeGreaterThanOrEqual(64);
    expect(clubRep('club:tha-buriram-united')).toBeGreaterThanOrEqual(65);
    expect(clubRep('club:vie-nam-dinh')).toBeGreaterThanOrEqual(57);
    expect(clubRep('club:vie-nam-dinh')).toBeLessThanOrEqual(61);
    expect(clubRep('club:vie-ha-noi-fc')).toBeGreaterThanOrEqual(57);
    expect(clubRep('club:vie-ha-noi-fc')).toBeLessThanOrEqual(61);
  });

  it('preserves authentic intra-league hierarchy without override leapfrogging or mid-table inflation', () => {
    // Germany: Bayern > Dortmund >= Leverkusen >= Leipzig; no mid-table club inflated to elite
    expect(clubRep('club:ger-bayern-munich')).toBeGreaterThan(clubRep('club:ger-borussia-dortmund'));
    expect(clubRep('club:ger-borussia-dortmund')).toBeGreaterThanOrEqual(clubRep('club:ger-leipzig'));
    expect(clubRep('club:ger-bayer-leverkusen')).toBeGreaterThanOrEqual(clubRep('club:ger-leipzig') - 1);
    expect(clubRep('club:ger-leipzig')).toBeLessThanOrEqual(90);
    expect(clubRep('club:ger-freiburg')).toBeLessThanOrEqual(82);

    // Spain: Real Madrid > Barcelona > Atlético Madrid > Athletic Club / Villarreal
    expect(clubRep('club:esp-real-madrid')).toBeGreaterThan(clubRep('club:esp-barcelona'));
    expect(clubRep('club:esp-barcelona')).toBeGreaterThan(clubRep('club:esp-atletico-madrid'));
    expect(clubRep('club:esp-atletico-madrid')).toBeGreaterThan(clubRep('club:esp-athletic-club'));
    expect(clubRep('club:esp-athletic-club')).toBeLessThanOrEqual(88);
    expect(clubRep('club:esp-villarreal')).toBeLessThanOrEqual(88);

    // England: Chelsea >= Tottenham; Everton stays mid-table below Big 6 / Villa
    expect(clubRep('club:eng-chelsea')).toBeGreaterThanOrEqual(clubRep('club:eng-tottenham-hotspur'));
    expect(clubRep('club:eng-tottenham-hotspur')).toBeGreaterThan(clubRep('club:eng-everton'));
    expect(clubRep('club:eng-everton')).toBeLessThanOrEqual(84);

    // Italy: Inter > Juventus >= Napoli - 1
    expect(clubRep('club:ita-inter')).toBeGreaterThan(clubRep('club:ita-juventus'));
    expect(clubRep('club:ita-juventus')).toBeGreaterThanOrEqual(clubRep('club:ita-napoli'));

    // France: PSG clear gap over Marseille / Monaco
    expect(clubRep('club:fra-paris-saint-germain') - clubRep('club:fra-marseille')).toBeGreaterThanOrEqual(8);
    expect(clubRep('club:fra-marseille')).toBeLessThanOrEqual(86);

    // Top-heavy non-Top-5 leagues preserve real powerhouse gaps
    expect(clubRep('club:mas-johor-darul-tazim') - clubRep('club:mas-selangor-fc')).toBeGreaterThanOrEqual(8);
    expect(clubRep('club:sco-celtic') - clubRep('club:sco-aberdeen')).toBeGreaterThanOrEqual(8);
  });

  it('preserves intra-league spread in every Tier-2 league and avoids alphabetical tie drift', () => {
    for (const league of leagues) {
      if (league.tier !== 2) continue;
      const list = byLeague.get(league.id)!;
      if (list.length < 4) continue;
      const spread = Math.max(...list.map((c) => c.reputation)) - Math.min(...list.map((c) => c.reputation));
      expect(spread, `${league.id} flattened`).toBeGreaterThanOrEqual(2);
    }

    // Tied baseline clubs in the same league stay tied (no alphabetical ID drift)
    expect(clubRep('club:bra-fluminense')).toBe(clubRep('club:bra-internacional'));
    expect(clubRep('club:aut-lask')).toBe(clubRep('club:aut-rapid-wien'));
    expect(clubRep('club:aze-sabah')).toBe(clubRep('club:aze-zira'));
  });
});
