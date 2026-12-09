import type {
  ClubId,
  CompetitionId,
  Confederation,
  Fixture,
  FixtureStage,
  GameState,
  Season,
  Standing,
} from '../../domain/types';
import { getMatchWinner } from '../match/knockout';
import type { Rng } from '../rng';
import { getWeekDate } from './calendar';
import { computeConfederationCoefficientTable } from './coefficients';
import { CONFEDERATION_PYRAMIDS, type ConfederationPyramidConfig } from './continental';

export const YOUTH_LEAGUE_ID: CompetitionId = 'competition:uefa-youth-league';
export const ALL_YOUTH_LEAGUES: readonly CompetitionId[] = CONFEDERATION_PYRAMIDS.map(
  (p) => p.youthLeague,
);

export const YOUTH_STAGE_WEEKS = {
  round_of_32: 4,
  round_of_16: 8,
  quarter_final: 14,
  semi_final: 20,
  final: 26,
} as const;

export const YOUTH_GROUP_WEEKS = [3, 5, 7, 9, 11, 13] as const;
export const GROUP_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;

export function drawYouthGroups(
  clubIds: ClubId[],
  groupCount: 8 | 4,
  state: GameState,
  rng: Rng,
): Record<string, ClubId[]> {
  const sorted = [...clubIds].sort(
    (a, b) => (state.clubs[b]?.reputation ?? 0) - (state.clubs[a]?.reputation ?? 0) || a.localeCompare(b),
  );

  const potSize = groupCount;
  const pots: ClubId[][] = [];
  for (let i = 0; i < 4; i++) {
    pots.push(rng.shuffle(sorted.slice(i * potSize, (i + 1) * potSize)));
  }

  const groups: Record<string, ClubId[]> = {};
  const leagueOf = (id: ClubId) => state.clubs[id].competitionId;
  const remaining = new Map<CompetitionId, number>();
  for (const id of clubIds) {
    const league = leagueOf(id);
    remaining.set(league, (remaining.get(league) ?? 0) + 1);
  }
  for (let g = 0; g < groupCount; g++) {
    // A league with one club per remaining group needs a place in this group.
    const required = [...remaining].filter(([, count]) => count === groupCount - g);
    const group: ClubId[] = [];
    const leagues = new Set<CompetitionId>();
    function fill(pot: number): boolean {
      if (pot === pots.length) return required.every(([league]) => leagues.has(league));
      for (const id of pots[pot]) {
        const league = leagueOf(id);
        if (leagues.has(league)) continue;
        group.push(id);
        leagues.add(league);
        if (fill(pot + 1)) return true;
        group.pop();
        leagues.delete(league);
      }
      return false;
    }
    if (!fill(0)) throw new Error('Cannot draw Youth League groups from these domestic leagues');
    group.forEach((id, pot) => {
      pots[pot].splice(pots[pot].indexOf(id), 1);
      const league = leagueOf(id);
      remaining.set(league, remaining.get(league)! - 1);
    });
    groups[GROUP_LETTERS[g]] = group;
  }

  return groups;
}

export function generateYouthGroupFixtures(
  season: Season,
  competitionId: CompetitionId,
  groups: Record<string, ClubId[]>,
): Fixture[] {
  const fixtures: Fixture[] = [];

  for (const [group, clubs] of Object.entries(groups)) {
    const [c1, c2, c3, c4] = clubs;
    const matchdays: Array<[ClubId, ClubId][]> = [
      [[c1, c2], [c3, c4]],
      [[c2, c3], [c4, c1]],
      [[c1, c3], [c4, c2]],
      [[c2, c1], [c4, c3]],
      [[c3, c2], [c1, c4]],
      [[c3, c1], [c2, c4]],
    ];

    matchdays.forEach((pairs, mdIndex) => {
      const week = YOUTH_GROUP_WEEKS[mdIndex];
      const round = mdIndex + 1;
      for (const [home, away] of pairs) {
        fixtures.push({
          id: `fixture:${season.id}:${competitionId}:group_stage:${group}:${round}:${home}:${away}`,
          seasonId: season.id,
          competitionId,
          week,
          round,
          date: getWeekDate(season.year, week, 'midweek'),
          homeClubId: home,
          awayClubId: away,
          status: 'scheduled',
          homeScore: null,
          awayScore: null,
          matchId: null,
          stage: 'group_stage',
          leg: null,
          group,
        });
      }
    });
  }

  return fixtures;
}

export function createYouthGroupStandings(
  competitionId: CompetitionId,
  groups: Record<string, ClubId[]>,
): Standing[] {
  const standings: Standing[] = [];
  for (const [group, clubs] of Object.entries(groups)) {
    for (const clubId of clubs) {
      standings.push({
        competitionId,
        clubId,
        group,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        points: 0,
        form: [],
      });
    }
  }
  return standings;
}

export const CONFEDERATION_YOUTH_SLOTS: Record<CompetitionId, number> = {
  // UEFA (32 slots across 24 nations)
  'competition:eng-premier-league': 2,
  'competition:esp-la-liga': 2,
  'competition:ita-serie-a': 2,
  'competition:ger-bundesliga': 2,
  'competition:fra-ligue-1': 2,
  'competition:por-primeira-liga': 2,
  'competition:ned-eredivisie': 2,
  'competition:bel-pro-league': 2,
  'competition:tur-super-lig': 1,
  'competition:sco-premiership': 1,
  'competition:sui-super-league': 1,
  'competition:cro-hnl': 1,
  'competition:den-superliga': 1,
  'competition:aut-bundesliga': 1,
  'competition:nor-eliteserien': 1,
  'competition:swe-allsvenskan': 1,
  'competition:pol-ekstraklasa': 1,
  'competition:ukr-premier-league': 1,
  'competition:hun-nb-i': 1,
  'competition:gre-super-league': 1,
  'competition:srb-superliga': 1,
  'competition:cze-first-league': 1,
  'competition:rou-liga-i': 1,
  'competition:cyp-first-division': 1,

  // CONMEBOL (32 slots across 10 nations)
  'competition:bra-serie-a': 6,
  'competition:arg-primera-division': 6,
  'competition:col-primera-a': 4,
  'competition:chi-primera-division': 3,
  'competition:uru-primera-division': 3,
  'competition:ecu-ligapro': 3,
  'competition:par-primera-division': 2,
  'competition:ven-liga-futve': 2,
  'competition:per-liga-1': 2,
  'competition:bol-division-profesional': 1,

  // CONCACAF (32 slots across 12 nations)
  'competition:usa-mls': 7,
  'competition:mex-liga-mx': 7,
  'competition:crc-liga-fpd': 3,
  'competition:can-canadian-premier-league': 3,
  'competition:pan-lpf': 2,
  'competition:hon-liga-nacional': 2,
  'competition:jam-premier-league': 2,
  'competition:cuw-prome-divishon': 1,
  'competition:hai-ligue-haitienne': 1,
  'competition:gua-liga-nacional': 2,
  'competition:slv-primera-division': 1,
  'competition:tri-premier-league': 1,

  // AFC (32 slots across 16 nations)
  'competition:jpn-j1-league': 5,
  'competition:ksa-pro-league': 5,
  'competition:kor-k-league-1': 3,
  'competition:aus-a-league': 2,
  'competition:vie-v-league-1': 2,
  'competition:irn-persian-gulf-pro-league': 2,
  'competition:uzb-super-league': 2,
  'competition:qat-stars-league': 2,
  'competition:irq-stars-league': 1,
  'competition:uae-pro-league': 1,
  'competition:jor-pro-league': 1,
  'competition:oma-professional-league': 1,
  'competition:tha-thai-league-1': 2,
  'competition:chn-super-league': 1,
  'competition:idn-liga-1': 1,
  'competition:mas-super-league': 1,

  // CAF (32 slots across 14 nations)
  'competition:egy-premier-league': 5,
  'competition:mar-botola-pro': 5,
  'competition:rsa-premiership': 3,
  'competition:alg-ligue-1': 3,
  'competition:sen-ligue-1': 2,
  'competition:civ-ligue-1': 2,
  'competition:nga-npfl': 2,
  'competition:cod-linafoot': 2,
  'competition:cmr-elite-one': 2,
  'competition:mli-ligue-1': 1,
  'competition:tun-ligue-1': 2,
  'competition:gha-premier-league': 1,
  'competition:ang-girabola': 1,
  'competition:tan-premier-league': 1,

  // OFC (32 slots across 8 nations)
  'competition:nzl-national-league': 6,
  'competition:fij-premier-league': 6,
  'competition:sol-telekom-s-league': 4,
  'competition:ncl-super-ligue': 4,
  'competition:tah-ligue-1': 3,
  'competition:png-national-soccer-league': 3,
  'competition:van-national-super-league': 3,
  'competition:sam-national-league': 3,
};

export const EXISTING_CONFEDERATION_YOUTH_SLOTS: Record<CompetitionId, number> = {
  // UEFA (32 slots)
  'competition:eng-premier-league': 4,
  'competition:esp-la-liga': 4,
  'competition:ita-serie-a': 4,
  'competition:ger-bundesliga': 4,
  'competition:fra-ligue-1': 4,
  'competition:por-primeira-liga': 3,
  'competition:ned-eredivisie': 3,
  'competition:bel-pro-league': 3,
  'competition:tur-super-lig': 2,
  'competition:sco-premiership': 1,
  // CONMEBOL (32 slots)
  'competition:bra-serie-a': 8,
  'competition:arg-primera-division': 8,
  'competition:col-primera-a': 6,
  'competition:chi-primera-division': 5,
  'competition:uru-primera-division': 5,
  // CONCACAF (32 slots)
  'competition:usa-mls': 12,
  'competition:mex-liga-mx': 12,
  'competition:crc-liga-fpd': 8,
  // AFC (32 slots)
  'competition:jpn-j1-league': 8,
  'competition:ksa-pro-league': 8,
  'competition:kor-k-league-1': 6,
  'competition:aus-a-league': 5,
  'competition:vie-v-league-1': 5,
  // CAF (32 slots)
  'competition:egy-premier-league': 9,
  'competition:mar-botola-pro': 9,
  'competition:rsa-premiership': 7,
  'competition:alg-ligue-1': 7,
  // OFC (32 slots)
  'competition:nzl-national-league': 16,
  'competition:fij-premier-league': 16,
};

/**
 * Ranked youth slot packages per confederation (each sums to 32 clubs = 8 groups of 4).
 * Assigned dynamically by confederation league coefficient ranking rather than fixed league IDs.
 */
export const CONFEDERATION_YOUTH_SLOT_PACKAGES: Record<Confederation, readonly number[]> = {
  UEFA: [2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  CONMEBOL: [6, 6, 4, 3, 3, 3, 2, 2, 2, 1],
  CONCACAF: [7, 7, 3, 3, 2, 2, 2, 2, 1, 1, 1, 1],
  AFC: [5, 5, 3, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1],
  CAF: [5, 5, 3, 3, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1],
  OFC: [6, 6, 4, 4, 3, 3, 3, 3],
};

/**
 * Distributes a confederation's youth club slots across domestic top-tier leagues
 * ordered by confederation league coefficient rankings.
 */
export function buildRankedYouthSlotTable(
  config: ConfederationPyramidConfig,
  rankedLeagueIds: readonly CompetitionId[],
  leagueClubCounts?: ReadonlyMap<CompetitionId, number>,
): Record<CompetitionId, number> {
  const packages = CONFEDERATION_YOUTH_SLOT_PACKAGES[config.confederation];
  const slotTable: Record<CompetitionId, number> = {};
  const capacity = (leagueId: CompetitionId) => (
    Math.min(config.youthClubCount / 4, leagueClubCounts?.get(leagueId) ?? (leagueClubCounts ? 0 : Infinity))
  );

  rankedLeagueIds.forEach((leagueId, index) => {
    const base = packages[index] ?? 0;
    slotTable[leagueId] = Math.min(base, capacity(leagueId));
  });

  // Redistribute unallocated slots (e.g. smaller worlds or leagues with fewer clubs)
  // across ranked leagues that still have available clubs.
  let remaining = config.youthClubCount
    - rankedLeagueIds.reduce((sum, id) => sum + (slotTable[id] ?? 0), 0);
  while (remaining > 0) {
    const eligible = rankedLeagueIds.filter((id) => (slotTable[id] ?? 0) < capacity(id));
    if (eligible.length === 0) break;
    for (const leagueId of eligible) {
      if (remaining === 0) break;
      slotTable[leagueId] = (slotTable[leagueId] ?? 0) + 1;
      remaining -= 1;
    }
  }

  return slotTable;
}

export function selectConfederationYouthClubs(
  config: ConfederationPyramidConfig,
  state: GameState,
  season: Season,
  previousSeason?: Season,
): ClubId[] {
  const count = config.youthClubCount;
  const selected: ClubId[] = [];
  const selectedSet = new Set<ClubId>();

  // Rank confederation top-tier domestic leagues by 5-year coefficient table.
  const coefficientRows = computeConfederationCoefficientTable(config, {
    countries: state.countries,
    competitions: state.competitions,
    clubs: state.clubs,
    seasons: state.seasons,
    currentYear: season.year,
  });

  const rankedLeagueIds = coefficientRows
    .map((row) => row.competitionId)
    .filter((leagueId) => (season.competitionClubs[leagueId]?.length ?? 0) > 0);

  const leagueClubCounts = new Map<CompetitionId, number>(
    rankedLeagueIds.map((leagueId) => [leagueId, (season.competitionClubs[leagueId] ?? []).length]),
  );

  const slotsTable = buildRankedYouthSlotTable(config, rankedLeagueIds, leagueClubCounts);

  for (const leagueId of rankedLeagueIds) {
    const slots = slotsTable[leagueId] ?? 0;
    if (slots <= 0) continue;

    const currentClubs = season.competitionClubs[leagueId] ?? [];
    if (currentClubs.length === 0) continue;

    const prevStandings = previousSeason?.standings[leagueId];
    let ranked: ClubId[];

    if (prevStandings && prevStandings.length > 0) {
      const byRank = new Map(
        [...prevStandings]
          .sort((a, b) => (
            b.points - a.points
            || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst)
            || b.goalsFor - a.goalsFor
            || a.clubId.localeCompare(b.clubId)
          ))
          .map((row, index) => [row.clubId, index]),
      );

      ranked = [...currentClubs].sort((a, b) => {
        const rankA = byRank.get(a);
        const rankB = byRank.get(b);
        if (rankA !== undefined && rankB !== undefined) return rankA - rankB;
        if (rankA !== undefined) return -1;
        if (rankB !== undefined) return 1;
        return (state.clubs[b]?.reputation ?? 0) - (state.clubs[a]?.reputation ?? 0) || a.localeCompare(b);
      });
    } else {
      ranked = [...currentClubs].sort((a, b) => (
        (state.clubs[b]?.reputation ?? 0) - (state.clubs[a]?.reputation ?? 0)
        || a.localeCompare(b)
      ));
    }

    const leagueQualifiers = ranked.slice(0, slots);
    for (const clubId of leagueQualifiers) {
      if (!selectedSet.has(clubId)) {
        selected.push(clubId);
        selectedSet.add(clubId);
      }
    }
  }

  // Defending champion check
  if (previousSeason) {
    const youthFinal = previousSeason.fixtures.find(
      (f) => f.competitionId === config.youthLeague && f.stage === 'final' && f.status === 'completed',
    );
    if (youthFinal && youthFinal.matchId) {
      const match = previousSeason.matches[youthFinal.matchId];
      if (match) {
        const defendingChampion = getMatchWinner(match);
        if (defendingChampion && !selectedSet.has(defendingChampion)) {
          const championClub = state.clubs[defendingChampion];
          if (championClub && config.countries.includes(championClub.countryId)) {
            selected.sort((a, b) => (state.clubs[a]?.reputation ?? 0) - (state.clubs[b]?.reputation ?? 0));
            const sameLeague = selected.filter((id) => state.clubs[id].competitionId === championClub.competitionId);
            const replaced = sameLeague.length >= count / 4 ? sameLeague[0] : selected[0];
            if (replaced && (selected.length >= count || sameLeague.length >= count / 4)) {
              selected.splice(selected.indexOf(replaced), 1);
              selectedSet.delete(replaced);
            }
            selected.push(defendingChampion);
            selectedSet.add(defendingChampion);
          }
        }
      }
    }
  }

  // Fallback if needed to reach count
  if (selected.length < count) {
    const countrySet = new Set(config.countries);
    const pool = Object.values(state.clubs)
      .filter((c) => countrySet.has(c.countryId) && c.tier === 1 && !selectedSet.has(c.id))
      .sort((a, b) => b.reputation - a.reputation || a.id.localeCompare(b.id));

    for (const club of pool) {
      if (selected.length >= count) break;
      if (selected.filter((id) => state.clubs[id].competitionId === club.competitionId).length >= count / 4) continue;
      selected.push(club.id);
      selectedSet.add(club.id);
    }
  }

  return selected.slice(0, count);
}

export function selectYouthLeagueClubs(state: GameState, season: Season, previousSeason?: Season): ClubId[] {
  return selectConfederationYouthClubs(CONFEDERATION_PYRAMIDS[0], state, season, previousSeason);
}

export const YOUTH_TWO_LEGGED_WEEKS = {
  round_of_16: [16, 18],
  quarter_final: [21, 23],
  semi_final: [26, 28],
} as const;

export const YOUTH_FINAL_WEEK = 32;

export function getYouthTieWinner(
  season: Season,
  competitionId: CompetitionId,
  stage: FixtureStage,
  round: number,
): ClubId | null {
  const fixtures = season.fixtures.filter(
    (f) => f.competitionId === competitionId && f.stage === stage && f.round === round,
  );
  const single = fixtures.find((f) => f.leg === null);
  if (single) {
    const match = single.matchId ? season.matches[single.matchId] : null;
    return match ? getMatchWinner(match) : null;
  }
  const first = fixtures.find((f) => f.leg === 1);
  const second = fixtures.find((f) => f.leg === 2);
  if (!first?.matchId || !second?.matchId) return null;
  const firstMatch = season.matches[first.matchId];
  const secondMatch = season.matches[second.matchId];
  if (!firstMatch || !secondMatch) return null;

  const firstLegHomeAggregate = firstMatch.homeScore + secondMatch.awayScore;
  const firstLegAwayAggregate = firstMatch.awayScore + secondMatch.homeScore;
  if (firstLegHomeAggregate === firstLegAwayAggregate) {
    return getMatchWinner(secondMatch);
  }
  return firstLegHomeAggregate > firstLegAwayAggregate ? firstMatch.homeClubId : firstMatch.awayClubId;
}

function addYouthTwoLeggedRound(
  season: Season,
  competitionId: CompetitionId,
  stage: 'round_of_16' | 'quarter_final' | 'semi_final',
  pairings: Array<{ betterClubId: ClubId; worseClubId: ClubId }>,
): Fixture[] {
  const [week1, week2] = YOUTH_TWO_LEGGED_WEEKS[stage];
  const fixtures: Fixture[] = [];

  pairings.forEach((pairing, index) => {
    const round = index + 1;
    // Leg 1: worseClubId at home
    fixtures.push({
      id: `fixture:${season.id}:${competitionId}:${stage}:${round}:1:${pairing.worseClubId}:${pairing.betterClubId}`,
      seasonId: season.id,
      competitionId,
      week: week1,
      round,
      date: getWeekDate(season.year, week1, 'midweek'),
      homeClubId: pairing.worseClubId,
      awayClubId: pairing.betterClubId,
      status: 'scheduled',
      homeScore: null,
      awayScore: null,
      matchId: null,
      stage,
      leg: 1,
    });
    // Leg 2: betterClubId at home
    fixtures.push({
      id: `fixture:${season.id}:${competitionId}:${stage}:${round}:2:${pairing.betterClubId}:${pairing.worseClubId}`,
      seasonId: season.id,
      competitionId,
      week: week2,
      round,
      date: getWeekDate(season.year, week2, 'midweek'),
      homeClubId: pairing.betterClubId,
      awayClubId: pairing.worseClubId,
      status: 'scheduled',
      homeScore: null,
      awayScore: null,
      matchId: null,
      stage,
      leg: 2,
    });
  });

  season.fixtures.push(...fixtures);
  season.continentalStages[competitionId] = stage;
  return fixtures;
}

function addYouthFinal(
  season: Season,
  competitionId: CompetitionId,
  club1: ClubId,
  club2: ClubId,
): Fixture {
  const fixture: Fixture = {
    id: `fixture:${season.id}:${competitionId}:final:1:${club1}:${club2}`,
    seasonId: season.id,
    competitionId,
    week: YOUTH_FINAL_WEEK,
    round: 1,
    date: getWeekDate(season.year, YOUTH_FINAL_WEEK, 'midweek'),
    homeClubId: club1,
    awayClubId: club2,
    status: 'scheduled',
    homeScore: null,
    awayScore: null,
    matchId: null,
    stage: 'final',
    leg: null,
  };
  season.fixtures.push(fixture);
  season.continentalStages[competitionId] = 'final';
  return fixture;
}

export function getTop2PerGroup(
  season: Season,
  competitionId: CompetitionId,
): Array<{ group: string; winner: ClubId; runnerUp: ClubId }> {
  const standings = season.standings[competitionId] ?? [];
  const byGroup = new Map<string, Standing[]>();
  for (const row of standings) {
    const g = row.group ?? 'A';
    const list = byGroup.get(g) ?? [];
    list.push(row);
    byGroup.set(g, list);
  }

  const results: Array<{ group: string; winner: ClubId; runnerUp: ClubId }> = [];
  const sortedGroupKeys = [...byGroup.keys()].sort();

  for (const group of sortedGroupKeys) {
    const list = byGroup.get(group)!;
    const sorted = [...list].sort((a, b) => (
      b.points - a.points
      || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst)
      || b.goalsFor - a.goalsFor
      || a.clubId.localeCompare(b.clubId)
    ));
    results.push({
      group,
      winner: sorted[0].clubId,
      runnerUp: sorted[1].clubId,
    });
  }

  return results;
}

export function initializeYouthLeague(state: GameState, rng: Rng, previousSeason?: Season): GameState {
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season) throw new Error('Current season not found');

  const priorSeason = previousSeason ?? state.seasons.find((s) => s.year === season.year - 1);

  for (const config of CONFEDERATION_PYRAMIDS) {
    const competitionId = config.youthLeague;
    if (!state.competitions[competitionId]) continue;

    const youthClubs = selectConfederationYouthClubs(config, state, season, priorSeason);
    if (youthClubs.length < config.youthClubCount) continue;

    season.competitionClubs[competitionId] = youthClubs;

    const groupCount = config.youthClubCount === 32 ? 8 : 4;
    const groups = drawYouthGroups(youthClubs, groupCount, state, rng);

    season.standings[competitionId] = createYouthGroupStandings(competitionId, groups);
    const groupFixtures = generateYouthGroupFixtures(season, competitionId, groups);
    season.fixtures.push(...groupFixtures);
    season.continentalStages[competitionId] = 'group_stage';
  }

  return state;
}

export function advanceYouthLeague(state: GameState, _rng: Rng): void {
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season) return;

  for (const config of CONFEDERATION_PYRAMIDS) {
    const competitionId = config.youthLeague;
    const stage = season.continentalStages[competitionId];
    if (!stage || stage === 'complete') continue;

    const is8Groups = config.youthClubCount === 32;

    // After week 13: Group stage finishes
    if (season.currentWeek === 13 && stage === 'group_stage') {
      const top2 = getTop2PerGroup(season, competitionId);

      if (is8Groups) {
        // 8 groups -> 8 winners and 8 runners-up -> Round of 16
        // Avoid same-group pairings: pair group i with group (i + 4) % 8
        const pairings = top2.map((g, i) => {
          const runnerUpGroup = top2[(i + 4) % 8];
          return {
            betterClubId: g.winner,
            worseClubId: runnerUpGroup.runnerUp,
          };
        });
        addYouthTwoLeggedRound(season, competitionId, 'round_of_16', pairings);
      } else {
        // 4 groups (OFC) -> 4 winners and 4 runners-up -> Quarter-finals
        const pairings = [
          { betterClubId: top2[0].winner, worseClubId: top2[1].runnerUp },
          { betterClubId: top2[1].winner, worseClubId: top2[0].runnerUp },
          { betterClubId: top2[2].winner, worseClubId: top2[3].runnerUp },
          { betterClubId: top2[3].winner, worseClubId: top2[2].runnerUp },
        ];
        addYouthTwoLeggedRound(season, competitionId, 'quarter_final', pairings);
      }
    } else if (season.currentWeek === YOUTH_TWO_LEGGED_WEEKS.round_of_16[1] && stage === 'round_of_16') {
      // 8 ties -> 8 winners -> 4 QF ties
      const winners = Array.from({ length: 8 }, (_, idx) => (
        getYouthTieWinner(season, competitionId, 'round_of_16', idx + 1)!
      ));
      const pairings = Array.from({ length: 4 }, (_, idx) => ({
        betterClubId: winners[idx],
        worseClubId: winners[7 - idx],
      }));
      addYouthTwoLeggedRound(season, competitionId, 'quarter_final', pairings);
    } else if (season.currentWeek === YOUTH_TWO_LEGGED_WEEKS.quarter_final[1] && stage === 'quarter_final') {
      // 4 ties -> 4 winners -> 2 SF ties
      const winners = Array.from({ length: 4 }, (_, idx) => (
        getYouthTieWinner(season, competitionId, 'quarter_final', idx + 1)!
      ));
      const pairings = [
        { betterClubId: winners[0], worseClubId: winners[3] },
        { betterClubId: winners[1], worseClubId: winners[2] },
      ];
      addYouthTwoLeggedRound(season, competitionId, 'semi_final', pairings);
    } else if (season.currentWeek === YOUTH_TWO_LEGGED_WEEKS.semi_final[1] && stage === 'semi_final') {
      // 2 ties -> 2 winners -> Final
      const winners = Array.from({ length: 2 }, (_, idx) => (
        getYouthTieWinner(season, competitionId, 'semi_final', idx + 1)!
      ));
      addYouthFinal(season, competitionId, winners[0], winners[1]);
    } else if (season.currentWeek === YOUTH_FINAL_WEEK && stage === 'final') {
      season.continentalStages[competitionId] = 'complete';
    }
  }
}
