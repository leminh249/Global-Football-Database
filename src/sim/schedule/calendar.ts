export type DomesticSlot = 'weekend' | 'midweek';

const DAY_MS = 86_400_000;

function iso(utcMs: number): string {
  return new Date(utcMs).toISOString().slice(0, 10);
}

function seasonSaturday(seasonYear: number, week: number): number {
  if (!Number.isInteger(week) || week < 1 || week > 42) throw new Error(`Invalid week: ${week}`);
  // Anchor on the Saturday of the week containing 9 August. In 2025 that is
  // 9 August itself; in later years 9 August can fall on another weekday.
  const augustNinth = Date.UTC(seasonYear, 7, 9);
  const weekday = new Date(augustNinth).getUTCDay();
  const daysSinceSaturday = (weekday + 1) % 7;
  return augustNinth - daysSinceSaturday * DAY_MS + (week - 1) * 7 * DAY_MS;
}

export function getWeekDate(seasonYear: number, week: number, slot: DomesticSlot): string {
  return iso(seasonSaturday(seasonYear, week) + (slot === 'midweek' ? -3 : 0) * DAY_MS);
}

export function getEuropeanDate(seasonYear: number, week: number, day: 'mon' | 'tue' | 'wed'): string {
  const offsetDays = day === 'mon' ? -5 : day === 'tue' ? -4 : -3;
  return iso(seasonSaturday(seasonYear, week) + offsetDays * DAY_MS);
}

export function getInternationalBreakDate(seasonYear: number, week: number, matchday: 1 | 2): string {
  // Matchday 1 on Thursday (-2 days before Saturday), Matchday 2 on Sunday (+1 day after Saturday)
  const offsetDays = matchday === 1 ? -2 : 1;
  return iso(seasonSaturday(seasonYear, week) + offsetDays * DAY_MS);
}

export function getOffseasonDate(seasonYear: number, offseasonWeek: number, matchday: 1 | 2 = 1): string {
  const juneTenth = Date.UTC(seasonYear + 1, 5, 10);
  const dayOffset = (Math.max(1, offseasonWeek) - 1) * 7 + (matchday === 2 ? 3 : 0);
  return iso(juneTenth + dayOffset * DAY_MS);
}

const MIDWEEK_WEEKS: Record<string, number[]> = {
  'competition:eng-premier-league': [4, 8, 12, 16],
  'competition:esp-la-liga': [4, 8, 12, 16],
  'competition:ita-serie-a': [4, 8, 12, 16],
  'competition:bra-serie-a': [4, 8, 12, 16],
  'competition:arg-primera-division': [4, 8, 12, 16],
  'competition:ger-bundesliga': [],
  'competition:fra-ligue-1': [],
  'competition:eng-championship': [3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25],
  'competition:esp-laliga-hypermotion': [4, 7, 10, 13, 16, 19, 22, 25],
  'competition:ita-serie-b': [5, 9, 13, 17],
  'competition:ger-2-bundesliga': [],
  'competition:fra-ligue-2': [],
};

export function getMidweekWeeks(competitionId: string): number[] {
  return [...(MIDWEEK_WEEKS[competitionId] ?? [])];
}
