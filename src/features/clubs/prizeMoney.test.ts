import { describe, expect, it } from 'vitest';
import type { Competition, Country, Fixture, Season, Standing } from '../../domain/types';
import {
  makeClub,
  makeCompetition,
  makeCountry,
  makeFixture,
  makeGameState,
  makeMatch,
  makeSeason,
  makeStanding,
} from '../../test/fixtures';
import { estimateClubSeasonPrizes } from './prizeMoney';

const CLUB_ID = 'club:a';

function prizeAmount(amount: number | undefined): number {
  if (amount === undefined) throw new Error('Prize row missing');
  return amount;
}

function setup(
  competitions: Competition[],
  countries: Country[],
  seasonOverrides: Partial<Season> = {},
) {
  const club = makeClub({
    id: CLUB_ID,
    countryId: 'country:eng',
    competitionId: competitions[0]?.id ?? 'competition:eng-league',
  });
  const season = makeSeason({
    id: 'season:test',
    year: 2025,
    competitionClubs: Object.fromEntries(competitions.map((competition) => [competition.id, [CLUB_ID]])),
    continentalStages: {},
    fixtures: [],
    standings: {},
    matches: {},
    ...seasonOverrides,
  });
  const state = makeGameState({
    countries: Object.fromEntries(countries.map((country) => [country.id, country])),
    competitions: Object.fromEntries(competitions.map((competition) => [competition.id, competition])),
    clubs: { [CLUB_ID]: club },
    seasons: [season],
    currentSeasonId: season.id,
  });
  return { state, season, club };
}

function byCompetition(
  state: ReturnType<typeof setup>['state'],
  season: Season,
  clubId = CLUB_ID,
): Map<string, number> {
  return new Map(
    estimateClubSeasonPrizes(state, clubId, season).rows.map((row) => [row.competitionId, row.amount]),
  );
}

function leagueStandings(competitionId: string, clubFirst: boolean): Standing[] {
  const first = makeStanding({ competitionId, clubId: clubFirst ? CLUB_ID : 'club:b', points: 10 });
  const second = makeStanding({ competitionId, clubId: clubFirst ? 'club:b' : CLUB_ID, points: 5 });
  return [first, second];
}

function cupFixture(competitionId: string, stage: Fixture['stage'], winnerId: string): Fixture {
  const match = makeMatch({
    id: `match:${competitionId}:${stage}`,
    homeClubId: winnerId,
    awayClubId: winnerId === CLUB_ID ? 'club:b' : CLUB_ID,
    homeScore: 2,
    awayScore: 0,
  });
  return makeFixture({
    id: `fixture:${competitionId}:${stage}`,
    competitionId,
    stage,
    status: 'completed',
    homeClubId: match.homeClubId,
    awayClubId: match.awayClubId,
    homeScore: 2,
    awayScore: 0,
    matchId: match.id,
  });
}

describe('estimateClubSeasonPrizes', () => {
  it('gives different prizes to different national competitions', () => {
    const eng = makeCountry({ id: 'country:eng', strength: 5 });
    const fra = makeCountry({ id: 'country:fra', strength: 3 });
    const engLeague = makeCompetition({ id: 'competition:eng-league', countryId: eng.id, tier: 1, type: 'league' });
    const fraLeague = makeCompetition({ id: 'competition:fra-league', countryId: fra.id, tier: 1, type: 'league' });
    const engLeague2 = makeCompetition({ id: 'competition:eng-league-2', countryId: eng.id, tier: 2, type: 'league' });
    const engCup = makeCompetition({ id: 'competition:eng-cup', countryId: eng.id, tier: null, type: 'domestic_cup' });
    const { state, season } = setup(
      [engLeague, fraLeague, engLeague2, engCup],
      [eng, fra],
      {
        standings: {
          [engLeague.id]: leagueStandings(engLeague.id, true),
          [fraLeague.id]: leagueStandings(fraLeague.id, true),
          [engLeague2.id]: leagueStandings(engLeague2.id, true),
        },
      },
    );

    const amounts = byCompetition(state, season);
    expect(prizeAmount(amounts.get(engLeague.id))).toBeGreaterThan(prizeAmount(amounts.get(fraLeague.id)));
    expect(prizeAmount(amounts.get(engLeague.id))).toBeGreaterThan(prizeAmount(amounts.get(engLeague2.id)));
    expect(prizeAmount(amounts.get(engLeague.id))).toBeGreaterThan(prizeAmount(amounts.get(engCup.id)));
    expect(new Set(amounts.values()).size).toBe(4);
  });

  it('pays more for a higher final league position', () => {
    const eng = makeCountry({ id: 'country:eng', strength: 5 });
    const league = makeCompetition({ id: 'competition:eng-league', countryId: eng.id, tier: 1, type: 'league' });
    const { state, season } = setup([league], [eng], {
      standings: { [league.id]: leagueStandings(league.id, true) },
    });

    const first = prizeAmount(byCompetition(state, season).get(league.id));
    season.standings[league.id] = leagueStandings(league.id, false);
    const second = prizeAmount(byCompetition(state, season).get(league.id));
    expect(first).toBeGreaterThan(second);
  });

  it('pays more the further a cup club progresses, with a winner above a runner-up', () => {
    const eng = makeCountry({ id: 'country:eng', strength: 5 });
    const cup = makeCompetition({ id: 'competition:eng-cup', countryId: eng.id, tier: null, type: 'domestic_cup' });
    const quarterFixture = cupFixture(cup.id, 'quarter_final', CLUB_ID);
    const finalFixture = cupFixture(cup.id, 'final', 'club:b');
    const finalMatch = makeMatch({
      id: finalFixture.matchId!,
      homeClubId: 'club:b',
      awayClubId: CLUB_ID,
      homeScore: 2,
      awayScore: 0,
    });
    const { state, season } = setup([cup], [eng], {
      fixtures: [quarterFixture],
      matches: { [finalMatch.id]: finalMatch },
      continentalStages: { [cup.id]: 'complete' },
    });

    const quarter = prizeAmount(byCompetition(state, season).get(cup.id));
    season.fixtures = [finalFixture];
    const runnerUp = prizeAmount(byCompetition(state, season).get(cup.id));
    finalFixture.homeClubId = CLUB_ID;
    finalFixture.awayClubId = 'club:b';
    finalFixture.homeScore = 2;
    finalFixture.awayScore = 0;
    finalMatch.homeClubId = CLUB_ID;
    finalMatch.awayClubId = 'club:b';
    finalMatch.homeScore = 2;
    finalMatch.awayScore = 0;
    const winner = prizeAmount(byCompetition(state, season).get(cup.id));

    expect(runnerUp).toBeGreaterThan(quarter);
    expect(winner).toBeGreaterThan(runnerUp);
  });

  it('prices continental competitions and the club world cup differently', () => {
    const ucl = makeCompetition({ id: 'competition:uefa-champions-league', name: 'UEFA Champions League', countryId: null, tier: null, type: 'continental' });
    const uel = makeCompetition({ id: 'competition:uefa-europa-league', name: 'UEFA Europa League', countryId: null, tier: null, type: 'continental' });
    const uecl = makeCompetition({ id: 'competition:uefa-conference-league', name: 'UEFA Conference League', countryId: null, tier: null, type: 'continental' });
    const libertadores = makeCompetition({ id: 'competition:conmebol-libertadores', name: 'Libertadores', countryId: null, tier: null, type: 'continental' });
    const ofc = makeCompetition({ id: 'competition:ofc-champions-league', name: 'OFC Champions League', countryId: null, tier: null, type: 'continental' });
    const cwc = makeCompetition({ id: 'competition:fifa-club-world-cup', name: 'Club World Cup', countryId: null, tier: null, type: 'club_world_cup' });
    const competitions = [ucl, uel, uecl, libertadores, ofc, cwc];
    const { state, season } = setup(competitions, [], {
      fixtures: competitions.map((competition) => cupFixture(competition.id, 'league_phase', CLUB_ID)),
    });

    const amounts = byCompetition(state, season);
    expect(prizeAmount(amounts.get(ucl.id))).toBeGreaterThan(prizeAmount(amounts.get(uel.id)));
    expect(prizeAmount(amounts.get(uel.id))).toBeGreaterThan(prizeAmount(amounts.get(uecl.id)));
    expect(prizeAmount(amounts.get(ucl.id))).not.toBe(prizeAmount(amounts.get(libertadores.id)));
    expect(prizeAmount(amounts.get(libertadores.id))).toBeGreaterThan(prizeAmount(amounts.get(ofc.id)));
    expect(prizeAmount(amounts.get(cwc.id))).toBeGreaterThan(prizeAmount(amounts.get(ucl.id)));
    expect(new Set(amounts.values()).size).toBe(competitions.length);
  });

  it('ignores youth and international competitions', () => {
    const youth = makeCompetition({ id: 'competition:uefa-youth-league', name: 'Youth League', type: 'youth', countryId: null, tier: null });
    const friendly = makeCompetition({ id: 'competition:international-friendly', name: 'Friendly', type: 'international_friendly', countryId: null, tier: null });
    const { state, season } = setup([youth, friendly], []);

    expect(byCompetition(state, season).size).toBe(0);
  });

  it('sums every competition into the total', () => {
    const eng = makeCountry({ id: 'country:eng', strength: 5 });
    const league = makeCompetition({ id: 'competition:eng-league', countryId: eng.id, tier: 1, type: 'league' });
    const cup = makeCompetition({ id: 'competition:eng-cup', countryId: eng.id, tier: null, type: 'domestic_cup' });
    const { state, season } = setup([league, cup], [eng], {
      standings: { [league.id]: leagueStandings(league.id, true) },
      fixtures: [cupFixture(cup.id, 'quarter_final', CLUB_ID)],
    });

    const estimate = estimateClubSeasonPrizes(state, CLUB_ID, season);
    expect(estimate.total).toBe(estimate.rows.reduce((sum, row) => sum + row.amount, 0));
  });
});
