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
import { getMatchWinner } from '../match/knockout';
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
  const raw = strength * 16 + Math.max(0, avgRep - 40) * 1.45 + rankFactor * 0.5;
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

  const fixtureByMatchId = new Map<string, Season['fixtures'][number]>();
  for (const fixture of season.fixtures) {
    if (fixture.matchId) fixtureByMatchId.set(fixture.matchId, fixture);
  }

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

    for (const match of Object.values(season.matches)) {
      if (match.competitionId !== compId) continue;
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
): {
  slotTable: Record<CompetitionId, { c1: number; c2: number }>;
  allocations: Map<CompetitionId, LeagueSlotAllocation>;
} {
  // Extract the confederation's configured slot packages sorted descending by size
  const configuredPackages = Object.values(config.slots)
    .sort((a, b) => b.c1 - a.c1 || b.c2 - a.c2);

  const slotTable: Record<CompetitionId, { c1: number; c2: number }> = {};
  let totalC1 = 0;
  let totalC2 = 0;

  rankedLeagueIds.forEach((leagueId, index) => {
    const pkg = configuredPackages[index] ?? { c1: 0, c2: 0 };
    slotTable[leagueId] = { c1: pkg.c1, c2: pkg.c2 };
    totalC1 += pkg.c1;
    totalC2 += pkg.c2;
  });

  // Ensure sum matches config.clubCount if some leagues are missing/inactive
  let idx = 0;
  while (totalC1 < config.clubCount && rankedLeagueIds.length > 0) {
    const leagueId = rankedLeagueIds[idx % rankedLeagueIds.length];
    slotTable[leagueId].c1 += 1;
    totalC1 += 1;
    idx += 1;
  }
  idx = 0;
  while (totalC2 < config.clubCount && rankedLeagueIds.length > 0) {
    const leagueId = rankedLeagueIds[idx % rankedLeagueIds.length];
    slotTable[leagueId].c2 += 1;
    totalC2 += 1;
    idx += 1;
  }

  // Compute Direct vs Qualifying breakdown per league in rank order
  const n = config.clubCount;
  const q1 = config.qualifyingTies.c1;
  const q2 = config.qualifyingTies.c2;
  const q3 = config.qualifyingTies.c3;
  let remC1Direct = Math.max(0, n - q1);
  let remC2Direct = Math.max(0, n - q1 - q2);
  let remC3Total = n + q3;
  let remC3Direct = Math.max(0, n - q2 - q3);

  const allocations = new Map<CompetitionId, LeagueSlotAllocation>();
  for (const leagueId of rankedLeagueIds) {
    const { c1, c2 } = slotTable[leagueId];
    const c1Direct = Math.min(c1, remC1Direct);
    const c1Qual = c1 - c1Direct;
    remC1Direct -= c1Direct;

    const c2Direct = Math.min(c2, remC2Direct);
    const c2Qual = c2 - c2Direct;
    remC2Direct -= c2Direct;

    const c3Total = remC3Total > 0 ? Math.min(remC3Total, Math.max(1, Math.min(2, c1 || 1))) : 0;
    remC3Total -= c3Total;
    const c3Direct = Math.min(c3Total, remC3Direct);
    const c3Qual = c3Total - c3Direct;
    remC3Direct -= c3Direct;

    allocations.set(leagueId, {
      c1Direct,
      c1Qual,
      c2Direct,
      c2Qual,
      c3Direct,
      c3Qual,
    });
  }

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
      && comp.teamCount > 0,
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
    if (season && Object.keys(season.matches).length > 0) {
      earnedByYear.set(year, computeSeasonEarnedPoints(season, config, clubToLeague));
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
  const { allocations } = buildRankedSlotTable(config, rankedIds);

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
  const currentYear = currentSeasonObj?.year ?? 2025;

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
