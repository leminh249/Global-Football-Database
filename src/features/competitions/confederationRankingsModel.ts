import type { Competition, CompetitionId, Confederation } from '../../domain/types';
import type { LeagueCoefficientRow, LeagueSlotAllocation } from '../../sim/schedule/coefficients';
import { CONFEDERATION_PYRAMIDS } from '../../sim/schedule/continental';

export type ContinentalTierKey = 'c1' | 'c2' | 'c3';

export interface ConfederationTierMeta {
  tier: ContinentalTierKey;
  code: 'C1' | 'C2' | 'C3';
  competitionId: CompetitionId | null;
  name: string;
  shortName: string;
  competition: Competition | null;
  clubCount: number;
  qualifyingTies: number;
}

export interface SlotTotals {
  c1Direct: number;
  c1Qual: number;
  c2Direct: number;
  c2Qual: number;
  c3Direct: number;
  c3Qual: number;
  total: number;
}

export function getConfederationTierMeta(
  confederation: Confederation,
  competitions: Record<CompetitionId, Competition>,
): ConfederationTierMeta[] {
  const config = CONFEDERATION_PYRAMIDS.find((pyramid) => pyramid.confederation === confederation);
  const clubCount = config?.clubCount ?? 0;

  const entries: Array<{
    tier: ContinentalTierKey;
    code: 'C1' | 'C2' | 'C3';
    compId: CompetitionId | undefined;
    qualifyingTies: number;
  }> = [
    { tier: 'c1', code: 'C1', compId: config?.c1, qualifyingTies: config?.qualifyingTies.c1 ?? 0 },
    { tier: 'c2', code: 'C2', compId: config?.c2, qualifyingTies: config?.qualifyingTies.c2 ?? 0 },
    { tier: 'c3', code: 'C3', compId: config?.c3, qualifyingTies: config?.qualifyingTies.c3 ?? 0 },
  ];

  return entries.map(({ tier, code, compId, qualifyingTies }) => {
    const competition = compId ? (competitions[compId] ?? null) : null;
    return {
      tier,
      code,
      competitionId: competition ? competition.id : null,
      name: competition ? competition.name : code,
      shortName: competition ? (competition.shortName || competition.name) : code,
      competition,
      clubCount,
      qualifyingTies,
    };
  });
}

export function getRowSlotTotal(slots: LeagueSlotAllocation): number {
  return (
    slots.c1Direct
    + slots.c1Qual
    + slots.c2Direct
    + slots.c2Qual
    + slots.c3Direct
    + slots.c3Qual
  );
}

export function computeSlotTotals(rows: readonly LeagueCoefficientRow[]): SlotTotals {
  const totals: SlotTotals = {
    c1Direct: 0,
    c1Qual: 0,
    c2Direct: 0,
    c2Qual: 0,
    c3Direct: 0,
    c3Qual: 0,
    total: 0,
  };

  for (const row of rows) {
    totals.c1Direct += row.slots.c1Direct;
    totals.c1Qual += row.slots.c1Qual;
    totals.c2Direct += row.slots.c2Direct;
    totals.c2Qual += row.slots.c2Qual;
    totals.c3Direct += row.slots.c3Direct;
    totals.c3Qual += row.slots.c3Qual;
    totals.total += getRowSlotTotal(row.slots);
  }

  return totals;
}
