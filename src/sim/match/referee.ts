import { getCompetitionConfederation } from '../../domain/competitionConfederation';
import type { Competition, Country, CountryId, Referee } from '../../domain/types';
import { weightedPick, type Rng } from '../rng';

export function selectReferee(referees: Referee[], rng: Rng): Referee {
  if (referees.length === 0) throw new Error('No referees available');
  return weightedPick(rng, referees, (referee) => 1 + (referee.consistency - 40) / 55);
}

export function selectFixtureReferee(
  referees: Referee[],
  rng: Rng,
  competition: Competition | undefined,
  countries: Record<CountryId, Country>,
  homeCountry: CountryId,
  awayCountry: CountryId,
  nationalTeams: boolean,
): Referee {
  const neutralPool = nationalTeams
    ? referees.filter(({ nationalityId }) => nationalityId !== homeCountry && nationalityId !== awayCountry)
    : referees;
  const basePool = neutralPool.length > 0 ? neutralPool : referees;

  const globalPool = competition !== undefined && (
    competition.type === 'club_world_cup'
    || competition.id === 'competition:fifa-world-cup'
    || competition.id === 'competition:fifa-u20-world-cup'
    || competition.type === 'international_friendly'
    || competition.format === 'international_friendly'
  );
  if (globalPool) {
    return selectReferee(basePool, rng);
  }

  const homeConf = countries[homeCountry]?.confederation;
  const awayConf = countries[awayCountry]?.confederation;
  const competitionConf = (competition ? getCompetitionConfederation(competition, countries) : null) ?? homeConf;
  const intercontinental = competition?.id === 'competition:wcq-intercontinental-playoff';

  const eligible = basePool.filter(({ nationalityId }) => {
    const conf = countries[nationalityId]?.confederation;
    if (!conf) return false;
    return intercontinental
      ? conf === homeConf || conf === awayConf
      : conf === competitionConf;
  });

  return selectReferee(eligible.length > 0 ? eligible : basePool, rng);
}
