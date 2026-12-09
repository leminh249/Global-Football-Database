import { describe, expect, it } from 'vitest';
import type { InternationalCycleState, NationalTeam } from '../../domain/types';
import { makeCompetition, makeCountry, makeFixture, makeGameState, makeSeason, makeStanding } from '../../test/fixtures';
import { getTournamentTeamIds } from './participants';
import { getConfirmedQualifierTeams } from './qualifiers';
import { getContinentalQualifiersForSummer } from './nationsLeague';

function setup(year = 2025) {
  const season = makeSeason({ year });
  const cycle: InternationalCycleState = {
    targetWorldCupYear: 2026, worldCupHostId: null, lastHostConfederationIndex: -1,
    qualifierStandings: {}, qualifierGroups: {}, playoffParticipants: [], playoffWinners: [],
    completedTournaments: {},
  };
  const nationalTeams = Object.fromEntries(Array.from({ length: 10 }, (_, i) => {
    const id = `nt:senior:country:${i}`;
    return [id, { id, countryId: `country:${i}`, active: true, tier: 'senior', fifaRank: i + 1 } as NationalTeam];
  }));
  const countries = Object.fromEntries(Object.values(nationalTeams).map((team) => [
    team.countryId, makeCountry({ id: team.countryId, confederation: 'CONMEBOL' }),
  ]));
  const game = makeGameState({ seasons: [season], currentSeasonId: season.id, nationalTeams, countries, internationalCycle: cycle });
  return { game, season, cycle, ids: Object.keys(nationalTeams) };
}

describe('getTournamentTeamIds', () => {
  it('shows locked direct qualifiers and playoff winners before fixtures, without projected entrants', () => {
    const { game, season, cycle, ids } = setup();
    cycle.qualifierDirectQualified = { UEFA: [ids[0]] };
    cycle.playoffWinners = [ids[1]];
    cycle.qualifierPlayoffCandidate = { AFC: ids[2] };
    expect(getTournamentTeamIds(game, season, 'competition:fifa-world-cup')).toEqual([ids[0], ids[1]]);
  });

  it('lists hosts first, automatically qualified and without duplicates, including during OST', () => {
    const { game, season, cycle, ids } = setup();
    season.phase = 'offseason';
    season.tournamentHosts = { 'competition:fifa-world-cup': [ids[2], ids[1]] };
    cycle.qualifierDirectQualified = { UEFA: [ids[0], ids[1]] };
    cycle.playoffWinners = [ids[0]];
    expect(getTournamentTeamIds(game, season, 'competition:fifa-world-cup')).toEqual([ids[2], ids[1], ids[0]]);
  });

  it('shows a mathematically secured direct berth while the group is still playing', () => {
    const { game, season, cycle, ids } = setup();
    const compId = 'competition:wcq-conmebol';
    cycle.qualifierGroups[compId] = { A: ids };
    season.standings[compId] = ids.map((clubId, i) => makeStanding({
      competitionId: compId, clubId, group: 'A', played: 17, points: i === 0 ? 40 : 10,
    }));
    expect(getTournamentTeamIds(game, season, 'competition:fifa-world-cup')).toEqual([ids[0]]);
  });

  it('does not treat provisional leaders or advancement to round two as qualification', () => {
    const { game, season, cycle, ids } = setup();
    const compId = 'competition:wcq-conmebol';
    cycle.qualifierGroups[compId] = { A: ids };
    season.standings[compId] = ids.map((clubId, i) => makeStanding({
      competitionId: compId, clubId, group: 'A', played: 1, points: i === 0 ? 3 : 0,
    }));
    expect(getTournamentTeamIds(game, season, 'competition:fifa-world-cup')).toEqual([]);
  });

  it('recognizes a secured best-group-winner berth when the quota cuts across groups', () => {
    const { game, season, cycle, ids } = setup();
    const compId = 'competition:wcq-concacaf';
    cycle.qualifierGroups[compId] = { A: ids.slice(0, 2), B: ids.slice(2, 4), C: ids.slice(4, 6), D: ids.slice(6, 8) };
    season.standings[compId] = ids.slice(0, 8).map((clubId, i) => makeStanding({
      competitionId: compId, clubId, group: ['A', 'B', 'C', 'D'][Math.floor(i / 2)], played: i < 2 ? 2 : 1, points: i === 0 ? 6 : i === 1 ? 0 : 1,
    }));
    expect(getTournamentTeamIds(game, season, 'competition:fifa-world-cup')).toEqual([ids[0]]);
  });

  it.each(['competition:uefa-euro', 'competition:conmebol-copa-america'])('shows confirmed continental berths for %s', (competitionId) => {
    const { game, season, cycle, ids } = setup(2027);
    cycle.continentalQualifiers = { UEFA: [ids[0]], CONMEBOL: [ids[0]] };
    expect(getTournamentTeamIds(game, season, competitionId)).toEqual([ids[0]]);
  });

  it('reserves automatic host places before confirming continental qualification', () => {
    const { game, season, cycle, ids } = setup(2027);
    cycle.continentalQualifiers = { CONMEBOL: ids };
    expect(getConfirmedQualifierTeams(game, season, 'CONMEBOL', true, ['host-outside-ranked-field'])).toEqual(ids.slice(0, 9));
  });

  it('shows confirmed U-20 continental qualifiers before summer fixtures exist', () => {
    const { game, season, cycle, ids } = setup();
    for (const team of Object.values(game.nationalTeams!)) team.tier = 'u20';
    cycle.u20ContinentalQualifiers = { 'CONMEBOL:2026': ids.slice(0, 8) };
    const id = 'competition:conmebol-u20-championship';
    expect(getTournamentTeamIds(game, season, id)).toEqual(ids.slice(0, 8));
  });

  it('includes World Cup participants in the regional direct-entry field (using alternate squads during WC summers)', () => {
    const { game, season, ids } = setup();
    Object.values(game.nationalTeams!).forEach((team, i) => {
      team.countryId = ['country:vie', 'country:tha', 'country:idn', 'country:mas', 'country:sgp', 'country:phi', 'country:mya', 'country:cam', 'country:lao', 'country:bru'][i];
      game.countries[team.countryId] = makeCountry({ id: team.countryId, confederation: 'AFC' });
    });
    game.competitions['competition:fifa-world-cup'] = makeCompetition({ id: 'competition:fifa-world-cup' });
    season.competitionClubs['competition:fifa-world-cup'] = [ids[0], ids[1]];
    const field = getTournamentTeamIds(game, season, 'competition:aff-championship');
    expect(field).toContain(ids[0]);
    expect(field).toContain(ids[1]);
    expect(field).toHaveLength(10);
  });

  it('limits U20 qualification to the 48-team confederation quota (CONMEBOL 7) and tournament year', () => {
    const { game, season, cycle, ids } = setup(2026);
    for (const team of Object.values(game.nationalTeams!)) team.tier = 'u20';
    cycle.u20Qualifiers = { 'CONMEBOL:2027': ids, 'UEFA:2029': [ids[9]] };
    expect(getTournamentTeamIds(game, season, 'competition:fifa-u20-world-cup')).toEqual(ids.slice(0, 7));
  });

  it('shows U20 teams securing berths through the continental knockout rounds before the final', () => {
    const { game, season, ids } = setup(2026);
    for (const team of Object.values(game.nationalTeams!)) team.tier = 'u20';
    game.seasons.unshift(makeSeason({ id: 'previous', year: 2025, phase: 'offseason', fixtures: [
      makeFixture({ competitionId: 'competition:conmebol-u20-championship', stage: 'semi_final', homeClubId: ids[0], awayClubId: ids[1] }),
      makeFixture({ competitionId: 'competition:conmebol-u20-championship', stage: 'semi_final', homeClubId: ids[2], awayClubId: ids[3] }),
    ] }));
    expect(getTournamentTeamIds(game, season, 'competition:fifa-u20-world-cup')).toEqual(ids.slice(0, 4));
  });

  it('uses a revealed draw before OST fixtures are generated', () => {
    const { game, season, ids } = setup();
    season.tournamentDraws = { 'competition:aff-championship': { hosts: [], groups: { A: [ids[0]] } } };
    expect(getTournamentTeamIds(game, season, 'competition:aff-championship')).toEqual([ids[0]]);
  });

  it('preserves registered teams, historical seasons and qualification competitions', () => {
    const { game, season, cycle, ids } = setup();
    season.competitionClubs['competition:fifa-world-cup'] = [ids[3]];
    cycle.qualifierDirectQualified = { UEFA: [ids[0]] };
    expect(getTournamentTeamIds(game, season, 'competition:fifa-world-cup')).toEqual([ids[3]]);
    expect(getTournamentTeamIds(game, makeSeason({ id: 'old', year: 2021 }), 'competition:fifa-world-cup')).toEqual([]);
    expect(getTournamentTeamIds(game, season, 'competition:wcq-uefa')).toEqual([]);
    expect(getTournamentTeamIds(game, season, 'competition:uefa-euro')).toEqual([]);
  });

  it('previews FIFA Arab Cup entrants in 2025 with host first, suppresses WAFF in 2025, and enables WAFF in 2027', () => {
    const { game, season } = setup(2025);
    const arabCountries = [
      'country:mar', 'country:egy', 'country:alg', 'country:ksa', 'country:qat',
      'country:tun', 'country:irq', 'country:uae', 'country:jor', 'country:oma',
      'country:syr', 'country:ple', 'country:bhr', 'country:com', 'country:mtn',
      'country:lbn', 'country:lby', 'country:sdn', 'country:kuw', 'country:yem',
      'country:ssd', 'country:dji', 'country:som',
    ];
    game.countries = Object.fromEntries(
      arabCountries.map((cid, idx) => [
        cid,
        makeCountry({ id: cid, confederation: idx < 3 || idx === 5 || idx >= 13 && idx !== 15 && idx !== 18 && idx !== 19 ? 'CAF' : 'AFC', fifaRank: idx + 1 }),
      ]),
    );
    game.nationalTeams = Object.fromEntries(
      arabCountries.map((cid, idx) => {
        const id = `nt:senior:${cid}`;
        return [id, { id, countryId: cid, active: true, tier: 'senior', fifaRank: idx + 1 } as NationalTeam];
      }),
    );
    game.competitions['competition:fifa-arab-cup'] = makeCompetition({
      id: 'competition:fifa-arab-cup',
      type: 'international_regional',
    });
    game.competitions['competition:waff-championship'] = makeCompetition({
      id: 'competition:waff-championship',
      type: 'international_regional',
    });
    season.tournamentHosts = { 'competition:fifa-arab-cup': ['nt:senior:country:qat'] };

    // Before draw in 2025: all 23 entrants listed with host Qatar first; WAFF is empty (suppressed).
    const arabPreview = getTournamentTeamIds(game, season, 'competition:fifa-arab-cup');
    expect(arabPreview).toHaveLength(23);
    expect(arabPreview[0]).toBe('nt:senior:country:qat');
    expect(getTournamentTeamIds(game, season, 'competition:waff-championship')).toEqual([]);

    // Once drawn: returns the 16 group-stage finalists.
    season.tournamentDraws = {
      'competition:fifa-arab-cup': {
        hosts: ['nt:senior:country:qat'],
        groups: {
          A: arabCountries.slice(0, 4).map((c) => `nt:senior:${c}`),
          B: arabCountries.slice(4, 8).map((c) => `nt:senior:${c}`),
          C: arabCountries.slice(8, 12).map((c) => `nt:senior:${c}`),
          D: arabCountries.slice(12, 16).map((c) => `nt:senior:${c}`),
        },
      },
    };
    expect(getTournamentTeamIds(game, season, 'competition:fifa-arab-cup')).toHaveLength(16);

    // In 2027 (non-Arab-Cup odd season): WAFF is active and Arab Cup is empty.
    const season2027 = makeSeason({ id: 'season:2027-28', year: 2027 });
    game.seasons = [season2027];
    game.currentSeasonId = season2027.id;
    expect(getTournamentTeamIds(game, season2027, 'competition:fifa-arab-cup')).toEqual([]);
    expect(getTournamentTeamIds(game, season2027, 'competition:waff-championship')).toHaveLength(12);
  });

  it('does not prematurely confirm an AFC Round 3 leader when direct slots <= 1 (4 AFC hosts -> Round 4 decider)', () => {
    const { game, season, cycle, ids } = setup(2029);
    cycle.targetWorldCupYear = 2030;
    const afcCountries = Array.from({ length: 16 }, (_, i) => `country:afc${i}`);
    game.countries = Object.fromEntries(
      afcCountries.map((cid, idx) => [cid, makeCountry({ id: cid, confederation: 'AFC', fifaRank: idx + 1 })]),
    );
    game.nationalTeams = Object.fromEntries(
      afcCountries.map((cid, idx) => {
        const id = `nt:senior:${cid}`;
        return [id, { id, countryId: cid, active: true, tier: 'senior', fifaRank: idx + 1 } as NationalTeam];
      }),
    );
    const afcIds = Object.keys(game.nationalTeams);
    // 4 AFC hosts -> directSlots = 1 (the two R3 group winners must contest Round 4 decider)
    cycle.worldCupHostId = afcIds[0];
    cycle.worldCupHostIds = afcIds.slice(0, 4);
    const compId = 'competition:wcq-afc';
    cycle.qualifierStage = { [compId]: 'round3' };
    cycle.qualifierRound2Groups = {
      [compId]: {
        A: afcIds.slice(4, 10),
        B: afcIds.slice(10, 16),
      },
    };
    season.standings[compId] = [
      ...afcIds.slice(4, 10).map((clubId, idx) => makeStanding({
        competitionId: compId, clubId, group: 'A', played: 10, points: idx === 0 ? 30 : 6,
      })),
      ...afcIds.slice(10, 16).map((clubId, idx) => makeStanding({
        competitionId: compId, clubId, group: 'B', played: 9, points: idx === 0 ? 21 : 6,
      })),
    ];

    expect(getConfirmedQualifierTeams(game, season, 'AFC')).toEqual([]);
    expect(ids.length).toBeGreaterThan(0);
  });

  it('reserves CONCACAF WC hosts and Top-5 bye teams when confirming Gold Cup berths during full-cycle Round 1', () => {
    const { game, season, cycle } = setup(2027);
    cycle.targetWorldCupYear = 2030;
    const concCountries = Array.from({ length: 18 }, (_, i) => `country:conc${i}`);
    game.countries = Object.fromEntries(
      concCountries.map((cid, idx) => [cid, makeCountry({ id: cid, confederation: 'CONCACAF', fifaRank: idx + 1 })]),
    );
    game.nationalTeams = Object.fromEntries(
      concCountries.map((cid, idx) => {
        const id = `nt:senior:${cid}`;
        return [id, { id, countryId: cid, active: true, tier: 'senior', fifaRank: idx + 1 } as NationalTeam];
      }),
    );
    const concIds = Object.keys(game.nationalTeams);
    const hostId = concIds[0];
    const byeTeams = concIds.slice(1, 6); // 5 bye teams
    const r1Teams = concIds.slice(6, 18); // 6 groups x 2 teams = 12 teams
    const compId = 'competition:wcq-concacaf';
    cycle.worldCupHostId = hostId;
    cycle.worldCupHostIds = [hostId];
    cycle.qualifierStage = { [compId]: 'round1' };
    cycle.qualifierByeTeams = { [compId]: byeTeams };
    const r1Groups: Record<string, string[]> = {
      A: r1Teams.slice(0, 2),
      B: r1Teams.slice(2, 4),
      C: r1Teams.slice(4, 6),
      D: r1Teams.slice(6, 8),
      E: r1Teams.slice(8, 10),
      F: r1Teams.slice(10, 12),
    };
    cycle.qualifierGroups[compId] = r1Groups;
    cycle.qualifierRound1Groups = { [compId]: r1Groups };
    // Every group finished all 2 matches (singleRoundRobin=true for CONCACAF R1? No, 2 teams -> 1 match).
    // Give group winners 3 pts and all 6 runners-up 0 pts; quota = 16 - 1 host - 5 byes = 10 remaining from R1.
    // With 6 winners + 6 tied runners-up (0 pts each), NO runner-up is mathematically guaranteed top-10 (since 6 tied for 4 spots),
    // whereas without reserving host+byes (quota=16), all 12 R1 teams would be over-confirmed!
    season.standings[compId] = Object.entries(r1Groups).flatMap(([group, members]) => [
      makeStanding({ competitionId: compId, clubId: members[0], group, played: 1, points: 3 }),
      makeStanding({ competitionId: compId, clubId: members[1], group, played: 1, points: 0 }),
    ]);

    const confirmed = getConfirmedQualifierTeams(game, season, 'CONCACAF', true, [hostId]);
    // Must include all 5 bye teams, plus the 6 guaranteed group winners, and NOT over-confirm all 6 tied 0-pt runners-up
    for (const bye of byeTeams) expect(confirmed).toContain(bye);
    expect(confirmed).toHaveLength(11); // 5 byes + 6 winners (quota is 15 excluding tournamentHost)
  });

  it('never leaks stale previous-edition Nations League qualifiers while the feeding Nations League is still in progress', () => {
    const { game, season, cycle } = setup(2024);
    const cafCountries = Array.from({ length: 30 }, (_, i) => `country:caf${i}`);
    game.countries = Object.fromEntries(
      cafCountries.map((cid, idx) => [cid, makeCountry({ id: cid, confederation: 'CAF', fifaRank: idx + 1 })]),
    );
    game.nationalTeams = Object.fromEntries(
      cafCountries.map((cid, idx) => {
        const id = `nt:senior:${cid}`;
        return [id, { id, countryId: cid, active: true, tier: 'senior', fifaRank: idx + 1 } as NationalTeam];
      }),
    );
    const cafIds = Object.keys(game.nationalTeams);
    season.tournamentHosts = { 'competition:caf-afcon': [cafIds[29]] };
    season.continentalStages['competition:caf-nations-league'] = 'group_stage';
    cycle.continentalQualifiers = { CAF: cafIds.slice(0, 24) };
    cycle.continentalQualifiersByEdition = { 'CAF:2022': cafIds.slice(0, 24) };

    // Before CAF:2024 finishes, only the elected host should appear in Summer 2025 AFCON preview
    expect(getTournamentTeamIds(game, season, 'competition:caf-afcon')).toEqual([cafIds[29]]);

    // Once CAF:2024 locks, host (even ranked outside top 24) + top 23 non-hosts = exact 24 teams
    cycle.continentalQualifiersByEdition['CAF:2024'] = cafIds.slice(0, 24);
    const confirmed = getTournamentTeamIds(game, season, 'competition:caf-afcon');
    expect(confirmed).toHaveLength(24);
    expect(confirmed[0]).toBe(cafIds[29]);
    expect(confirmed.includes(cafIds[23])).toBe(false);
  });

  it('falls back to legacy continentalQualifiers when continentalQualifiersByEdition is absent and no active feeding NL is running', () => {
    const { game, cycle, ids } = setup(2027);
    cycle.continentalQualifiers = { CONMEBOL: ids.slice(0, 10) };
    expect(getContinentalQualifiersForSummer(game, 'CONMEBOL', 2028)).toEqual(ids.slice(0, 10));
  });
});
