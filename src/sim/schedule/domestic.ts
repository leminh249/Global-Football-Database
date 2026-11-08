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
  const slots: Array<Omit<Slot, 'date'>> = [];
  for (let week = 1; week <= SEASON_WEEKS; week += 1) slots.push({ week, slot: 'weekend' });
  for (const week of getMidweekWeeks(competitionId)) slots.push({ week, slot: 'midweek' });
  slots.sort((a, b) => a.week - b.week || (a.slot === 'midweek' ? -1 : 1));
  const selected = roundCount <= SEASON_WEEKS && getMidweekWeeks(competitionId).length === 0
    ? slots.slice(0, roundCount)
    : slots;
  if (selected.length !== roundCount) {
    throw new Error(`${competitionId} has ${selected.length} slots for ${roundCount} rounds`);
  }
  return selected.map((slot) => ({ ...slot, date: getWeekDate(seasonYear, slot.week, slot.slot) }));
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
