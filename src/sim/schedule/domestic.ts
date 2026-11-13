import { SEASON_WEEKS } from '../../domain/constants';
import type { ClubId, Competition, CompetitionId, Fixture, SeasonId } from '../../domain/types';
import type { Rng } from '../rng';
import { getMidweekWeeks, getWeekDate, type DomesticSlot } from './calendar';
import { generateRoundRobin } from './roundRobin';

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
  if (!Number.isInteger(roundCount) || roundCount < 0 || roundCount > SEASON_WEEKS * 2) {
    throw new Error(`${competitionId} cannot schedule ${roundCount} rounds within ${SEASON_WEEKS} weeks`);
  }

  const weekendSlots: Array<Omit<Slot, 'date'>> = [];
  for (let week = 1; week <= SEASON_WEEKS; week += 1) {
    weekendSlots.push({ week, slot: 'weekend' });
  }

  if (roundCount <= SEASON_WEEKS) {
    return weekendSlots.slice(0, roundCount).map((slot) => ({
      ...slot,
      date: getWeekDate(seasonYear, slot.week, slot.slot),
    }));
  }

  const midweekCount = roundCount - SEASON_WEEKS;
  const chosenMidweekWeeks: number[] = [];
  const used = new Set<number>();

  for (const week of getMidweekWeeks(competitionId)) {
    if (chosenMidweekWeeks.length >= midweekCount) break;
    if (week >= 1 && week <= SEASON_WEEKS && !used.has(week)) {
      chosenMidweekWeeks.push(week);
      used.add(week);
    }
  }

  for (let week = 1; week <= SEASON_WEEKS && chosenMidweekWeeks.length < midweekCount; week += 1) {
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
