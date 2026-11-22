import { INTERNATIONAL_BREAK_WEEKS } from '../../domain/constants';
import type {
  CompetitionId,
  Confederation,
  Fixture,
  GameState,
  InternationalCycleState,
  NationalTeam,
  NationalTeamId,
  Season,
  Standing,
} from '../../domain/types';
import { createRng, type Rng } from '../rng';
import { getInternationalBreakDate } from '../schedule/calendar';
import { getMatchWinner } from '../match/knockout';
import { generateRoundRobin } from '../schedule/roundRobin';
import { sortStandings } from '../season/standings';
import {
  pickHostCount,
  WCQ_COMPETITION_BY_CONFEDERATION,
  WORLD_CUP_SLOTS,
} from './competitions';

const CONFEDERATIONS: readonly Confederation[] = [
  'UEFA', 'CONMEBOL', 'CONCACAF', 'CAF', 'AFC', 'OFC',
];

const GROUP_LETTERS = 'ABCDEFGHIJKLMNOP';

function nextWorldCupYearForSeason(seasonYear: number): number {
  const summerYear = seasonYear + 1;
  const rem = ((summerYear % 4) + 4) % 4;
  // World Cup summers satisfy summerYear % 4 === 2 (2026, 2030, 2034...)
  const offset = (2 - rem + 4) % 4;
  return summerYear + offset;
}

function getActiveSeniorTeams(state: GameState): NationalTeam[] {
  if (!state.nationalTeams) return [];
  return Object.values(state.nationalTeams)
    .filter((t) => t.tier === 'senior' && t.active)
    .sort((a, b) => a.fifaRank - b.fifaRank || a.id.localeCompare(b.id));
}

export function getWorldCupHostIds(state: GameState): NationalTeamId[] {
  const cycle = state.internationalCycle;
  if (!cycle) return [];
  if (cycle.worldCupHostIds && cycle.worldCupHostIds.length > 0) {
    return cycle.worldCupHostIds;
  }
  return cycle.worldCupHostId ? [cycle.worldCupHostId] : [];
}

export function selectWorldCupHosts(
  state: GameState,
  targetWorldCupYear: number,
  rng: Rng,
): NationalTeamId[] {
  const active = getActiveSeniorTeams(state);
  if (active.length === 0) return [];

  const lastIdx = state.internationalCycle?.lastHostConfederationIndex ?? -1;
  for (let attempt = 1; attempt <= CONFEDERATIONS.length; attempt += 1) {
    const confIdx = (lastIdx + attempt) % CONFEDERATIONS.length;
    const conf = CONFEDERATIONS[confIdx];
    // A World Cup host must be a credible football nation; confederations
    // without a top-80 member simply skip their turn in the rotation.
    const candidates = active.filter(
      (t) => state.countries[t.countryId]?.confederation === conf && t.fifaRank <= 80,
    );
    if (candidates.length === 0) continue;

    // Hosts are drawn from the confederation's strongest nations, never at random
    // from the whole membership.
    const hostPool = candidates
      .slice()
      .sort((a, b) => a.fifaRank - b.fifaRank || a.id.localeCompare(b.id))
      .slice(0, Math.min(6, candidates.length));
    const count = Math.min(pickHostCount(rng), hostPool.length);
    const hosts = rng.shuffle(hostPool).slice(0, count).map((t) => t.id);

    if (state.internationalCycle) {
      state.internationalCycle.lastHostConfederationIndex = confIdx;
      state.internationalCycle.targetWorldCupYear = targetWorldCupYear;
      state.internationalCycle.worldCupHostId = hosts[0] ?? null;
      state.internationalCycle.worldCupHostIds = hosts;
    }
    return hosts;
  }

  const fallback = active[0].id;
  if (state.internationalCycle) {
    state.internationalCycle.worldCupHostId = fallback;
    state.internationalCycle.worldCupHostIds = [fallback];
  }
  return [fallback];
}

function ensureCycleState(
  state: GameState,
  seasonYear: number,
  rng: Rng,
): InternationalCycleState {
  const targetWcYear = nextWorldCupYearForSeason(seasonYear);
  if (
    !state.internationalCycle ||
    state.internationalCycle.targetWorldCupYear !== targetWcYear
  ) {
    const prevLastConf = state.internationalCycle?.lastHostConfederationIndex ?? -1;
    const prevCompleted = state.internationalCycle?.completedTournaments ?? {};
    state.internationalCycle = {
      targetWorldCupYear: targetWcYear,
      worldCupHostId: null,
      worldCupHostIds: [],
      lastHostConfederationIndex: prevLastConf,
      qualifierStandings: {},
      qualifierGroups: {},
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: { ...prevCompleted },
    };
    selectWorldCupHosts(state, targetWcYear, rng);
  } else if (getWorldCupHostIds(state).length === 0) {
    selectWorldCupHosts(state, targetWcYear, rng);
  }
  return state.internationalCycle;
}

/**
 * Splits a double round-robin across the available qualifying seasons.
 * Seasons 1 and 2 have 8 FIFA dates; the World Cup summer has 6 (week 25 is
 * reserved for the intercontinental play-offs).
 */
function roundWindow(
  totalRounds: number,
  seasonIndex: number,
  seasonCount: number,
): { start: number; end: number } {
  const capacities = seasonCount === 3 ? [8, 8, 6] : [8, 8];
  const allocations = new Array<number>(seasonCount).fill(0);
  let remaining = totalRounds;
  for (let index = 0; index < seasonCount; index += 1) {
    const seasonsLeft = seasonCount - index;
    const share = Math.ceil(remaining / seasonsLeft);
    allocations[index] = Math.max(0, Math.min(capacities[index], share));
    remaining -= allocations[index];
  }
  // Fill spare capacity from the last season backwards if the even split left
  // rounds behind (e.g. a large custom group).
  for (let index = seasonCount - 1; index >= 0 && remaining > 0; index -= 1) {
    const spare = capacities[index] - allocations[index];
    const moved = Math.min(spare, remaining);
    allocations[index] += moved;
    remaining -= moved;
  }

  const start = allocations.slice(0, seasonIndex).reduce((sum, value) => sum + value, 0);
  return { start, end: start + (allocations[seasonIndex] ?? 0) };
}

function partitionIntoGroups(
  teams: NationalTeamId[],
  targetGroupSize: number,
): Record<string, NationalTeamId[]> {
  if (teams.length <= targetGroupSize) {
    return { A: [...teams] };
  }
  const groupCount = Math.max(1, Math.min(GROUP_LETTERS.length, Math.round(teams.length / targetGroupSize)));
  const groups: Record<string, NationalTeamId[]> = {};
  for (let g = 0; g < groupCount; g += 1) {
    groups[GROUP_LETTERS[g]] = [];
  }
  // Snake-seed by FIFA rank
  for (let i = 0; i < teams.length; i += 1) {
    const band = Math.floor(i / groupCount);
    const col = band % 2 === 0 ? i % groupCount : groupCount - 1 - (i % groupCount);
    groups[GROUP_LETTERS[col]].push(teams[i]);
  }
  return groups;
}

function createEmptyStanding(competitionId: CompetitionId, teamId: NationalTeamId, group: string): Standing {
  return {
    competitionId,
    clubId: teamId,
    group,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    points: 0,
    form: [],
  };
}

export function initializeWorldCupQualifiersForSeason(
  state: GameState,
  season: Season,
  rng: Rng,
): void {
  const cycle = ensureCycleState(state, season.year, rng);
  const targetYear = cycle.targetWorldCupYear;
  const firstQualifyingYear = targetYear - 3;
  const seasonIndex = season.year - firstQualifyingYear;

  // Qualifiers start three seasons before the World Cup summer and run through
  // the summer season itself. The inaugural 2026 cycle is compressed because
  // the game starts in 2025/26 and has only one season available.
  if (seasonIndex < 0 || seasonIndex > 2) return;
  const isInauguralCompressed = targetYear <= 2026;
  const isWcSummerSeason = seasonIndex === 2;

  const breakWeeks = isWcSummerSeason
    ? INTERNATIONAL_BREAK_WEEKS.slice(0, 3)
    : INTERNATIONAL_BREAK_WEEKS;
  const slots: Array<{ week: number; matchday: 1 | 2 }> = [];
  for (const w of breakWeeks) {
    slots.push({ week: w, matchday: 1 }, { week: w, matchday: 2 });
  }

  const activeSenior = getActiveSeniorTeams(state);
  const hostIds = new Set(getWorldCupHostIds(state));

  for (const conf of CONFEDERATIONS) {
    const compId = WCQ_COMPETITION_BY_CONFEDERATION[conf];
    if (!state.competitions[compId]) continue;

    const confTeams = activeSenior
      .filter((t) => state.countries[t.countryId]?.confederation === conf && !hostIds.has(t.id))
      .map((t) => t.id);

    if (confTeams.length < 2) continue;

    let groups = cycle.qualifierGroups[compId];
    if (!groups || Object.keys(groups).length === 0) {
      // The compressed 2026 cycle keeps small groups so it can finish in one
      // season. From 2030, CONMEBOL plays one full home-and-away league; the
      // other confederations are split into groups of four.
      const targetGroupSize =
        isInauguralCompressed || conf !== 'CONMEBOL' ? 4 : confTeams.length;
      groups = partitionIntoGroups(confTeams, targetGroupSize);
      cycle.qualifierGroups[compId] = groups;
    }

    const allInComp = Object.values(groups).flat();
    season.competitionClubs[compId] = allInComp;

    // Carry the table forward so every qualifying season shows the live table.
    if (!cycle.qualifierStandings[compId] || cycle.qualifierStandings[compId].length === 0) {
      cycle.qualifierStandings[compId] = Object.entries(groups).flatMap(([groupName, members]) =>
        members.map((teamId) => createEmptyStanding(compId, teamId, groupName)),
      );
    }
    season.standings[compId] = cycle.qualifierStandings[compId].map((row) => ({ ...row, form: [...row.form] }));

    const existingFixtureIds = new Set(season.fixtures.map((f) => f.id));

    for (const [groupName, members] of Object.entries(groups)) {
      if (members.length < 2) continue;
      // A stable seed keeps the same round-robin order across the three seasons,
      // so the season window never repeats an earlier round.
      const rounds = generateRoundRobin(
        members,
        createRng(`${state.seed}:wcq:${targetYear}:${compId}:${groupName}`),
      );

      let start = 0;
      let end = 0;
      if (isInauguralCompressed) {
        end = Math.min(rounds.length, slots.length);
      } else {
        const totalRounds = rounds.length;
        const seasonCount = totalRounds > 16 ? 3 : 2;
        if (seasonIndex >= seasonCount) continue;
        const window = roundWindow(totalRounds, seasonIndex, seasonCount);
        start = window.start;
        end = Math.min(window.end, rounds.length, start + slots.length);
      }

      for (let r = start; r < end; r += 1) {
        const slot = slots[r - start];
        if (!slot) break;
        const roundNumber = r + 1;
        const date = getInternationalBreakDate(season.year, slot.week, slot.matchday);
        for (const pair of rounds[r]) {
          const id = `fixture:${season.id}:${compId}:${groupName}:${roundNumber}:${pair.homeClubId}:${pair.awayClubId}`;
          if (existingFixtureIds.has(id)) continue;
          existingFixtureIds.add(id);
          const fixture: Fixture = {
            id,
            seasonId: season.id,
            competitionId: compId,
            week: slot.week,
            round: roundNumber,
            date,
            homeClubId: pair.homeClubId,
            awayClubId: pair.awayClubId,
            status: 'scheduled',
            homeScore: null,
            awayScore: null,
            matchId: null,
            stage: 'group_stage',
            leg: null,
            group: groupName,
            isInternational: true,
            isNeutralVenue: false,
          };
          season.fixtures.push(fixture);
        }
      }
    }
  }
}

function rankConfederationQualifiers(
  state: GameState,
  season: Season,
  conf: Confederation,
): NationalTeamId[] {
  const compId = WCQ_COMPETITION_BY_CONFEDERATION[conf];
  const standings = season.standings[compId] ?? state.internationalCycle?.qualifierStandings[compId] ?? [];
  if (standings.length === 0) {
    const hostIds = new Set(getWorldCupHostIds(state));
    return getActiveSeniorTeams(state)
      .filter(
        (t) =>
          state.countries[t.countryId]?.confederation === conf &&
          !hostIds.has(t.id),
      )
      .map((t) => t.id);
  }

  // Group winners first (sorted by standings), then runners-up, then rest
  const byGroup = new Map<string, Standing[]>();
  for (const row of standings) {
    const g = row.group ?? 'A';
    const list = byGroup.get(g) ?? [];
    list.push(row);
    byGroup.set(g, list);
  }

  const maxDepth = Math.max(...[...byGroup.values()].map((rows) => rows.length));
  const ordered: NationalTeamId[] = [];
  const seen = new Set<NationalTeamId>();

  const sortedGroups = [...byGroup.values()].map((rows) => sortStandings(rows));
  for (let pos = 0; pos < maxDepth; pos += 1) {
    const tierRows: Standing[] = [];
    for (const rows of sortedGroups) {
      if (rows[pos]) tierRows.push(rows[pos]);
    }
    for (const row of sortStandings(tierRows)) {
      if (!seen.has(row.clubId)) {
        seen.add(row.clubId);
        ordered.push(row.clubId);
      }
    }
  }
  return ordered;
}

export function scheduleIntercontinentalPlayoffs(
  state: GameState,
  season: Season,
  week: number,
  rng: Rng,
): void {
  const cycle = state.internationalCycle;
  if (!cycle || season.year + 1 !== cycle.targetWorldCupYear) return;
  if (week !== 25) return;

  const playoffCompId = 'competition:wcq-intercontinental-playoff';
  if (!state.competitions[playoffCompId]) return;
  if (season.fixtures.some((f) => f.competitionId === playoffCompId)) return;

  const playoffTeams: NationalTeamId[] = [];
  const candidateByConf = new Map<Confederation, NationalTeamId>();
  const hostConfCounts = new Map<Confederation, number>();
  for (const hostId of getWorldCupHostIds(state)) {
    const host = state.nationalTeams?.[hostId];
    if (!host?.active) continue;
    const conf = state.countries[host.countryId]?.confederation;
    if (conf) hostConfCounts.set(conf, (hostConfCounts.get(conf) ?? 0) + 1);
  }
  for (const conf of CONFEDERATIONS) {
    const slots = WORLD_CUP_SLOTS[conf];
    if (slots.playoff <= 0) continue;
    const ranked = rankConfederationQualifiers(state, season, conf);
    // Hosts occupy direct slots, so the play-off berth moves down accordingly.
    const candidate = ranked[Math.max(0, slots.direct - (hostConfCounts.get(conf) ?? 0))];
    if (!candidate) continue;
    playoffTeams.push(candidate);
    candidateByConf.set(conf, candidate);
  }

  if (playoffTeams.length < 2) return;
  cycle.playoffParticipants = playoffTeams;
  season.competitionClubs[playoffCompId] = playoffTeams;

  // 2022 FIFA pairings: AFC v CONMEBOL and CONCACAF v OFC. RNG only decides
  // nominal home side; an unmatched world falls back to a shuffled pairing.
  const pairs: Array<[NationalTeamId, NationalTeamId]> = [];
  const paired = new Set<NationalTeamId>();
  for (const [left, right] of [
    ['AFC', 'CONMEBOL'],
    ['CONCACAF', 'OFC'],
  ] as Array<[Confederation, Confederation]>) {
    const a = candidateByConf.get(left);
    const b = candidateByConf.get(right);
    if (!a || !b) continue;
    pairs.push(rng.next() < 0.5 ? [a, b] : [b, a]);
    paired.add(a);
    paired.add(b);
  }
  const leftovers = rng.shuffle(playoffTeams.filter((id) => !paired.has(id)));
  for (let i = 0; i + 1 < leftovers.length; i += 2) {
    pairs.push([leftovers[i], leftovers[i + 1]]);
  }

  const date = getInternationalBreakDate(season.year, week, 1);
  pairs.forEach(([home, away], index) => {
    season.fixtures.push({
      id: `fixture:${season.id}:${playoffCompId}:${index + 1}:${home}:${away}`,
      seasonId: season.id,
      competitionId: playoffCompId,
      week,
      round: index + 1,
      date,
      homeClubId: home,
      awayClubId: away,
      status: 'scheduled',
      homeScore: null,
      awayScore: null,
      matchId: null,
      stage: 'playoff',
      leg: null,
      isInternational: true,
      isNeutralVenue: true,
    });
  });
}

export function resolveWorldCupQualifiedTeams(
  state: GameState,
  season: Season,
  targetCount = 32,
): NationalTeamId[] {
  const qualified: NationalTeamId[] = [];
  const seen = new Set<NationalTeamId>();
  const add = (id: NationalTeamId | null | undefined) => {
    if (!id || seen.has(id)) return;
    if (!state.nationalTeams?.[id]?.active) return;
    seen.add(id);
    qualified.push(id);
  };

  // 1. Hosts auto-qualify
  const hostIds = getWorldCupHostIds(state);
  const hostConfCounts = new Map<Confederation, number>();
  for (const hostId of hostIds) {
    const host = state.nationalTeams?.[hostId];
    if (!host?.active) continue;
    add(hostId);
    const conf = state.countries[host.countryId]?.confederation;
    if (conf) hostConfCounts.set(conf, (hostConfCounts.get(conf) ?? 0) + 1);
  }

  // 2. Direct confederation slots. Hosts count against their confederation's
  // allocation, so co-hosting does not inflate the 32-team field.
  for (const conf of CONFEDERATIONS) {
    const ranked = rankConfederationQualifiers(state, season, conf);
    const direct = Math.max(0, WORLD_CUP_SLOTS[conf].direct - (hostConfCounts.get(conf) ?? 0));
    for (let i = 0; i < direct && i < ranked.length; i += 1) {
      add(ranked[i]);
    }
  }

  // 3. Intercontinental playoff winners
  const playoffFixtures = season.fixtures.filter(
    (f) => f.competitionId === 'competition:wcq-intercontinental-playoff' && f.status === 'completed',
  );
  for (const f of playoffFixtures) {
    const match = f.matchId ? season.matches[f.matchId] : undefined;
    if (!match) continue;
    const winner = getMatchWinner(match) ?? f.homeClubId;
    add(winner);
    const cycle = state.internationalCycle;
    if (cycle && !cycle.playoffWinners.includes(winner)) cycle.playoffWinners.push(winner);
  }

  // 4. Fill any remaining slots up to targetCount from highest FIFA-ranked active senior nations
  const activeSenior = getActiveSeniorTeams(state);
  for (const team of activeSenior) {
    if (qualified.length >= targetCount) break;
    add(team.id);
  }

  return qualified.slice(0, targetCount);
}

export function syncQualifierStandingsToCycle(state: GameState, season: Season): void {
  const cycle = state.internationalCycle;
  if (!cycle) return;
  for (const compId of Object.values(WCQ_COMPETITION_BY_CONFEDERATION)) {
    if (season.standings[compId]) {
      cycle.qualifierStandings[compId] = season.standings[compId].map((r) => ({ ...r, form: [...r.form] }));
    }
  }
}
