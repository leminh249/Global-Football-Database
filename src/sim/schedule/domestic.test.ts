import { describe, expect, it } from 'vitest';
import { loadClubs, loadCompetitions } from '../../data/seedData';
import { createRng } from '../rng';
import { generateDomesticFixtures } from './domestic';

const competitions = loadCompetitions();
const clubs = loadClubs();
const seasonId = 'season:2025-26';

function makeFixtures(competitionId: string) {
  const competition = competitions.find((c) => c.id === competitionId)!;
  const clubIds = clubs.filter((c) => c.competitionId === competitionId).map((c) => c.id);
  return generateDomesticFixtures({ competition, clubIds, seasonId, seasonYear: 2025, rng: createRng(`fixtures:${competitionId}`) });
}

describe('generateDomesticFixtures', () => {
  it('creates the correct number of rounds for every league size', () => {
    expect(makeFixtures('competition:eng-premier-league')).toHaveLength(380);
    expect(makeFixtures('competition:eng-championship')).toHaveLength(552);
    expect(makeFixtures('competition:esp-la-liga')).toHaveLength(380);
    expect(makeFixtures('competition:esp-laliga-hypermotion')).toHaveLength(462);
    expect(makeFixtures('competition:ita-serie-a')).toHaveLength(380);
    expect(makeFixtures('competition:ita-serie-b')).toHaveLength(380);
    expect(makeFixtures('competition:ger-bundesliga')).toHaveLength(306);
    expect(makeFixtures('competition:ger-2-bundesliga')).toHaveLength(306);
    expect(makeFixtures('competition:fra-ligue-1')).toHaveLength(306);
    expect(makeFixtures('competition:fra-ligue-2')).toHaveLength(306);
  });

  it('never schedules a club twice on one date and keeps at least two rest days', () => {
    const fixtures = makeFixtures('competition:eng-premier-league');
    const byClub = new Map<string, string[]>();
    for (const fixture of fixtures) {
      for (const id of [fixture.homeClubId, fixture.awayClubId]) {
        byClub.set(id, [...(byClub.get(id) ?? []), fixture.date]);
      }
    }
    for (const dates of byClub.values()) {
      const unique = [...new Set(dates)].sort();
      expect(unique).toHaveLength(38);
      for (let i = 1; i < unique.length; i += 1) {
        const gap = (Date.parse(unique[i]) - Date.parse(unique[i - 1])) / 86_400_000;
        expect(gap).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('puts the required number of rounds on Wednesdays', () => {
    const premier = makeFixtures('competition:eng-premier-league');
    expect(premier.filter((f) => new Date(`${f.date}T00:00:00Z`).getUTCDay() === 3)).toHaveLength(40);
    expect(premier.filter((f) => new Date(`${f.date}T00:00:00Z`).getUTCDay() === 6)).toHaveLength(340);
    const championship = makeFixtures('competition:eng-championship');
    expect(championship.filter((f) => new Date(`${f.date}T00:00:00Z`).getUTCDay() === 3)).toHaveLength(144);
    expect(makeFixtures('competition:ger-bundesliga').every((f) => new Date(`${f.date}T00:00:00Z`).getUTCDay() === 6)).toBe(true);
  });

  it('builds unique, complete schedules inside the 34-week season', () => {
    const all = competitions
      .filter((competition) => competition.type === 'league')
      .flatMap((competition) => makeFixtures(competition.id));
    expect(all).toHaveLength(3758);
    expect(new Set(all.map((fixture) => fixture.id)).size).toBe(all.length);

    for (const fixture of all) {
      expect(fixture.seasonId).toBe(seasonId);
      expect(fixture.week).toBeGreaterThanOrEqual(1);
      expect(fixture.week).toBeLessThanOrEqual(34);
      expect(fixture.round).toBeGreaterThanOrEqual(1);
      expect(fixture.status).toBe('scheduled');
      expect(fixture.homeScore).toBeNull();
      expect(fixture.awayScore).toBeNull();
      expect(fixture.homeClubId).not.toBe(fixture.awayClubId);
    }

    const premier = makeFixtures('competition:eng-premier-league');
    const weekFour = premier.filter((fixture) => fixture.week === 4);
    expect([...new Set(weekFour.map((fixture) => fixture.round))]).toHaveLength(2);
    expect(new Date(`${weekFour[0].date}T00:00:00Z`).getUTCDay()).toBe(3);
    expect(new Date(`${weekFour.at(-1)!.date}T00:00:00Z`).getUTCDay()).toBe(6);

    const competition = competitions.find((entry) => entry.id === 'competition:eng-premier-league')!;
    const clubIds = clubs.filter((club) => club.competitionId === competition.id).map((club) => club.id);
    expect(() => generateDomesticFixtures({
      competition,
      clubIds: clubIds.slice(0, -1),
      seasonId,
      seasonYear: 2025,
      rng: createRng('short'),
    })).toThrow(/expects/);
  });
});
