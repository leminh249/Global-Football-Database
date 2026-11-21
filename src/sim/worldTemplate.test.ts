import { describe, expect, it } from 'vitest';
import { assertReferentialIntegrity } from '../domain/schema';
import type { WorldTemplate } from '../domain/types';
import { makeClub, makeCompetition, makeCountry } from '../test/fixtures';
import { createNewGame } from './generation/world';
import { advanceWeek } from './season/advance';
import { handleSimulationRequest } from './worker';
import {
  assertTemplateReadyForNewGame,
  createDefaultWorldTemplate,
  createTemplateClub,
  createTemplateLeague,
  deleteTemplateClub,
  deleteTemplateLeague,
  getTemplateReadiness,
  suggestTemplateLeagueTier,
  updateTemplateClub,
  updateTemplateLeague,
} from './worldTemplate';

function makeMiniTemplate(): WorldTemplate {
  const eng = makeCountry({ id: 'country:eng', name: 'England', code: 'ENG', flagCode: 'gb-eng' });
  const por = makeCountry({ id: 'country:por', name: 'Portugal', code: 'POR', flagCode: 'pt' });

  const engT1 = makeCompetition({
    id: 'competition:eng-premier-league',
    name: 'Premier League',
    shortName: 'EPL',
    countryId: 'country:eng',
    tier: 1,
    teamCount: 4,
    type: 'league',
  });
  const engT2 = makeCompetition({
    id: 'competition:eng-championship',
    name: 'Championship',
    shortName: 'EFL',
    countryId: 'country:eng',
    tier: 2,
    teamCount: 3,
    type: 'league',
  });
  const porT1 = makeCompetition({
    id: 'competition:por-primeira-liga',
    name: 'Primeira Liga',
    shortName: 'POR',
    countryId: 'country:por',
    tier: 1,
    teamCount: 3,
    type: 'league',
  });

  const clubs = [
    makeClub({ id: 'club:eng-1', name: 'Arsenal', countryId: 'country:eng', competitionId: engT1.id, tier: 1, reputation: 88 }),
    makeClub({ id: 'club:eng-2', name: 'Chelsea', countryId: 'country:eng', competitionId: engT1.id, tier: 1, reputation: 84 }),
    makeClub({ id: 'club:eng-3', name: 'Liverpool', countryId: 'country:eng', competitionId: engT1.id, tier: 1, reputation: 90 }),
    makeClub({ id: 'club:eng-4', name: 'Everton', countryId: 'country:eng', competitionId: engT1.id, tier: 1, reputation: 70 }),
    makeClub({ id: 'club:eng-5', name: 'Leeds', countryId: 'country:eng', competitionId: engT2.id, tier: 2, reputation: 65 }),
    makeClub({ id: 'club:eng-6', name: 'Norwich', countryId: 'country:eng', competitionId: engT2.id, tier: 2, reputation: 60 }),
    makeClub({ id: 'club:eng-7', name: 'Burnley', countryId: 'country:eng', competitionId: engT2.id, tier: 2, reputation: 62 }),
    makeClub({ id: 'club:por-1', name: 'Benfica', countryId: 'country:por', competitionId: porT1.id, tier: 1, reputation: 82 }),
    makeClub({ id: 'club:por-2', name: 'Porto', countryId: 'country:por', competitionId: porT1.id, tier: 1, reputation: 81 }),
    makeClub({ id: 'club:por-3', name: 'Sporting', countryId: 'country:por', competitionId: porT1.id, tier: 1, reputation: 80 }),
  ];

  return {
    schemaVersion: 1,
    updatedAt: '2026-11-20T00:00:00.000Z',
    countries: { [eng.id]: eng, [por.id]: por },
    competitions: { [engT1.id]: engT1, [engT2.id]: engT2, [porT1.id]: porT1 },
    clubs: Object.fromEntries(clubs.map((c) => [c.id, c])),
  };
}

describe('worldTemplate operations', () => {
  it('builds a clean default template from seed data with zero readiness issues', () => {
    const template = createDefaultWorldTemplate();
    expect(Object.keys(template.countries).length).toBeGreaterThan(50);
    expect(Object.keys(template.clubs)).toHaveLength(1210);
    expect(getTemplateReadiness(template)).toEqual([]);

    // Mutating returned template does not pollute subsequent calls
    const firstClubId = Object.keys(template.clubs)[0];
    template.clubs[firstClubId].name = 'Mutated Temp';
    expect(createDefaultWorldTemplate().clubs[firstClubId].name).not.toBe('Mutated Temp');
  });

  it('suggests the lowest unoccupied league tier for a country', () => {
    const template = makeMiniTemplate();
    expect(suggestTemplateLeagueTier(template, 'country:por')).toBe(2);
    expect(suggestTemplateLeagueTier(template, 'country:eng')).toBe(3);

    createTemplateLeague(template, {
      name: 'League One',
      logo: null,
      countryId: 'country:eng',
      tier: 3,
      teamCount: 0,
    });
    expect(suggestTemplateLeagueTier(template, 'country:eng')).toBeNull();
  });

  it('creates, updates, and deletes leagues immediately in the template', () => {
    const template = makeMiniTemplate();

    const created = createTemplateLeague(template, {
      name: 'Liga Portugal 2',
      logo: 'data:image/png;base64,por2',
      countryId: 'country:por',
      tier: 2,
      teamCount: 3,
    });
    expect(created.id).toBe('competition:custom:liga-portugal-2-1');
    expect(created.teamCount).toBe(3);
    expect(created.nextTeamCount).toBeUndefined();

    // Update name, logo, teamCount, tier (downgrading clubs if needed)
    updateTemplateLeague(template, 'competition:eng-premier-league', {
      name: 'English Super League',
      logo: 'data:image/png;base64,esl',
      teamCount: 4,
    });
    expect(template.competitions['competition:eng-premier-league'].name).toBe('English Super League');
    expect(template.competitions['competition:eng-premier-league'].logo).toBe('data:image/png;base64,esl');

    // Deleting a league deletes its member clubs too
    deleteTemplateLeague(template, 'competition:eng-championship');
    expect(template.competitions['competition:eng-championship']).toBeUndefined();
    expect(template.clubs['club:eng-5']).toBeUndefined();
    expect(template.clubs['club:eng-6']).toBeUndefined();
    expect(template.clubs['club:eng-7']).toBeUndefined();
  });

  it('creates, updates, immediately moves, and deletes clubs in the template', () => {
    const template = makeMiniTemplate();

    const club = createTemplateClub(template, {
      name: 'Custom United',
      logo: 'data:image/png;base64,cu',
      competitionId: 'competition:eng-premier-league',
      strength: 'strong',
    });
    expect(club.id).toBe('club:custom:custom-united-1');
    expect(club.competitionId).toBe('competition:eng-premier-league');
    expect(club.tier).toBe(1);
    expect(club.reputation).toBe(85);
    expect(club.strength).toBe('strong');

    // Moving club updates competitionId and tier IMMEDIATELY (no nextCompetitionId) and downgrades strength
    updateTemplateClub(template, club.id, {
      name: 'Custom City',
      competitionId: 'competition:eng-championship',
    });
    expect(template.clubs[club.id].name).toBe('Custom City');
    expect(template.clubs[club.id].competitionId).toBe('competition:eng-championship');
    expect(template.clubs[club.id].nextCompetitionId).toBeUndefined();
    expect(template.clubs[club.id].tier).toBe(2);
    expect(template.clubs[club.id].strength).toBe('average');
    expect(template.clubs[club.id].reputation).toBeLessThanOrEqual(79);

    deleteTemplateClub(template, club.id);
    expect(template.clubs[club.id]).toBeUndefined();
  });

  it('reports readiness warnings for dormant leagues and errors for club count mismatches', () => {
    const template = makeMiniTemplate();
    createTemplateLeague(template, {
      name: 'Dormant Tier 3',
      logo: null,
      countryId: 'country:eng',
      tier: 3,
      teamCount: 0,
    });

    const issues = getTemplateReadiness(template);
    expect(issues).toHaveLength(1);
    expect(issues[0].severity).toBe('warning');
    expect(() => assertTemplateReadyForNewGame(template)).not.toThrow();

    // Remove a club without updating league teamCount -> readiness error
    deleteTemplateClub(template, 'club:eng-4');
    const brokenIssues = getTemplateReadiness(template);
    expect(brokenIssues.some((i) => i.severity === 'error' && i.competitionId === 'competition:eng-premier-league')).toBe(true);
    expect(() => assertTemplateReadyForNewGame(template)).toThrow(/Premier League/i);
  });

  it('creates a playable Season 1 world directly from an edited global template', () => {
    const template = makeMiniTemplate();

    // Edit seeded league & club names/logos
    updateTemplateLeague(template, 'competition:eng-premier-league', {
      name: 'Edited Premier',
      logo: 'data:image/png;base64,edited-epl',
    });
    updateTemplateClub(template, 'club:eng-1', {
      name: 'Edited Arsenal',
      logo: 'data:image/png;base64,edited-ars',
    });

    // Add a brand-new odd-sized custom 3-team league in Portugal Tier 2
    const porT2 = createTemplateLeague(template, {
      name: 'Liga Portugal 2',
      logo: 'data:image/png;base64,por2',
      countryId: 'country:por',
      tier: 2,
      teamCount: 3,
    });
    const customClubA = createTemplateClub(template, {
      name: 'Braga B',
      logo: 'data:image/png;base64,bragab',
      competitionId: porT2.id,
      strength: 'average',
    });
    createTemplateClub(template, {
      name: 'Faro SC',
      logo: null,
      competitionId: porT2.id,
      strength: 'weak',
    });
    createTemplateClub(template, {
      name: 'Coimbra FC',
      logo: null,
      competitionId: porT2.id,
      strength: 'weak',
    });

    // Add a dormant Tier 3 league in England (0 clubs)
    const dormant = createTemplateLeague(template, {
      name: 'England Dormant 3',
      logo: null,
      countryId: 'country:eng',
      tier: 3,
      teamCount: 0,
    });

    // Delete Championship
    deleteTemplateLeague(template, 'competition:eng-championship');

    const game = createNewGame('template-seed', template);
    assertReferentialIntegrity(game);

    const season = game.seasons[0];
    expect(game.competitions['competition:eng-premier-league'].name).toBe('Edited Premier');
    expect(game.competitions['competition:eng-premier-league'].logo).toBe('data:image/png;base64,edited-epl');
    expect(game.clubs['club:eng-1'].name).toBe('Edited Arsenal');
    expect(game.clubs['club:eng-1'].logo).toBe('data:image/png;base64,edited-ars');
    expect(game.competitions['competition:eng-championship']).toBeUndefined();

    // Custom league plays immediately in Season 1 with 3 clubs (6 fixtures in double round robin)
    expect(game.competitions[porT2.id].createdSeasonId).toBe(season.id);
    expect(season.competitionClubs[porT2.id]).toHaveLength(3);
    const porT2Fixtures = season.fixtures.filter((f) => f.competitionId === porT2.id);
    expect(porT2Fixtures).toHaveLength(6);

    // Custom club gets full generated squads & staff
    const customClubPlayers = Object.values(game.players).filter((p) => p.clubId === customClubA.id);
    expect(customClubPlayers).toHaveLength(49);
    const customClubStaff = Object.values(game.staff).filter((s) => s.clubId === customClubA.id);
    expect(customClubStaff).toHaveLength(2);

    // Dormant league has empty roster and zero fixtures
    expect(season.competitionClubs[dormant.id]).toEqual([]);
    expect(season.fixtures.filter((f) => f.competitionId === dormant.id)).toHaveLength(0);

    // Simulating Week 1 succeeds cleanly
    advanceWeek(game);
    expect(game.seasons[0].currentWeek).toBe(2);
  });

  it('forwards template through the simulation worker new-game command', () => {
    const template = makeMiniTemplate();
    updateTemplateClub(template, 'club:eng-1', { name: 'Worker Arsenal' });

    const response = handleSimulationRequest({
      id: 1,
      type: 'new-game',
      seed: 'worker-template-seed',
      template,
    });

    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error(response.error);
    expect(response.state.clubs['club:eng-1'].name).toBe('Worker Arsenal');
    expect(Object.keys(response.state.clubs)).toHaveLength(10);
  });
});
