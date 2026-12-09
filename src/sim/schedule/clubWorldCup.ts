import { SANCTIONED_COUNTRIES, SEASON_WEEKS } from '../../domain/constants';
import type {
  Club,
  ClubId,
  Competition,
  Confederation,
  CountryId,
  Fixture,
  FixtureStage,
  GameState,
  NationalTeam,
  Season,
} from '../../domain/types';
import { getMatchWinner } from '../match/knockout';
import { createRng, type Rng } from '../rng';
import { createStandings, sortStandings } from '../season/standings';
import { getOffseasonDate } from './calendar';
import { CONFEDERATION_PYRAMIDS } from './continental';
import { generateRoundRobin } from './roundRobin';
import { buildWorldCup32Bracket } from '../international/knockoutBracket';
import {
  getHostingRequirementSpec,
  getVenuePoolOptionsForCompetition,
  selectQualifiedTournamentHosts,
} from '../international/hosting';
import { pickFixtureVenue } from '../international/venues';

export const CLUB_WORLD_CUP = 'competition:fifa-club-world-cup';
export const CLUB_WORLD_CUP_COMPETITION: Competition = {
  id: CLUB_WORLD_CUP,
  name: 'FIFA Club World Cup',
  shortName: 'Club World Cup',
  type: 'club_world_cup',
  countryId: null,
  tier: 1,
  logo: '/assets/competitions/fifa-club-world-cup.svg',
  teamCount: 32,
  format: 'world_cup_32',
};

const BASE_SLOTS: Record<Confederation, number> = {
  UEFA: 12, CONMEBOL: 6, AFC: 4, CAF: 4, CONCACAF: 4, OFC: 1,
};

const CONFEDERATIONS: readonly Confederation[] = [
  'UEFA', 'CONMEBOL', 'AFC', 'CAF', 'CONCACAF', 'OFC',
];

const OVERFLOW_DEDUCTION_ORDER: readonly Confederation[] = [
  'UEFA', 'CONMEBOL', 'AFC', 'CAF', 'CONCACAF', 'OFC',
];

export function registerClubWorldCup(state: GameState): void {
  state.competitions[CLUB_WORLD_CUP] ??= { ...CLUB_WORLD_CUP_COMPETITION };
  state.competitions[CLUB_WORLD_CUP].logo ||= CLUB_WORLD_CUP_COMPETITION.logo;
}

/**
 * Balances the 32-club Club World Cup confederation slots across 1-4 host nations:
 * the primary host uses the 1 reserved base host berth, and each additional co-host
 * deducts 1 slot from its own confederation (overflow balanced from largest quotas).
 */
export function getClubWorldCupConfederationSlots(
  hostConfCounts: ReadonlyMap<Confederation, number>,
  primaryHostConf?: Confederation,
): Record<Confederation, number> {
  const slots: Record<Confederation, number> = { ...BASE_SLOTS };
  let totalHosts = 0;
  for (const count of hostConfCounts.values()) totalHosts += count;
  if (totalHosts === 0) return slots;

  const baseBerthConf =
    (primaryHostConf && (hostConfCounts.get(primaryHostConf) ?? 0) > 0)
      ? primaryHostConf
      : CONFEDERATIONS.find((c) => (hostConfCounts.get(c) ?? 0) > 0);

  for (const conf of CONFEDERATIONS) {
    const hostsInConf = hostConfCounts.get(conf) ?? 0;
    if (hostsInConf === 0) continue;
    const deducted = conf === baseBerthConf ? Math.max(0, hostsInConf - 1) : hostsInConf;
    slots[conf] = Math.max(0, BASE_SLOTS[conf] - deducted);
  }

  let sumSlots = CONFEDERATIONS.reduce((sum, c) => sum + slots[c], 0);
  let overflow = totalHosts + sumSlots - 32;
  while (overflow > 0) {
    let deductedAny = false;
    for (const c of OVERFLOW_DEDUCTION_ORDER) {
      if (overflow <= 0) break;
      if (slots[c] > 0) {
        slots[c] -= 1;
        sumSlots -= 1;
        overflow -= 1;
        deductedAny = true;
      }
    }
    if (!deductedAny) break;
  }

  return slots;
}

function getPreviousClubWorldCupHostCountryIds(state: GameState, beforeSeasonYear: number): CountryId[] {
  const prevSeasons = [...(state.seasons ?? [])]
    .filter((s) => s.year < beforeSeasonYear && (s.tournamentHosts?.[CLUB_WORLD_CUP]?.length ?? 0) > 0)
    .sort((a, b) => b.year - a.year);
  const prevClubIds = prevSeasons[0]?.tournamentHosts?.[CLUB_WORLD_CUP] ?? [];
  return [...new Set(prevClubIds.map((id) => state.clubs[id]?.countryId).filter((c): c is CountryId => Boolean(c)))];
}

function buildVirtualHostCandidate(state: GameState, countryId: CountryId, fallbackRank: number): NationalTeam {
  const existing = state.nationalTeams?.[`nt:senior:${countryId}`];
  if (existing && existing.active) return existing;
  const country = state.countries[countryId];
  const rank = country?.fifaRank ?? fallbackRank;
  return {
    id: `nt:senior:${countryId}`,
    countryId,
    tier: 'senior',
    active: true,
    fifaPoints: Math.max(800, 1800 - rank * 4),
    fifaRank: rank,
    previousFifaRank: rank,
    strengthTier: rank <= 30 ? 'strong' : rank <= 80 ? 'average' : 'weak',
    headCoachId: null,
    assistantCoachId: null,
    squadPlayerIds: [],
    form: [],
    honors: [],
  };
}

/**
 * Randomly elects 1-4 strong host nations for the FIFA Club World Cup using
 * World Cup-grade stadium & football-development criteria (never weak nations
 * or hardcoded hosts), avoiding consecutive repeats.
 */
export function selectClubWorldCupHostCountries(
  state: GameState,
  season: Season,
  rng: Rng,
): CountryId[] {
  const eligibleClubs = Object.values(state.clubs)
    .filter((c) => !SANCTIONED_COUNTRIES.has(c.countryId) && Boolean(state.countries[c.countryId]));
  if (eligibleClubs.length === 0) return [];

  const tier1ByCountry = new Map<CountryId, Club[]>();
  for (const club of eligibleClubs) {
    if (club.tier !== 1) continue;
    const list = tier1ByCountry.get(club.countryId);
    if (list) list.push(club);
    else tier1ByCountry.set(club.countryId, [club]);
  }

  const maxGlobalRep = Math.max(...eligibleClubs.map((c) => c.reputation));
  const minCountryClubRep = maxGlobalRep >= 75 ? 65 : 0;

  const countryStats: Array<{ countryId: CountryId; topRep: number }> = [];
  for (const [countryId, list] of tier1ByCountry.entries()) {
    const topRep = Math.max(...list.map((c) => c.reputation));
    if (topRep >= minCountryClubRep) {
      countryStats.push({ countryId, topRep });
    }
  }
  if (countryStats.length === 0) {
    for (const [countryId, list] of tier1ByCountry.entries()) {
      countryStats.push({ countryId, topRep: Math.max(...list.map((c) => c.reputation)) });
    }
  }
  if (countryStats.length === 0) return [];

  countryStats.sort((a, b) => b.topRep - a.topRep || a.countryId.localeCompare(b.countryId));
  const candidates = countryStats.map((entry, idx) =>
    buildVirtualHostCandidate(state, entry.countryId, idx + 1),
  );
  const previousHostIds = getPreviousClubWorldCupHostCountryIds(state, season.year)
    .map((cid) => `nt:senior:${cid}`);

  const chosenNtIds = selectQualifiedTournamentHosts(
    state,
    CLUB_WORLD_CUP,
    candidates,
    rng,
    { previousHostIds, maxHosts: 4 },
  );
  const chosenCountries = [...new Set(
    chosenNtIds
      .map((id) => id.replace(/^nt:senior:/, ''))
      .filter((cid) => tier1ByCountry.has(cid)),
  )];

  if (chosenCountries.length > 0) return chosenCountries;
  return [countryStats[0].countryId];
}

function selectHostClubForCountry(
  state: GameState,
  season: Season,
  countryId: CountryId,
  eligible: readonly Club[],
): ClubId | null {
  const domesticChampion = Object.values(state.competitions)
    .filter((c) => c.type === 'league' && c.tier === 1 && c.countryId === countryId)
    .flatMap((c) => sortStandings(season.standings[c.id] ?? []).slice(0, 1).map((r) => r.clubId))
    .find((id) => state.clubs[id] && !SANCTIONED_COUNTRIES.has(state.clubs[id].countryId));
  if (domesticChampion) return domesticChampion;

  const bestTier1 = eligible.find((c) => c.countryId === countryId && c.tier === 1);
  return bestTier1?.id ?? eligible.find((c) => c.countryId === countryId)?.id ?? null;
}

function participantsFor(state: GameState, season: Season, rng: Rng): { clubs: ClubId[]; hosts: ClubId[] } | null {
  const eligible = Object.values(state.clubs)
    .filter((c) => !SANCTIONED_COUNTRIES.has(c.countryId))
    .sort((a, b) => b.reputation - a.reputation || a.id.localeCompare(b.id));
  if (eligible.length < 32) return null;

  const hostCountries = selectClubWorldCupHostCountries(state, season, rng);
  const hosts: ClubId[] = [];
  for (const countryId of hostCountries) {
    const clubId = selectHostClubForCountry(state, season, countryId, eligible);
    if (clubId && !hosts.includes(clubId)) hosts.push(clubId);
  }
  if (hosts.length === 0) return null;

  const hostSet = new Set(hosts);
  const hostConfCounts = new Map<Confederation, number>();
  for (const hostId of hosts) {
    const conf = state.countries[state.clubs[hostId].countryId]?.confederation;
    if (conf) hostConfCounts.set(conf, (hostConfCounts.get(conf) ?? 0) + 1);
  }
  const primaryHostConf = state.countries[state.clubs[hosts[0]].countryId]?.confederation;
  const confSlots = getClubWorldCupConfederationSlots(hostConfCounts, primaryHostConf);

  const clubs: ClubId[] = [];
  const history = state.seasons.filter((s) => s.year >= season.year - 3 && s.year <= season.year);
  for (const conf of CONFEDERATIONS) {
    const quota = confSlots[conf];
    if (quota <= 0) continue;
    const competitionId = CONFEDERATION_PYRAMIDS.find((p) => p.confederation === conf)!.c1;
    const pool = eligible.filter(
      (c) => state.countries[c.countryId]?.confederation === conf && !hostSet.has(c.id),
    );
    const poolIds = new Set(pool.map((c) => c.id));
    const champions = new Set<ClubId>();
    const points = new Map<ClubId, number>();
    for (const s of history) {
      for (const f of s.fixtures) {
        if (f.competitionId !== competitionId || f.status !== 'completed') continue;
        if (f.stage === 'final' && f.matchId) {
          const match = s.matches[f.matchId];
          const winner = match ? getMatchWinner(match) : null;
          if (winner && poolIds.has(winner)) champions.add(winner);
        }
        for (const id of [f.homeClubId, f.awayClubId]) {
          const gf = id === f.homeClubId ? f.homeScore : f.awayScore;
          const ga = id === f.homeClubId ? f.awayScore : f.homeScore;
          if (gf === null || ga === null) continue;
          points.set(id, (points.get(id) ?? 0) + (gf > ga ? 3 : gf === ga ? 1 : 0));
        }
      }
    }
    const ranked = [...pool].sort((a, b) => (points.get(b.id) ?? 0) - (points.get(a.id) ?? 0)
      || b.reputation - a.reputation || a.id.localeCompare(b.id));
    const selected = ranked.filter((c) => champions.has(c.id)).slice(0, quota);
    const hostCountForCountry = (countryId: CountryId) =>
      hosts.filter((id) => state.clubs[id].countryId === countryId).length;
    for (const c of ranked) {
      if (selected.length === quota) break;
      if (selected.some((s) => s.id === c.id)) continue;
      if (selected.filter((s) => s.countryId === c.countryId).length + hostCountForCountry(c.countryId) >= 2) continue;
      selected.push(c);
    }
    if (selected.length < quota) return null;
    clubs.push(...selected.map((c) => c.id));
  }
  const all = [...hosts, ...clubs];
  if (all.length !== 32) return null;
  return { clubs: all, hosts };
}

function resolveClubWorldCupVenue(
  state: GameState,
  hosts: readonly ClubId[],
  home: ClubId,
  away: ClubId,
  stage: FixtureStage,
  fixtureIndex: number,
  isOpeningMatch: boolean,
  seed: string,
): { venueHostId: ClubId; venueStadium?: string; venueCity?: string } {
  const spec = getHostingRequirementSpec(CLUB_WORLD_CUP);
  const picked = pickFixtureVenue(state, hosts, home, away, createRng(seed), {
    stage,
    isOpeningMatch,
    fixtureIndex,
    poolOptions: getVenuePoolOptionsForCompetition(CLUB_WORLD_CUP),
    marqueeMinCapacity: spec.marqueeMinCapacity,
    semiFinalMinCapacity: spec.semiFinalMinCapacity,
  });
  if (picked) {
    return {
      venueHostId: picked.venueHostId,
      venueStadium: picked.venueStadium,
      venueCity: picked.venueCity,
    };
  }
  const fallbackHost = hosts[fixtureIndex % hosts.length] ?? hosts[0];
  return {
    venueHostId: fallbackHost,
    venueStadium: state.clubs[fallbackHost]?.stadium,
    venueCity: state.clubs[fallbackHost]?.city,
  };
}

function fixture(
  state: GameState,
  season: Season,
  home: ClubId,
  away: ClubId,
  stage: FixtureStage,
  round: number,
  offWeek: number,
  hosts: readonly ClubId[],
  fixtureIndex: number,
  isOpeningMatch = false,
): Fixture {
  const id = `fixture:${season.id}:${CLUB_WORLD_CUP}:${stage}:${round}:${home}:${away}`;
  const venue = resolveClubWorldCupVenue(state, hosts, home, away, stage, fixtureIndex, isOpeningMatch, `${id}:venue`);
  return {
    id,
    seasonId: season.id,
    competitionId: CLUB_WORLD_CUP,
    homeClubId: home,
    awayClubId: away,
    week: SEASON_WEEKS + offWeek,
    round,
    date: getOffseasonDate(season.year, offWeek),
    stage,
    leg: null,
    status: 'scheduled',
    homeScore: null,
    awayScore: null,
    matchId: null,
    isNeutralVenue: true,
    venueHostId: venue.venueHostId,
    venueStadium: venue.venueStadium,
    venueCity: venue.venueCity,
  };
}

export function initializeClubWorldCup(state: GameState, season: Season, rng: Rng): void {
  const year = season.year + 1;
  if (year < 2025 || (year - 2025) % 4 !== 0 || season.competitionClubs[CLUB_WORLD_CUP]?.length) return;
  const selected = participantsFor(state, season, rng);
  if (!selected) return;
  registerClubWorldCup(state);
  const { clubs, hosts } = selected;
  const hostSet = new Set(hosts);
  const nonHostRanked = clubs
    .filter((id) => !hostSet.has(id))
    .sort((a, b) => state.clubs[b].reputation - state.clubs[a].reputation || a.localeCompare(b));
  const pot1RestCount = 8 - hosts.length;
  const pot1Rest = rng.shuffle(nonHostRanked.slice(0, pot1RestCount));
  const pot1 = [...hosts, ...pot1Rest];
  const pots = [
    pot1,
    rng.shuffle(nonHostRanked.slice(pot1RestCount, pot1RestCount + 8)),
    rng.shuffle(nonHostRanked.slice(pot1RestCount + 8, pot1RestCount + 16)),
    rng.shuffle(nonHostRanked.slice(pot1RestCount + 16, pot1RestCount + 24)),
  ];

  const groups = Array.from({ length: 8 }, () => [] as ClubId[]);
  // Place each host club into a distinct group in Pot 1, then fill remaining Pot 1 slots.
  hosts.forEach((hostId, index) => {
    groups[index].push(hostId);
  });
  pot1Rest.forEach((clubId, index) => {
    groups[hosts.length + index].push(clubId);
  });

  const conf = (id: ClubId) => state.countries[state.clubs[id].countryId]?.confederation;
  // Place the most constrained clubs first, preserving one club per seeding pot.
  const draw = (potIndex: number): boolean => {
    if (potIndex === 4) return true;
    const remaining = [...pots[potIndex]].sort((a, b) => Number(conf(a) === 'UEFA') - Number(conf(b) === 'UEFA'));
    const place = (index: number, used: Set<number>): boolean => {
      if (index === remaining.length) return draw(potIndex + 1);
      const id = remaining[index];
      for (const g of rng.shuffle([0, 1, 2, 3, 4, 5, 6, 7])) {
        if (used.has(g) || groups[g].some((c) => state.clubs[c].countryId === state.clubs[id].countryId)) continue;
        if (groups[g].filter((c) => conf(c) === conf(id)).length >= (conf(id) === 'UEFA' ? 2 : 1)) continue;
        groups[g].push(id);
        used.add(g);
        if (place(index + 1, used)) return true;
        groups[g].pop();
        used.delete(g);
      }
      return false;
    };
    return place(0, new Set());
  };
  if (!draw(1)) return;

  season.competitionClubs[CLUB_WORLD_CUP] = clubs;
  season.continentalStages[CLUB_WORLD_CUP] = 'group_stage';
  season.standings[CLUB_WORLD_CUP] = [];
  season.tournamentHosts ??= {};
  season.tournamentHosts[CLUB_WORLD_CUP] = hosts;
  season.tournamentDraws ??= {};
  season.tournamentDraws[CLUB_WORLD_CUP] = {
    hosts,
    pots,
    groups: Object.fromEntries(groups.map((members, i) => [String.fromCharCode(65 + i), members])),
  };

  let fixtureCounter = 0;
  for (const [index, members] of groups.entries()) {
    const group = String.fromCharCode(65 + index);
    season.standings[CLUB_WORLD_CUP].push(...createStandings(CLUB_WORLD_CUP, members).map((r) => ({ ...r, group })));
    for (const [r, pairs] of generateRoundRobin(members, rng).slice(0, 3).entries()) {
      for (const [pIdx, pair] of pairs.entries()) {
        const isOpening = index === 0 && r === 0 && pIdx === 0;
        season.fixtures.push({
          ...fixture(state, season, pair.homeClubId, pair.awayClubId, 'group_stage', r + 1, r + 1, hosts, fixtureCounter, isOpening),
          group,
        });
        fixtureCounter += 1;
      }
    }
  }
}

export function advanceClubWorldCup(state: GameState, season: Season, completedOffWeek: number): void {
  const stage = season.continentalStages[CLUB_WORLD_CUP];
  if (!stage || stage === 'complete') return;
  const played = season.fixtures.filter((f) => f.competitionId === CLUB_WORLD_CUP && f.stage === stage);
  if (!played.length || played.some((f) => f.status !== 'completed')) return;
  if (stage === 'final') {
    season.continentalStages[CLUB_WORLD_CUP] = 'complete';
    return;
  }
  let pairs: Array<[ClubId, ClubId]>;
  let nextStage: FixtureStage;
  if (stage === 'group_stage') {
    const groups = [...'ABCDEFGH'].map((group) => sortStandings(season.standings[CLUB_WORLD_CUP].filter((r) => r.group === group)));
    pairs = buildWorldCup32Bracket(groups);
    nextStage = 'round_of_16';
  } else {
    const winners = played.map((f) => f.matchId ? getMatchWinner(season.matches[f.matchId]) : null);
    if (winners.some((id) => !id)) return;
    pairs = [];
    for (let i = 0; i < winners.length; i += 2) pairs.push([winners[i]!, winners[i + 1]!]);
    nextStage = stage === 'round_of_16' ? 'quarter_final' : stage === 'quarter_final' ? 'semi_final' : 'final';
  }
  const hosts = season.tournamentHosts?.[CLUB_WORLD_CUP] ?? [];
  pairs.forEach(([home, away], i) => season.fixtures.push(
    fixture(state, season, home, away, nextStage, i + 1, completedOffWeek + 1, hosts, i, false),
  ));
  season.continentalStages[CLUB_WORLD_CUP] = nextStage;
}
