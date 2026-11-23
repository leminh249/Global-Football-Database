import type {
  Fixture,
  GameState,
  NationalTeam,
  NationalTeamId,
  Season,
} from '../../domain/types';
import type { Rng } from '../rng';
import { getInternationalBreakDate } from '../schedule/calendar';

export function scheduleFriendliesForBreakWeek(
  state: GameState,
  season: Season,
  week: number,
  rng: Rng,
): Fixture[] {
  const compId = 'competition:international-friendlies';
  if (!state.nationalTeams || !state.competitions[compId]) return [];

  const activeSenior = Object.values(state.nationalTeams)
    .filter((t) => t.tier === 'senior' && t.active)
    .sort((a, b) => a.fifaRank - b.fifaRank || a.id.localeCompare(b.id));

  const created: Fixture[] = [];
  const existingFixtureIds = new Set(season.fixtures.map((f) => f.id));

  const playoffBusyInWeek = new Set<NationalTeamId>();
  for (const f of season.fixtures) {
    if (f.week === week && f.competitionId === 'competition:wcq-intercontinental-playoff') {
      playoffBusyInWeek.add(f.homeClubId);
      playoffBusyInWeek.add(f.awayClubId);
    }
  }

  for (const matchday of [1, 2] as const) {
    const date = getInternationalBreakDate(season.year, week, matchday);
    const busy = new Set<NationalTeamId>(playoffBusyInWeek);

    for (const f of season.fixtures) {
      if (f.week === week && f.date === date) {
        busy.add(f.homeClubId);
        busy.add(f.awayClubId);
      }
    }

    const idle = activeSenior.filter((t) => !busy.has(t.id));
    if (idle.length < 2) continue;

    // Shuffle with slight rank-proximity clustering while allowing both intra & inter-confederation pairings
    const remaining: NationalTeam[] = rng.shuffle(idle);
    const used = new Set<NationalTeamId>();

    for (let i = 0; i < remaining.length; i += 1) {
      const teamA = remaining[i];
      if (used.has(teamA.id)) continue;

      const confA = state.countries[teamA.countryId]?.confederation;
      const preferIntra = rng.chance(0.55);

      let bestIdx = -1;
      let bestScore = Infinity;

      for (let j = i + 1; j < remaining.length; j += 1) {
        const teamB = remaining[j];
        if (used.has(teamB.id)) continue;
        const confB = state.countries[teamB.countryId]?.confederation;
        const sameConf = confA === confB;
        const confPenalty = (preferIntra ? !sameConf : sameConf) ? 45 : 0;
        const rankDiff = Math.abs(teamA.fifaRank - teamB.fifaRank);
        const score = rankDiff + confPenalty + rng.int(0, 20);
        if (score < bestScore) {
          bestScore = score;
          bestIdx = j;
        }
      }

      if (bestIdx === -1) continue;
      const teamB = remaining[bestIdx];
      used.add(teamA.id);
      used.add(teamB.id);

      const homeFirst = rng.chance(0.5);
      const homeId = homeFirst ? teamA.id : teamB.id;
      const awayId = homeFirst ? teamB.id : teamA.id;
      const id = `fixture:${season.id}:${compId}:w${week}m${matchday}:${homeId}:${awayId}`;
      if (existingFixtureIds.has(id)) continue;
      existingFixtureIds.add(id);

      const fixture: Fixture = {
        id,
        seasonId: season.id,
        competitionId: compId,
        week,
        round: week * 2 + (matchday - 1),
        date,
        homeClubId: homeId,
        awayClubId: awayId,
        status: 'scheduled',
        homeScore: null,
        awayScore: null,
        matchId: null,
        stage: null,
        leg: null,
        isInternational: true,
        isNeutralVenue: false,
      };
      season.fixtures.push(fixture);
      created.push(fixture);
    }
  }

  return created;
}
