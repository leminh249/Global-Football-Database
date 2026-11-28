import { SANCTIONED_COUNTRIES, SEASON_WEEKS } from '../../domain/constants';
import type { ClubId, Competition, Confederation, Fixture, FixtureStage, GameState, Season } from '../../domain/types';
import { getMatchWinner } from '../match/knockout';
import type { Rng } from '../rng';
import { createStandings, sortStandings } from '../season/standings';
import { getOffseasonDate } from './calendar';
import { CONFEDERATION_PYRAMIDS } from './continental';
import { generateRoundRobin } from './roundRobin';
import { buildWorldCup32Bracket } from '../international/knockoutBracket';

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

const SLOTS: Record<Confederation, number> = {
  UEFA: 12, CONMEBOL: 6, AFC: 4, CAF: 4, CONCACAF: 4, OFC: 1,
};

export function registerClubWorldCup(state: GameState): void {
  state.competitions[CLUB_WORLD_CUP] ??= { ...CLUB_WORLD_CUP_COMPETITION };
  state.competitions[CLUB_WORLD_CUP].logo ||= CLUB_WORLD_CUP_COMPETITION.logo;
}

function participantsFor(state: GameState, season: Season): { clubs: ClubId[]; host: ClubId } | null {
  const eligible = Object.values(state.clubs)
    .filter(c => !SANCTIONED_COUNTRIES.has(c.countryId))
    .sort((a, b) => b.reputation - a.reputation || a.id.localeCompare(b.id));
  // Future host nations are a simulation choice; only the 2025 USA host is historical.
  const hostCountries = [...new Set(eligible.map(c => c.countryId))].sort();
  const hostCountry = (season.year + 1 === 2025 && hostCountries.includes('country:usa'))
    ? 'country:usa'
    : hostCountries[Math.floor((season.year + 1 - 2025) / 4) % hostCountries.length];
  const domesticChampion = Object.values(state.competitions)
    .filter(c => c.type === 'league' && c.tier === 1 && c.countryId === hostCountry)
    .flatMap(c => sortStandings(season.standings[c.id] ?? []).slice(0, 1).map(r => r.clubId))[0];
  const host = domesticChampion ?? eligible.find(c => c.countryId === hostCountry)?.id;
  if (!host) return null;

  const clubs: ClubId[] = [];
  const history = state.seasons.filter(s => s.year >= season.year - 3 && s.year <= season.year);
  for (const [conf, quota] of Object.entries(SLOTS) as Array<[Confederation, number]>) {
    const competitionId = CONFEDERATION_PYRAMIDS.find(p => p.confederation === conf)!.c1;
    const pool = eligible.filter(c => state.countries[c.countryId]?.confederation === conf && c.id !== host);
    const poolIds = new Set(pool.map(c => c.id));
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
    const selected = ranked.filter(c => champions.has(c.id)).slice(0, quota);
    for (const c of ranked) {
      if (selected.length === quota) break;
      if (selected.some(s => s.id === c.id)) continue;
      if (selected.filter(s => s.countryId === c.countryId).length >= 2) continue;
      selected.push(c);
    }
    if (selected.length < quota) return null;
    clubs.push(...selected.map(c => c.id));
  }
  return { clubs: [...clubs, host], host };
}

function fixture(season: Season, home: ClubId, away: ClubId, stage: FixtureStage, round: number, offWeek: number, host: ClubId): Fixture {
  return {
    id: `fixture:${season.id}:${CLUB_WORLD_CUP}:${stage}:${round}:${home}:${away}`,
    seasonId: season.id, competitionId: CLUB_WORLD_CUP,
    homeClubId: home, awayClubId: away,
    week: SEASON_WEEKS + offWeek, round,
    date: getOffseasonDate(season.year, offWeek),
    stage, leg: null, status: 'scheduled', homeScore: null, awayScore: null, matchId: null,
    isNeutralVenue: true, venueHostId: host,
  };
}

export function initializeClubWorldCup(state: GameState, season: Season, rng: Rng): void {
  const year = season.year + 1;
  if (year < 2025 || (year - 2025) % 4 !== 0 || season.competitionClubs[CLUB_WORLD_CUP]?.length) return;
  const selected = participantsFor(state, season);
  if (!selected) return;
  registerClubWorldCup(state);
  const { clubs, host } = selected;
  const ranked = [...clubs].sort((a, b) => state.clubs[b].reputation - state.clubs[a].reputation || a.localeCompare(b));
  const pots = Array.from({ length: 4 }, (_, i) => rng.shuffle(ranked.slice(i * 8, i * 8 + 8)));
  const groups = Array.from({ length: 8 }, () => [] as ClubId[]);
  const conf = (id: ClubId) => state.countries[state.clubs[id].countryId]?.confederation;
  // Place the most constrained clubs first, preserving one club per seeding pot.
  const draw = (potIndex: number): boolean => {
    if (potIndex === 4) return true;
    const remaining = [...pots[potIndex]].sort((a, b) => Number(conf(a) === 'UEFA') - Number(conf(b) === 'UEFA'));
    const place = (index: number, used: Set<number>): boolean => {
      if (index === remaining.length) return draw(potIndex + 1);
      const id = remaining[index];
      for (const g of rng.shuffle([0, 1, 2, 3, 4, 5, 6, 7])) {
        if (used.has(g) || groups[g].some(c => state.clubs[c].countryId === state.clubs[id].countryId)) continue;
        if (groups[g].filter(c => conf(c) === conf(id)).length >= (conf(id) === 'UEFA' ? 2 : 1)) continue;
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
  if (!draw(0)) return;
  season.competitionClubs[CLUB_WORLD_CUP] = clubs;
  season.continentalStages[CLUB_WORLD_CUP] = 'group_stage';
  season.standings[CLUB_WORLD_CUP] = [];
  season.tournamentHosts ??= {};
  season.tournamentHosts[CLUB_WORLD_CUP] = [host];
  season.tournamentDraws ??= {};
  season.tournamentDraws[CLUB_WORLD_CUP] = { hosts: [host], pots, groups: Object.fromEntries(groups.map((members, i) => [String.fromCharCode(65 + i), members])) };
  for (const [index, members] of groups.entries()) {
    const group = String.fromCharCode(65 + index);
    season.standings[CLUB_WORLD_CUP].push(...createStandings(CLUB_WORLD_CUP, members).map(r => ({ ...r, group })));
    for (const [r, pairs] of generateRoundRobin(members, rng).slice(0, 3).entries()) {
      for (const pair of pairs) {
        season.fixtures.push({ ...fixture(season, pair.homeClubId, pair.awayClubId, 'group_stage', r + 1, r + 1, host), group,
          venueStadium: state.clubs[host].stadium, venueCity: state.clubs[host].city });
      }
    }
  }
}

export function advanceClubWorldCup(state: GameState, season: Season, completedOffWeek: number): void {
  const stage = season.continentalStages[CLUB_WORLD_CUP];
  if (!stage || stage === 'complete') return;
  const played = season.fixtures.filter(f => f.competitionId === CLUB_WORLD_CUP && f.stage === stage);
  if (!played.length || played.some(f => f.status !== 'completed')) return;
  if (stage === 'final') {
    season.continentalStages[CLUB_WORLD_CUP] = 'complete';
    return;
  }
  let pairs: Array<[ClubId, ClubId]>;
  let nextStage: FixtureStage;
  if (stage === 'group_stage') {
    const groups = [...'ABCDEFGH'].map(group => sortStandings(season.standings[CLUB_WORLD_CUP].filter(r => r.group === group)));
    pairs = buildWorldCup32Bracket(groups);
    nextStage = 'round_of_16';
  } else {
    const winners = played.map(f => f.matchId ? getMatchWinner(season.matches[f.matchId]) : null);
    if (winners.some(id => !id)) return;
    pairs = [];
    for (let i = 0; i < winners.length; i += 2) pairs.push([winners[i]!, winners[i + 1]!]);
    nextStage = stage === 'round_of_16' ? 'quarter_final' : stage === 'quarter_final' ? 'semi_final' : 'final';
  }
  const host = season.tournamentHosts![CLUB_WORLD_CUP][0];
  pairs.forEach(([home, away], i) => season.fixtures.push({
    ...fixture(season, home, away, nextStage, i + 1, completedOffWeek + 1, host),
    venueStadium: state.clubs[host]?.stadium, venueCity: state.clubs[host]?.city,
  }));
  season.continentalStages[CLUB_WORLD_CUP] = nextStage;
}
