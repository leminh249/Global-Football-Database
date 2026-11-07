import { getAge } from '../domain/format';
import type { Season } from '../domain/types';
import { getWeekDate } from '../sim/schedule/calendar';

export function getSeasonStartDate(season: Season): string {
  return getWeekDate(season.year, 1, 'weekend');
}

export function getAgeInSeason(birthDate: string, season: Season): number {
  return getAge(birthDate, getSeasonStartDate(season));
}
