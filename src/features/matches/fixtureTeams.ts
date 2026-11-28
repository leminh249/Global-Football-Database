import type { GameState, Season } from '../../domain/types';
import { getClubDisplay } from '../display';

export function getFixtureTeamOptions(game: GameState, season: Season, competitionId?: string) {
  const fixtures = competitionId
    ? season.fixtures.filter((fixture) => fixture.competitionId === competitionId)
    : season.fixtures;
  const participants = competitionId
    ? season.competitionClubs[competitionId] ?? []
    : Object.values(season.competitionClubs).flat();
  const ids = new Set([...participants, ...fixtures.flatMap((fixture) => [fixture.homeClubId, fixture.awayClubId])]);
  return [...ids].map((id) => {
    const team = getClubDisplay(game, id);
    return { value: id, label: team.name, keywords: [team.shortName, game.clubs[id]?.city ?? ''] };
  }).sort((a, b) => a.label.localeCompare(b.label));
}
