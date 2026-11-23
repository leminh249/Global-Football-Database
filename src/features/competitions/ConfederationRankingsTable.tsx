import { useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { CompetitionLogo, Flag } from '../../components/domain';
import { Card } from '../../components/ui';
import { cn, formatSeasonLabel } from '../../domain/format';
import type { Confederation, GameState } from '../../domain/types';
import { computeAllConfederationRankings } from '../../sim/schedule/coefficients';
import {
  computeSlotTotals,
  getConfederationTierMeta,
  getRowSlotTotal,
  type ContinentalTierKey,
} from './confederationRankingsModel';

const CONFEDERATIONS: Confederation[] = ['UEFA', 'CONMEBOL', 'CONCACAF', 'AFC', 'CAF', 'OFC'];

const TIER_STYLES: Record<
  ContinentalTierKey,
  {
    headerText: string;
    tagBadge: string;
    lpPill: string;
    qpPill: string;
    footText: string;
  }
> = {
  c1: {
    headerText: 'text-rose-200',
    tagBadge: 'border-rose-400/30 bg-rose-500/15 text-rose-200',
    lpPill: 'border-rose-400/35 bg-rose-500/20 text-rose-100',
    qpPill: 'border-rose-400/20 bg-rose-500/10 text-rose-200/90',
    footText: 'text-rose-200',
  },
  c2: {
    headerText: 'text-amber-200',
    tagBadge: 'border-amber-400/30 bg-amber-500/15 text-amber-200',
    lpPill: 'border-amber-400/35 bg-amber-500/20 text-amber-100',
    qpPill: 'border-amber-400/20 bg-amber-500/10 text-amber-200/90',
    footText: 'text-amber-200',
  },
  c3: {
    headerText: 'text-sky-200',
    tagBadge: 'border-sky-400/30 bg-sky-500/15 text-sky-200',
    lpPill: 'border-sky-400/35 bg-sky-500/20 text-sky-100',
    qpPill: 'border-sky-400/20 bg-sky-500/10 text-sky-200/90',
    footText: 'text-sky-200',
  },
};

function SlotCell({
  value,
  tier,
  phase,
  borderLeft,
}: {
  value: number;
  tier: ContinentalTierKey;
  phase: 'lp' | 'qp';
  borderLeft?: boolean;
}) {
  const styles = TIER_STYLES[tier];
  return (
    <td
      className={cn(
        'px-1.5 py-2.5 text-center',
        borderLeft && 'border-l border-[var(--border)]/50',
      )}
    >
      {value === 0 ? (
        <span className="text-xs tabular-nums text-[var(--muted)]/80">
          <span aria-hidden="true">—</span>
          <span className="sr-only">0</span>
        </span>
      ) : (
        <span
          className={cn(
            'inline-flex min-w-7 items-center justify-center rounded border px-1.5 py-0.5 text-xs tabular-nums',
            phase === 'lp' ? cn('font-semibold', styles.lpPill) : cn('font-medium', styles.qpPill),
          )}
        >
          {value}
        </span>
      )}
    </td>
  );
}

export function ConfederationRankingsTable({ game }: { game: GameState }) {
  const [selectedConf, setSelectedConf] = useState<Confederation>('UEFA');
  const baseId = useId();
  const tabRefs = useRef<Partial<Record<Confederation, HTMLButtonElement | null>>>({});
  const rankingsByConf = useMemo(() => computeAllConfederationRankings(game), [game]);
  const rows = useMemo(
    () => rankingsByConf[selectedConf] ?? [],
    [rankingsByConf, selectedConf],
  );
  const years = rows[0]?.seasonPoints.map((entry) => entry.year) ?? [];
  const currentYear = game.seasons.find((season) => season.id === game.currentSeasonId)?.year
    ?? game.seasons.at(-1)?.year ?? 2025;

  const tierMeta = useMemo(
    () => getConfederationTierMeta(selectedConf, game.competitions),
    [selectedConf, game.competitions],
  );
  const totals = useMemo(() => computeSlotTotals(rows), [rows]);

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % CONFEDERATIONS.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + CONFEDERATIONS.length) % CONFEDERATIONS.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = CONFEDERATIONS.length - 1;

    if (nextIndex !== null) {
      event.preventDefault();
      const nextConf = CONFEDERATIONS[nextIndex];
      setSelectedConf(nextConf);
      tabRefs.current[nextConf]?.focus();
    }
  };

  return (
    <Card title="Confederation league rankings">
      <p className="mb-4 text-xs leading-5 text-[var(--muted)]">
        Projected entries for {formatSeasonLabel(currentYear + 1)}. Slots are confirmed at the end of this season using the 5-year coefficient total.
        {' '}LP = direct League Phase entry; QP = Qualification Phase entry.
      </p>

      <div
        className="mb-4 flex flex-wrap items-center gap-1.5"
        role="tablist"
        aria-label="Confederation rankings"
      >
        {CONFEDERATIONS.map((conf, index) => {
          const active = conf === selectedConf;
          return (
            <button
              key={conf}
              ref={(el) => {
                tabRefs.current[conf] = el;
              }}
              id={`${baseId}-tab-${conf}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`${baseId}-panel-${conf}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setSelectedConf(conf)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
              className={cn(
                'rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
                active
                  ? 'border-[var(--accent)]/40 bg-[var(--accent)]/15 text-[var(--accent)]'
                  : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)] hover:text-[var(--text)]',
              )}
            >
              {conf}
            </button>
          );
        })}
      </div>

      <div
        id={`${baseId}-panel-${selectedConf}`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${selectedConf}`}
      >

      <div className="mb-5 grid grid-cols-1 divide-y divide-[var(--border)]/60 rounded-lg border border-[var(--border)]/80 bg-[var(--surface-2)]/40 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {tierMeta.map((meta) => {
          const styles = TIER_STYLES[meta.tier];
          const detailText =
            meta.tier === 'c3'
              ? `${meta.clubCount} clubs · ${meta.qualifyingTies} qual. ties · C2 QP losers drop in`
              : `${meta.clubCount} clubs · ${meta.qualifyingTies} qual. ties`;

          return (
            <div key={meta.tier} className="flex items-center gap-3 px-3.5 py-2.5">
              {meta.competition ? (
                <CompetitionLogo competition={meta.competition} size={28} />
              ) : (
                <span
                  className={cn(
                    'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-[11px] font-bold',
                    styles.tagBadge,
                  )}
                >
                  {meta.code}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span
                    className={cn(
                      'inline-flex shrink-0 items-center rounded border px-1 py-0.25 text-[10px] font-bold leading-4',
                      styles.tagBadge,
                    )}
                  >
                    {meta.code}
                  </span>
                  {meta.competitionId ? (
                    <Link
                      to={`/competitions/${meta.competitionId}`}
                      className="truncate text-xs font-semibold text-[var(--text)] transition-colors hover:text-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded"
                    >
                      {meta.name}
                    </Link>
                  ) : (
                    <span className="truncate text-xs font-semibold text-[var(--text)]">
                      {meta.name}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-[11px] tabular-nums text-[var(--muted)]">{detailText}</p>
              </div>
            </div>
          );
        })}
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">
          No active top-tier leagues in this confederation.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">
              {selectedConf} league coefficient rankings and continental slot allocations
            </caption>
            <thead>
              <tr className="border-b border-[var(--border)]/70 text-xs text-[var(--muted)]">
                <th
                  scope="col"
                  rowSpan={2}
                  className="sticky left-0 z-20 w-9 bg-[var(--surface)] py-2 pr-1 text-right font-semibold"
                >
                  #
                </th>
                <th
                  scope="col"
                  rowSpan={2}
                  className="sticky left-9 z-20 border-r border-[var(--border)]/60 bg-[var(--surface)] py-2 pl-3 pr-4 text-left font-semibold"
                >
                  League
                </th>
                {years.map((year) => (
                  <th
                    key={year}
                    scope="col"
                    rowSpan={2}
                    className="w-11 px-1.5 py-2 text-right font-medium tabular-nums"
                  >
                    {String(year).slice(-2)}
                  </th>
                ))}
                <th
                  scope="col"
                  rowSpan={2}
                  className="w-14 border-r border-[var(--border)]/60 py-2 pl-2 pr-3 text-right font-semibold text-[var(--text)]"
                >
                  Pts
                </th>
                {tierMeta.map((meta) => {
                  const styles = TIER_STYLES[meta.tier];
                  return (
                    <th
                      key={meta.tier}
                      scope="colgroup"
                      colSpan={2}
                      title={`${meta.code}: ${meta.name}`}
                      className={cn(
                        'border-l border-[var(--border)]/50 px-2 pb-1 pt-2 text-center font-semibold',
                        styles.headerText,
                      )}
                    >
                      {meta.competitionId ? (
                        <Link
                          to={`/competitions/${meta.competitionId}`}
                          className="inline-flex max-w-36 items-center justify-center gap-1.5 truncate rounded transition-colors hover:text-[var(--text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                        >
                          {meta.competition ? (
                            <CompetitionLogo competition={meta.competition} size={16} />
                          ) : null}
                          <span className="truncate">{meta.shortName}</span>
                        </Link>
                      ) : (
                        <span>{meta.shortName}</span>
                      )}
                    </th>
                  );
                })}
                <th
                  scope="col"
                  rowSpan={2}
                  title="Total continental slots"
                  className="w-12 border-l border-[var(--border)]/60 py-2 pl-2 text-right font-semibold text-[var(--text)]"
                >
                  Tot
                </th>
              </tr>
              <tr className="border-b border-[var(--border)] text-[11px] uppercase tracking-wider text-[var(--muted)]">
                {tierMeta.map((meta) => (
                  <th
                    key={`${meta.tier}-lp`}
                    scope="col"
                    title={`${meta.name} — League Phase (direct)`}
                    className="w-11 border-l border-[var(--border)]/50 px-1.5 py-1.5 text-center font-semibold"
                  >
                    LP
                  </th>
                )).flatMap((lpHeader, idx) => {
                  const meta = tierMeta[idx];
                  return [
                    lpHeader,
                    <th
                      key={`${meta.tier}-qp`}
                      scope="col"
                      title={`${meta.name} — Qualification Phase`}
                      className="w-11 px-1.5 py-1.5 text-center font-medium text-[var(--muted)]/85"
                    >
                      QP
                    </th>,
                  ];
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]/50">
              {rows.map((row) => {
                const country = game.countries[row.countryId];
                const rowTotal = getRowSlotTotal(row.slots);
                return (
                  <tr
                    key={row.competitionId}
                    className="group transition-colors hover:bg-[var(--surface-2)]/60"
                  >
                    <td className="sticky left-0 z-10 bg-[var(--surface)] py-2.5 pr-1 text-right text-xs font-semibold tabular-nums text-[var(--muted)] transition-colors group-hover:bg-[var(--surface-2)]">
                      {row.rank}.
                    </td>
                    <td className="sticky left-9 z-10 border-r border-[var(--border)]/60 bg-[var(--surface)] py-2.5 pl-3 pr-4 transition-colors group-hover:bg-[var(--surface-2)]">
                      <Link
                        to={`/competitions/${row.competitionId}`}
                        className="inline-flex items-center gap-2 font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded"
                      >
                        {country ? <Flag country={country} width={20} /> : null}
                        <span className="whitespace-nowrap">{row.competitionName}</span>
                      </Link>
                    </td>
                    {row.seasonPoints.map((entry) => (
                      <td
                        key={entry.year}
                        className="px-1.5 py-2.5 text-right text-xs tabular-nums text-[var(--muted)]"
                      >
                        {entry.points}
                      </td>
                    ))}
                    <td className="border-r border-[var(--border)]/60 py-2.5 pl-2 pr-3 text-right text-sm font-bold tabular-nums text-[var(--text)]">
                      {row.totalPoints}
                    </td>
                    <SlotCell value={row.slots.c1Direct} tier="c1" phase="lp" borderLeft />
                    <SlotCell value={row.slots.c1Qual} tier="c1" phase="qp" />
                    <SlotCell value={row.slots.c2Direct} tier="c2" phase="lp" borderLeft />
                    <SlotCell value={row.slots.c2Qual} tier="c2" phase="qp" />
                    <SlotCell value={row.slots.c3Direct} tier="c3" phase="lp" borderLeft />
                    <SlotCell value={row.slots.c3Qual} tier="c3" phase="qp" />
                    <td className="border-l border-[var(--border)]/60 py-2.5 pl-2 text-right text-xs font-bold tabular-nums text-[var(--text)]">
                      {rowTotal === 0 ? (
                        <span className="font-normal text-[var(--muted)]/80">
                          <span aria-hidden="true">—</span>
                          <span className="sr-only">0</span>
                        </span>
                      ) : (
                        rowTotal
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-[var(--border)] bg-[var(--surface-2)]/40 text-xs font-semibold">
                <td
                  colSpan={2}
                  className="sticky left-0 z-10 border-r border-[var(--border)]/60 bg-[var(--surface)] py-2.5 pl-3 pr-4 text-left text-[var(--muted)]"
                >
                  Total
                </td>
                <td colSpan={years.length + 1} className="border-r border-[var(--border)]/60 py-2.5 pr-3 text-right text-[11px] font-normal text-[var(--muted)]">
                  {rows.length} {rows.length === 1 ? 'league' : 'leagues'}
                </td>
                <td className={cn('border-l border-[var(--border)]/50 px-1.5 py-2.5 text-center tabular-nums', TIER_STYLES.c1.footText)}>
                  {totals.c1Direct}
                </td>
                <td className="px-1.5 py-2.5 text-center tabular-nums text-[var(--muted)]">
                  {totals.c1Qual}
                </td>
                <td className={cn('border-l border-[var(--border)]/50 px-1.5 py-2.5 text-center tabular-nums', TIER_STYLES.c2.footText)}>
                  {totals.c2Direct}
                </td>
                <td className="px-1.5 py-2.5 text-center tabular-nums text-[var(--muted)]">
                  {totals.c2Qual}
                </td>
                <td className={cn('border-l border-[var(--border)]/50 px-1.5 py-2.5 text-center tabular-nums', TIER_STYLES.c3.footText)}>
                  {totals.c3Direct}
                </td>
                <td className="px-1.5 py-2.5 text-center tabular-nums text-[var(--muted)]">
                  {totals.c3Qual}
                </td>
                <td className="border-l border-[var(--border)]/60 py-2.5 pl-2 text-right tabular-nums text-[var(--text)]">
                  {totals.total}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <p className="mt-3 text-[11px] leading-5 text-[var(--muted)]">
        <span className="font-semibold text-[var(--text)]">LP</span> = League Phase (direct entry) ·{' '}
        <span className="font-semibold text-[var(--text)]">QP</span> = Qualification Phase (two-legged preliminary tie). C1 QP losers drop into C2 LP; C2 QP losers drop into C3 LP.
      </p>
      </div>
    </Card>
  );
}
