import { describe, expect, it } from 'vitest';
import { loadClubs, loadCompetitions } from '../../data/seedData';
import { createRng } from '../rng';
import { buildDomesticSlots, generateDomesticFixtures } from './domestic';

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

  it('puts the required number of rounds on Wednesdays while respecting FIFA break weeks', () => {
    const premier = makeFixtures('competition:eng-premier-league');
    expect(premier.filter((f) => new Date(`${f.date}T00:00:00Z`).getUTCDay() === 3)).toHaveLength(100);
    expect(premier.filter((f) => new Date(`${f.date}T00:00:00Z`).getUTCDay() === 6)).toHaveLength(280);
    const championship = makeFixtures('competition:eng-championship');
    expect(championship.filter((f) => new Date(`${f.date}T00:00:00Z`).getUTCDay() === 3)).toHaveLength(216);
    expect(makeFixtures('competition:ger-bundesliga').filter((f) => new Date(`${f.date}T00:00:00Z`).getUTCDay() === 6)).toHaveLength(252);
  });

  it('builds unique, complete schedules inside the 34-week season', () => {
    const all = competitions
      .filter((competition) => competition.type === 'league')
      .flatMap((competition) => makeFixtures(competition.id));
    expect(all).toHaveLength(33612);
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
    const weeksWithTwoRounds = [...new Set(premier.map((fixture) => fixture.week))]
      .filter((week) => new Set(premier.filter((fixture) => fixture.week === week).map((fixture) => fixture.round)).size === 2);
    expect(weeksWithTwoRounds.length).toBeGreaterThan(0);
    const twoRoundFixtures = premier.filter((fixture) => fixture.week === weeksWithTwoRounds[0]);
    expect(new Date(`${twoRoundFixtures[0].date}T00:00:00Z`).getUTCDay()).toBe(3);
    expect(new Date(`${twoRoundFixtures.at(-1)!.date}T00:00:00Z`).getUTCDay()).toBe(6);
    expect(premier.filter((fixture) => fixture.week === 4)).toHaveLength(0);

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

  it('supports 22-round (12-team) and 30-round (16-team) domestic schedules within 34 weeks', () => {
    const slots22 = buildDomesticSlots('competition:sco-premiership', 2025, 22);
    expect(slots22).toHaveLength(22);
    expect(slots22.every((s) => s.slot === 'weekend' && s.week >= 1 && s.week <= 34)).toBe(true);

    const slots30 = buildDomesticSlots('competition:bel-pro-league', 2025, 30);
    expect(slots30).toHaveLength(30);
    expect(slots30.every((s) => s.week >= 1 && s.week <= 34)).toBe(true);
    expect(slots30.filter((s) => s.slot === 'weekend')).toHaveLength(28);
    expect(slots30.filter((s) => s.slot === 'midweek')).toHaveLength(2);

    const slots38 = buildDomesticSlots('competition:bra-serie-a', 2025, 38);
    expect(slots38).toHaveLength(38);
  });

  it('supports 3 to 24 club schedules (6 to 46 rounds) within 34 weeks and handles 18-club resize', () => {
    const slots6 = buildDomesticSlots('competition:custom:three', 2025, 6);
    expect(slots6).toHaveLength(6);
    expect(slots6.every((s) => s.slot === 'weekend' && s.week >= 1 && s.week <= 34)).toBe(true);

    const slots19 = buildDomesticSlots('competition:custom:nineteen', 2025, 38);
    expect(slots19).toHaveLength(38);
    expect(slots19.every((s) => s.week >= 1 && s.week <= 34)).toBe(true);
    expect(slots19.filter((s) => s.slot === 'midweek')).toHaveLength(10);
    expect(slots19.filter((s) => s.slot === 'weekend')).toHaveLength(28);

    const slots20Custom = buildDomesticSlots('competition:custom:twenty', 2025, 38);
    expect(slots20Custom).toHaveLength(38);
    expect(slots20Custom.every((s) => s.week >= 1 && s.week <= 34)).toBe(true);
    expect(slots20Custom.filter((s) => s.slot === 'midweek')).toHaveLength(10);
    expect(slots20Custom.filter((s) => s.slot === 'weekend')).toHaveLength(28);

    const slots24 = buildDomesticSlots('competition:custom:twentyfour', 2025, 46);
    expect(slots24).toHaveLength(46);
    expect(slots24.every((s) => s.week >= 1 && s.week <= 34)).toBe(true);
    expect(slots24.filter((s) => s.slot === 'midweek')).toHaveLength(18);
    expect(slots24.filter((s) => s.slot === 'weekend')).toHaveLength(28);

    const slots18Resize = buildDomesticSlots('competition:eng-premier-league', 2025, 34);
    expect(slots18Resize).toHaveLength(34);
    expect(slots18Resize.every((s) => s.week >= 1 && s.week <= 34)).toBe(true);
    expect(slots18Resize.filter((s) => s.slot === 'midweek')).toHaveLength(6);
    expect(slots18Resize.filter((s) => s.slot === 'weekend')).toHaveLength(28);
  });
});
