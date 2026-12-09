import type {
  Club,
  ClubId,
  Competition,
  CompetitionId,
  Confederation,
  Country,
  CountryId,
  GameState,
  Season,
} from '../../domain/types';
import { SANCTIONED_COUNTRIES } from '../../domain/constants';
import { getMatchWinner } from '../match/knockout';
import {
  getCountryAttributeBias,
  getCountryPhysiqueBias,
  getCountryPlaystyleProfile,
} from '../match/profiles';
import { CONFEDERATION_PYRAMIDS, type ConfederationPyramidConfig } from './continental';

export interface SeasonCoefficientEntry {
  year: number;
  points: number;
}

export interface LeagueSlotAllocation {
  c1Direct: number;
  c1Qual: number;
  c2Direct: number;
  c2Qual: number;
  c3Direct: number;
  c3Qual: number;
}

export interface LeagueCoefficientRow {
  rank: number;
  competitionId: CompetitionId;
  competitionName: string;
  countryId: CountryId;
  confederation: Confederation;
  seasonPoints: SeasonCoefficientEntry[];
  totalPoints: number;
  slots: LeagueSlotAllocation;
}

const WINDOW_SEASONS = 5;

let cachedContinentalCompIds: Set<CompetitionId> | null = null;

function getContinentalCompIds(): Set<CompetitionId> {
  if (!cachedContinentalCompIds) {
    cachedContinentalCompIds = new Set<CompetitionId>(
      CONFEDERATION_PYRAMIDS.flatMap((pyramid) => [pyramid.c1, pyramid.c2, pyramid.c3]),
    );
  }
  return cachedContinentalCompIds;
}

interface ContinentalSeasonIndex {
  fixtureCount: number;
  matchCount: number;
  matchesByComp: Map<CompetitionId, Season['matches'][string][]>;
  fixtureByMatchId: Map<string, Season['fixtures'][number]>;
}

const continentalSeasonCache = new WeakMap<Season, ContinentalSeasonIndex>();

function getContinentalSeasonIndex(season: Season): ContinentalSeasonIndex {
  const fixtureCount = season.fixtures.length;
  let matchCount = 0;
  for (const _ in season.matches) matchCount += 1;

  const cached = continentalSeasonCache.get(season);
  if (cached && cached.fixtureCount === fixtureCount && cached.matchCount === matchCount) {
    return cached;
  }

  const continentalIds = getContinentalCompIds();
  const fixtureByMatchId = new Map<string, Season['fixtures'][number]>();
  for (let i = 0; i < fixtureCount; i += 1) {
    const fixture = season.fixtures[i];
    if (fixture.matchId && continentalIds.has(fixture.competitionId)) {
      fixtureByMatchId.set(fixture.matchId, fixture);
    }
  }

  const matchesByComp = new Map<CompetitionId, Season['matches'][string][]>();
  for (const matchId in season.matches) {
    const match = season.matches[matchId];
    if (!continentalIds.has(match.competitionId)) continue;
    let list = matchesByComp.get(match.competitionId);
    if (!list) {
      list = [];
      matchesByComp.set(match.competitionId, list);
    }
    list.push(match);
  }

  const index: ContinentalSeasonIndex = {
    fixtureCount,
    matchCount,
    matchesByComp,
    fixtureByMatchId,
  };
  continentalSeasonCache.set(season, index);
  return index;
}

function baselineSeasonPoints(
  country: Country | undefined,
  leagueClubs: Club[],
): number {
  const strength = country?.strength ?? 1;
  const topClubs = [...leagueClubs]
    .sort((a, b) => b.reputation - a.reputation)
    .slice(0, 6);
  const avgRep = topClubs.length > 0
    ? topClubs.reduce((sum, club) => sum + club.reputation, 0) / topClubs.length
    : 45;
  const rankFactor = country?.fifaRank
    ? Math.max(0, 30 - Math.min(country.fifaRank, 60) * 0.5)
    : 0;
  const playstyle = getCountryPlaystyleProfile(country);
  const physique = getCountryPhysiqueBias(country);
  const attributes = getCountryAttributeBias(country);
  const playstyleFactor = (
    playstyle.possessionBias
    + playstyle.shotTempoBias
    + playstyle.finishingBias
    + playstyle.defensiveStructureBias
  ) * 60;
  const staminaFactor = (1 - playstyle.staminaDrainMultiplier) * 20;
  const physiqueFactor = physique.heightCm * 0.4 + physique.weightKg * 0.25 + attributes.physical * 0.4;
  const raw = strength * 16 + Math.max(0, avgRep - 40) * 1.45 + rankFactor * 0.5
    + playstyleFactor + staminaFactor + physiqueFactor;
  return Math.max(10, Math.round(raw));
}

function tierWeights(tier: 'c1' | 'c2' | 'c3') {
  if (tier === 'c1') return { win: 24, draw: 12, qualWin: 12, qualDraw: 6, stageBonus: 14, titleBonus: 20 };
  if (tier === 'c2') return { win: 18, draw: 9, qualWin: 9, qualDraw: 4.5, stageBonus: 10, titleBonus: 15 };
  return { win: 14, draw: 7, qualWin: 7, qualDraw: 3.5, stageBonus: 6, titleBonus: 10 };
}

function computeSeasonEarnedPoints(
  season: Season,
  config: ConfederationPyramidConfig,
  clubToLeague: Map<ClubId, CompetitionId>,
): Map<CompetitionId, number> {
  const earnedByLeague = new Map<CompetitionId, number>();
  const participantsByLeague = new Map<CompetitionId, Set<ClubId>>();

  const addParticipant = (leagueId: CompetitionId, clubId: ClubId) => {
    let set = participantsByLeague.get(leagueId);
    if (!set) {
      set = new Set<ClubId>();
      participantsByLeague.set(leagueId, set);
    }
    set.add(clubId);
  };

  const addPoints = (leagueId: CompetitionId, pts: number) => {
    earnedByLeague.set(leagueId, (earnedByLeague.get(leagueId) ?? 0) + pts);
  };

  const tiers: Array<{ compId: CompetitionId; tier: 'c1' | 'c2' | 'c3' }> = [
    { compId: config.c1, tier: 'c1' },
    { compId: config.c2, tier: 'c2' },
    { compId: config.c3, tier: 'c3' },
  ];

  const { fixtureByMatchId, matchesByComp } = getContinentalSeasonIndex(season);

  for (const { compId, tier } of tiers) {
    const weights = tierWeights(tier);
    const entered = season.competitionClubs[compId] ?? [];
    for (const clubId of entered) {
      const leagueId = clubToLeague.get(clubId);
      if (leagueId) addParticipant(leagueId, clubId);
    }

    const stagesReached = new Map<string, Set<string>>();
    const markStage = (clubId: ClubId, stage: string) => {
      const key = `${compId}:${clubId}`;
      let set = stagesReached.get(key);
      if (!set) {
        set = new Set<string>();
        stagesReached.set(key, set);
      }
      if (!set.has(stage)) {
        set.add(stage);
        const leagueId = clubToLeague.get(clubId);
        if (leagueId) addPoints(leagueId, weights.stageBonus);
      }
    };

    const compMatches = matchesByComp.get(compId);
    if (!compMatches) continue;
    for (let i = 0; i < compMatches.length; i += 1) {
      const match = compMatches[i];
      const fixture = fixtureByMatchId.get(match.id);
      const stage = fixture?.stage ?? 'league_phase';
      const isQual = stage === 'preliminary';

      const homeLeague = clubToLeague.get(match.homeClubId);
      const awayLeague = clubToLeague.get(match.awayClubId);
      if (homeLeague) addParticipant(homeLeague, match.homeClubId);
      if (awayLeague) addParticipant(awayLeague, match.awayClubId);

      if (!isQual) {
        markStage(match.homeClubId, stage);
        markStage(match.awayClubId, stage);
      }

      if (match.homeScore > match.awayScore) {
        if (homeLeague) addPoints(homeLeague, isQual ? weights.qualWin : weights.win);
      } else if (match.awayScore > match.homeScore) {
        if (awayLeague) addPoints(awayLeague, isQual ? weights.qualWin : weights.win);
      } else {
        const drawPts = isQual ? weights.qualDraw : weights.draw;
        if (homeLeague) addPoints(homeLeague, drawPts);
        if (awayLeague) addPoints(awayLeague, drawPts);
      }

      if (stage === 'final') {
        const winner = getMatchWinner(match);
        const winnerLeague = winner ? clubToLeague.get(winner) : undefined;
        if (winnerLeague) addPoints(winnerLeague, weights.titleBonus);
      }
    }
  }

  const normalized = new Map<CompetitionId, number>();
  for (const [leagueId, participants] of participantsByLeague.entries()) {
    const raw = earnedByLeague.get(leagueId) ?? 0;
    normalized.set(leagueId, Math.round(raw / Math.max(1, participants.size)));
  }
  return normalized;
}

/**
 * Distributes a confederation's C1 / C2 / C3 slot packages across its ranked
 * domestic top-tier leagues so higher-ranked leagues earn more direct spots
 * and lower-ranked leagues enter via qualifying rounds.
 */
export function buildRankedSlotTable(
  config: ConfederationPyramidConfig,
  rankedLeagueIds: CompetitionId[],
  leagueClubCounts?: Map<CompetitionId, number>,
): {
  slotTable: Record<CompetitionId, { c1: number; c2: number; c3: number }>;
  allocations: Map<CompetitionId, LeagueSlotAllocation>;
} {
  // Extract the confederation's configured slot packages sorted descending by size
  const configuredPackages = Object.values(config.slots)
    .sort((a, b) => b.c1 - a.c1 || b.c2 - a.c2);

  const slotTable: Record<CompetitionId, { c1: number; c2: number; c3: number }> = {};
  rankedLeagueIds.forEach((leagueId, index) => {
    const pkg = configuredPackages[index] ?? { c1: 0, c2: 0 };
    slotTable[leagueId] = { c1: pkg.c1, c2: pkg.c2, c3: 0 };
  });

  const capacity = (leagueId: CompetitionId) => leagueClubCounts
    ? (leagueClubCounts.get(leagueId) ?? 0)
    : Infinity;
  const available = (leagueId: CompetitionId) => {
    const slots = slotTable[leagueId];
    return capacity(leagueId) - slots.c1 - slots.c2 - slots.c3;
  };
  // Redistribute unfillable packages instead of cancelling a confederation's cups.
  for (const tier of ['c1', 'c2'] as const) {
    for (const leagueId of rankedLeagueIds) {
      const slots = slotTable[leagueId];
      const used = tier === 'c1' ? 0 : slots.c1;
      slots[tier] = Math.min(slots[tier], Math.max(0, capacity(leagueId) - used));
    }
  }
  for (const tier of ['c1', 'c2'] as const) {
    let remaining = config.clubCount - rankedLeagueIds.reduce((sum, id) => sum + slotTable[id][tier], 0);
    while (remaining > 0) {
      const eligible = rankedLeagueIds.filter((id) => available(id) > 0);
      if (eligible.length === 0) break;
      for (const leagueId of eligible) {
        if (remaining === 0) break;
        slotTable[leagueId][tier] += 1;
        remaining -= 1;
      }
    }
  }

  // Give leagues without C1/C2 access their first continental entry before extras.
  const c3Priority = [
    ...rankedLeagueIds.filter((id) => slotTable[id].c1 + slotTable[id].c2 === 0),
    ...rankedLeagueIds.filter((id) => slotTable[id].c1 + slotTable[id].c2 > 0),
  ];
  let remainingC3 = config.clubCount + config.qualifyingTies.c3;
  for (const leagueId of c3Priority) {
    if (remainingC3 === 0) break;
    if (available(leagueId) <= 0) continue;
    slotTable[leagueId].c3 += 1;
    remainingC3 -= 1;
  }
  while (remainingC3 > 0) {
    const eligible = rankedLeagueIds.filter((id) => available(id) > 0);
    if (eligible.length === 0) break;
    for (const leagueId of eligible) {
      if (remainingC3 === 0) break;
      slotTable[leagueId].c3 += 1;
      remainingC3 -= 1;
    }
  }

  // Match the ordered entry pools consumed by splitConfederationQualification:
  // C2 entrants can start in C1 qualifying, and C3 entrants in C2 qualifying.
  const n = config.clubCount;
  const q1 = config.qualifyingTies.c1;
  const q2 = config.qualifyingTies.c2;
  const q3 = config.qualifyingTies.c3;
  const allocations = new Map<CompetitionId, LeagueSlotAllocation>();
  for (const leagueId of rankedLeagueIds) {
    allocations.set(leagueId, {
      c1Direct: 0, c1Qual: 0, c2Direct: 0, c2Qual: 0, c3Direct: 0, c3Qual: 0,
    });
  }
  const pool = (tier: 'c1' | 'c2' | 'c3') => rankedLeagueIds.flatMap(
    (leagueId) => Array<CompetitionId>(slotTable[leagueId][tier]).fill(leagueId),
  );
  const add = (leagueIds: CompetitionId[], key: keyof LeagueSlotAllocation) => {
    for (const leagueId of leagueIds) allocations.get(leagueId)![key] += 1;
  };
  const c1 = pool('c1');
  const c2 = pool('c2');
  const c3 = pool('c3');
  add(c1.slice(0, n - q1), 'c1Direct');
  add([...c1.slice(n - q1), ...c2.slice(0, q1)], 'c1Qual');
  add(c2.slice(q1, n - q2), 'c2Direct');
  add([...c2.slice(n - q2), ...c3.slice(0, q2)], 'c2Qual');
  add(c3.slice(q2, n - q3), 'c3Direct');
  add(c3.slice(n - q3), 'c3Qual');

  return { slotTable, allocations };
}

export function computeConfederationCoefficientTable(
  config: ConfederationPyramidConfig,
  input: {
    countries: Record<CountryId, Country>;
    competitions: Record<CompetitionId, Competition>;
    clubs: Record<ClubId, Club>;
    seasons: Season[];
    currentYear: number;
  },
): LeagueCoefficientRow[] {
  const countrySet = new Set(config.countries);
  const domesticLeagues = Object.values(input.competitions).filter(
    (comp) =>
      comp.type === 'league'
      && comp.tier === 1
      && comp.countryId !== null
      && countrySet.has(comp.countryId)
      && !SANCTIONED_COUNTRIES.has(comp.countryId)
      && comp.teamCount > 0
      && !comp.createdSeasonId
      && !comp.id.startsWith('competition:custom:'),
  );

  const clubsByLeague = new Map<CompetitionId, Club[]>();
  const clubToLeague = new Map<ClubId, CompetitionId>();
  for (const club of Object.values(input.clubs)) {
    const list = clubsByLeague.get(club.competitionId);
    if (list) list.push(club);
    else clubsByLeague.set(club.competitionId, [club]);
    clubToLeague.set(club.id, club.competitionId);
  }

  const seasonByYear = new Map<number, Season>();
  for (const season of input.seasons) {
    seasonByYear.set(season.year, season);
  }

  const years = Array.from(
    { length: WINDOW_SEASONS },
    (_, offset) => input.currentYear - (WINDOW_SEASONS - 1) + offset,
  );

  const earnedByYear = new Map<number, Map<CompetitionId, number>>();
  for (const year of years) {
    const season = seasonByYear.get(year);
    if (season) {
      const historicalLeagues = new Map(clubToLeague);
      for (const [competitionId, clubIds] of Object.entries(season.competitionClubs)) {
        if (input.competitions[competitionId]?.type !== 'league') continue;
        for (const clubId of clubIds) historicalLeagues.set(clubId, competitionId);
      }
      earnedByYear.set(year, computeSeasonEarnedPoints(season, config, historicalLeagues));
    }
  }

  const rawRows = domesticLeagues.map((comp) => {
    const country = comp.countryId ? input.countries[comp.countryId] : undefined;
    const baseline = baselineSeasonPoints(country, clubsByLeague.get(comp.id) ?? []);
    const seasonPoints: SeasonCoefficientEntry[] = years.map((year) => {
      const earnedMap = earnedByYear.get(year);
      if (earnedMap) {
        return { year, points: earnedMap.get(comp.id) ?? 0 };
      }
      return { year, points: baseline };
    });
    const totalPoints = seasonPoints.reduce((sum, entry) => sum + entry.points, 0);
    return {
      competition: comp,
      country,
      seasonPoints,
      totalPoints,
    };
  });

  rawRows.sort(
    (a, b) =>
      b.totalPoints - a.totalPoints
      || (b.country?.strength ?? 0) - (a.country?.strength ?? 0)
      || a.competition.name.localeCompare(b.competition.name),
  );

  const rankedIds = rawRows.map((row) => row.competition.id);
  const { allocations } = buildRankedSlotTable(config, rankedIds, new Map(
    rankedIds.map((id) => [id, (clubsByLeague.get(id) ?? []).filter((club) => club.tier === 1).length]),
  ));

  return rawRows.map((row, index) => ({
    rank: index + 1,
    competitionId: row.competition.id,
    competitionName: row.competition.name,
    countryId: row.competition.countryId!,
    confederation: config.confederation,
    seasonPoints: row.seasonPoints,
    totalPoints: row.totalPoints,
    slots: allocations.get(row.competition.id) ?? {
      c1Direct: 0,
      c1Qual: 0,
      c2Direct: 0,
      c2Qual: 0,
      c3Direct: 0,
      c3Qual: 0,
    },
  }));
}

export function computeAllConfederationRankings(
  game: GameState,
): Record<Confederation, LeagueCoefficientRow[]> {
  const currentSeasonObj = game.seasons.find((s) => s.id === game.currentSeasonId)
    ?? game.seasons[game.seasons.length - 1];
  const currentYear = currentSeasonObj?.year ?? 2022;

  const result = {} as Record<Confederation, LeagueCoefficientRow[]>;
  for (const config of CONFEDERATION_PYRAMIDS) {
    result[config.confederation] = computeConfederationCoefficientTable(config, {
      countries: game.countries,
      competitions: game.competitions,
      clubs: game.clubs,
      seasons: game.seasons,
      currentYear,
    });
  }
  return result;
}
