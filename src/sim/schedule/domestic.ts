import { INTERNATIONAL_BREAK_WEEKS, SEASON_WEEKS } from '../../domain/constants';
import type { ClubId, Competition, CompetitionId, Fixture, SeasonId } from '../../domain/types';
import type { Rng } from '../rng';
import { getMidweekWeeks, getWeekDate, type DomesticSlot } from './calendar';
import { generateRoundRobin } from './roundRobin';

const BREAK_WEEK_SET = new Set<number>(INTERNATIONAL_BREAK_WEEKS);
// Weeks that host continental club midweek rounds (qualification, league phase, knockout)
const CONTINENTAL_MIDWEEK_SET = new Set<number>([
  1, 3, 5, 7, 9, 11, 13, 15, 17, 21, 22, 23, 24, 27, 28, 29, 30, 33,
]);
// League-phase matchdays (see continental.ts LEAGUE_PHASE_WEEKS) land on
// Mon/Tue/Wed, so a Wednesday domestic round in those weeks collides with
// continental fixtures for the same clubs.
const LEAGUE_PHASE_WEEK_SET = new Set<number>([3, 5, 7, 9, 11, 13, 15, 17]);
// Weeks that host domestic cup midweek rounds
const DOMESTIC_CUP_MIDWEEK_SET = new Set<number>([2, 6, 10, 24, 28, 32]);

export interface DomesticScheduleInput {
  competition: Competition;
  clubIds: ClubId[];
  seasonId: SeasonId;
  seasonYear: number;
  rng: Rng;
}

interface Slot {
  week: number;
  slot: DomesticSlot;
  date: string;
}

export function buildDomesticSlots(competitionId: CompetitionId, seasonYear: number, roundCount: number): Slot[] {
  const nonBreakWeeks: number[] = [];
  for (let week = 1; week <= SEASON_WEEKS; week += 1) {
    if (!BREAK_WEEK_SET.has(week)) nonBreakWeeks.push(week);
  }

  if (!Number.isInteger(roundCount) || roundCount < 0 || roundCount > nonBreakWeeks.length * 2) {
    throw new Error(`${competitionId} cannot schedule ${roundCount} rounds within ${nonBreakWeeks.length} club weeks`);
  }

  const weekendSlots: Array<Omit<Slot, 'date'>> = nonBreakWeeks.map((week) => ({
    week,
    slot: 'weekend' as const,
  }));

  if (roundCount <= nonBreakWeeks.length) {
    return weekendSlots.slice(0, roundCount).map((slot) => ({
      ...slot,
      date: getWeekDate(seasonYear, slot.week, slot.slot),
    }));
  }

  const midweekCount = roundCount - nonBreakWeeks.length;
  const chosenMidweekWeeks: number[] = [];
  const used = new Set<number>();

  for (const week of getMidweekWeeks(competitionId)) {
    if (chosenMidweekWeeks.length >= midweekCount) break;
    if (
      week >= 1
      && week <= SEASON_WEEKS
      && !BREAK_WEEK_SET.has(week)
      && !CONTINENTAL_MIDWEEK_SET.has(week)
      && !DOMESTIC_CUP_MIDWEEK_SET.has(week)
      && !used.has(week)
    ) {
      chosenMidweekWeeks.push(week);
      used.add(week);
    }
  }

  // Pass 1: completely free midweeks (neither continental nor domestic cup)
  for (const week of nonBreakWeeks) {
    if (chosenMidweekWeeks.length >= midweekCount) break;
    if (!CONTINENTAL_MIDWEEK_SET.has(week) && !DOMESTIC_CUP_MIDWEEK_SET.has(week) && !used.has(week)) {
      chosenMidweekWeeks.push(week);
      used.add(week);
    }
  }

  // Pass 2: avoid domestic cup and continental league-phase weeks
  for (const week of nonBreakWeeks) {
    if (chosenMidweekWeeks.length >= midweekCount) break;
    if (!DOMESTIC_CUP_MIDWEEK_SET.has(week) && !LEAGUE_PHASE_WEEK_SET.has(week) && !used.has(week)) {
      chosenMidweekWeeks.push(week);
      used.add(week);
    }
  }

  // Pass 3: any non-cup week (continental weeks included; leagues whose
  // clubs do not play continental cups are unaffected by the overlap)
  for (const week of nonBreakWeeks) {
    if (chosenMidweekWeeks.length >= midweekCount) break;
    if (!DOMESTIC_CUP_MIDWEEK_SET.has(week) && !used.has(week)) {
      chosenMidweekWeeks.push(week);
      used.add(week);
    }
  }

  // Pass 4: any remaining non-break week
  for (const week of nonBreakWeeks) {
    if (chosenMidweekWeeks.length >= midweekCount) break;
    if (!used.has(week)) {
      chosenMidweekWeeks.push(week);
      used.add(week);
    }
  }

  const slots: Array<Omit<Slot, 'date'>> = [
    ...weekendSlots,
    ...chosenMidweekWeeks.map((week) => ({ week, slot: 'midweek' as const })),
  ];
  slots.sort((a, b) => a.week - b.week || (a.slot === 'midweek' ? -1 : 1));

  return slots.slice(0, roundCount).map((slot) => ({
    ...slot,
    date: getWeekDate(seasonYear, slot.week, slot.slot),
  }));
}

export function generateDomesticFixtures(input: DomesticScheduleInput): Fixture[] {
  if (input.clubIds.length !== input.competition.teamCount) {
    throw new Error(`${input.competition.id} expects ${input.competition.teamCount} clubs, got ${input.clubIds.length}`);
  }
  const rounds = generateRoundRobin(input.clubIds, input.rng);
  const slots = buildDomesticSlots(input.competition.id, input.seasonYear, rounds.length);

  return rounds.flatMap((pairs, index) => {
    const slot = slots[index];
    return pairs.map((pair) => ({
      id: `fixture:${input.seasonId}:${input.competition.id}:${index + 1}:${pair.homeClubId}:${pair.awayClubId}`,
      seasonId: input.seasonId,
      competitionId: input.competition.id,
      week: slot.week,
      round: index + 1,
      date: slot.date,
      homeClubId: pair.homeClubId,
      awayClubId: pair.awayClubId,
      status: 'scheduled' as const,
      homeScore: null,
      awayScore: null,
      matchId: null,
      stage: null,
      leg: null,
    }));
  });
}
