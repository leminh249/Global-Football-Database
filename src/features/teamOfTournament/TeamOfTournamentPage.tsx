import { useMemo, useState } from 'react';
import Crown from 'lucide-react/icons/crown';
import LayoutGrid from 'lucide-react/icons/layout-grid';
import List from 'lucide-react/icons/list';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ClubLogo,
  CompetitionLogo,
  Flag,
  PositionBadge,
  RatingBadge,
  SoccerBallIcon,
} from '../../components/domain';
import { BackButton, Combobox, EmptyState, PageHeader } from '../../components/ui';
import { POSITION_GROUP, POSITION_GROUP_ORDER } from '../../domain/constants';
import { cn, formatRating, formatSeasonLabel, getAge } from '../../domain/format';
import { getOverallRating } from '../../domain/ratings';
import type { GameState, TournamentXI, TournamentXIEntry } from '../../domain/types';
import { matchesCategory, type CompetitionCategory } from '../competitions/competitionFilters';
import { TournamentAwardsStrip } from '../awards/TournamentAwardsStrip';
import { getTournamentAwards } from '../queries';
import { useCareerStore } from '../../store/careerStore';
import { FormationPitch } from './FormationPitch';
import { parseTournamentDetail, POSITION_FULL_LABELS, seasonClubIdFor } from './formationLayout';

type ViewMode = 'pitch' | 'list';
type UnitKey = (typeof POSITION_GROUP_ORDER)[number];

const CATEGORIES: Array<[Exclude<CompetitionCategory, 'all'>, string]> = [
  ['top', 'Top leagues'],
  ['second', 'Second tiers'],
  ['third', 'Third tiers'],
  ['domestic_cups', 'Domestic cups'],
  ['super_cups', 'Super cups'],
  ['continental', 'Continental & club world'],
  ['youth', 'Youth'],
  ['international', 'International'],
];

const UNIT_LABELS: Record<UnitKey, string> = {
  GK: 'Goalkeeper',
  DEF: 'Defense',
  MID: 'Midfield',
  FWD: 'Attack',
};

function seasonYear(game: GameState, seasonId: string): number {
  return game.seasons.find((season) => season.id === seasonId)?.year ?? 0;
}

function findMvpEntry(players: readonly TournamentXIEntry[]): TournamentXIEntry | null {
  let best: TournamentXIEntry | null = null;
  for (const entry of players) {
    if (!best || entry.score > best.score) {
      best = entry;
    }
  }
  return best;
}

function ratingBarWidth(rating: number): string {
  const clamped = Math.max(18, Math.min(100, Math.round(((rating - 5) / 5) * 100)));
  return `${clamped}%`;
}

export function TeamOfTournamentPage() {
  const game = useCareerStore((state) => state.career);
  const snapshots = useMemo(
    () =>
      Object.entries(game?.teamOfTournament ?? {}).sort(
        (a, b) => seasonYear(game!, b[0]) - seasonYear(game!, a[0]),
      ),
    [game],
  );
  const [searchParams] = useSearchParams();
  const originCompetitionId = searchParams.get('competitionId');
  const [selectedSeasonId, setSelectedSeasonId] = useState(() => {
    const requested = searchParams.get('seasonId');
    return requested && snapshots.some(([id]) => id === requested) ? requested : '';
  });
  const [selectedCompetitionId, setSelectedCompetitionId] = useState(() => {
    const seasonId = selectedSeasonId || snapshots[0]?.[0];
    const xis = snapshots.find(([id]) => id === seasonId)?.[1] ?? {};
    return originCompetitionId && xis[originCompetitionId] ? originCompetitionId : '';
  });
  const [viewMode, setViewMode] = useState<ViewMode>('pitch');
  const [inspectedPlayerId, setInspectedPlayerId] = useState<string | null>(null);

  const activeSnapshots: Record<string, TournamentXI> = useMemo(
    () => snapshots.find(([id]) => id === selectedSeasonId)?.[1] ?? snapshots[0]?.[1] ?? {},
    [snapshots, selectedSeasonId],
  );

  const grouped = useMemo(() => {
    if (!game) return [];
    return CATEGORIES.map(([category, label]) => ({
      label,
      items: Object.values(activeSnapshots)
        .filter((xi) => {
          const competition = game.competitions[xi.competitionId];
          return (
            competition &&
            matchesCategory(competition, category) &&
            !(category === 'international' && competition.type === 'international_u20')
          );
        })
        .sort((a, b) =>
          (game.competitions[a.competitionId]?.name ?? '').localeCompare(
            game.competitions[b.competitionId]?.name ?? '',
          ),
        ),
    })).filter((group) => group.items.length > 0);
  }, [game, activeSnapshots]);

  const seasonOptions = useMemo(() => {
    if (!game) return [];
    return snapshots.map(([seasonId]) => {
      const year = seasonYear(game, seasonId);
      return {
        value: seasonId,
        label: formatSeasonLabel(year),
        keywords: [String(year), String(year + 1)],
      };
    });
  }, [game, snapshots]);

  const competitionOptions = useMemo(() => {
    if (!game) return [];
    return grouped.flatMap((group) =>
      group.items.map((xi) => {
        const comp = game.competitions[xi.competitionId];
        const isDomestic =
          comp &&
          comp.type !== 'international_tournament' &&
          comp.type !== 'international_u20' &&
          comp.type !== 'continental' &&
          comp.type !== 'club_world_cup';
        const country = isDomestic && comp.countryId ? game.countries[comp.countryId] : undefined;
        return {
          value: xi.competitionId,
          label: comp?.name ?? xi.competitionId,
          sublabel: country?.name,
          group: group.label,
          icon: comp ? <CompetitionLogo competition={comp} size={20} /> : undefined,
          keywords: [comp?.shortName ?? '', country?.name ?? '', group.label].filter(Boolean),
        };
      }),
    );
  }, [game, grouped]);

  const backButton = (
    <BackButton
      fallbackTo={originCompetitionId ? `/competitions/${originCompetitionId}` : '/dashboard'}
      fallbackLabel={
        originCompetitionId
          ? `Back to ${game?.competitions[originCompetitionId]?.name ?? 'competition'}`
          : 'Back to dashboard'
      }
    />
  );

  if (!game || snapshots.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Team of the Tournament"
          description="The best XI of every competition, after each season."
          actions={backButton}
        />
        <EmptyState
          title="No team of the tournament yet"
          description="Snapshots appear after you start the next season."
        />
      </div>
    );
  }

  const activeXI = activeSnapshots[selectedCompetitionId] ?? grouped[0]?.items[0];
  const activeSeasonId = snapshots.find(([id]) => id === selectedSeasonId)?.[0] ?? snapshots[0][0];
  const activeSeasonYear = seasonYear(game, activeSeasonId);
  const activeSeasonLabel = formatSeasonLabel(activeSeasonYear);
  const activeCompetition = activeXI ? game.competitions[activeXI.competitionId] : undefined;
  const isInternationalCompetition =
    activeCompetition?.type === 'international_tournament' ||
    activeCompetition?.type === 'international_u20';

  const entries = activeXI?.players ?? [];
  const resolvedAwards = activeXI
    ? getTournamentAwards(game, activeSeasonId, activeXI.competitionId)
    : null;
  const mvpEntry = resolvedAwards?.bestPlayer ?? findMvpEntry(entries);
  const activeInspectedEntry =
    entries.find((entry) => entry.playerId === inspectedPlayerId) ?? mvpEntry ?? entries[0] ?? null;

  let scoreSum = 0;
  let totalGoals = 0;
  let totalAssists = 0;
  let hasParsedStats = false;
  const unitBuckets = new Map<UnitKey, { sum: number; count: number }>();
  const representationCounts = new Map<string, { id: string; label: string; count: number }>();

  for (const entry of entries) {
    scoreSum += entry.score;
    const parsed = parseTournamentDetail(entry.detail);
    if (parsed.goals !== null) {
      totalGoals += parsed.goals;
      hasParsedStats = true;
    }
    if (parsed.assists !== null) {
      totalAssists += parsed.assists;
      hasParsedStats = true;
    }

    const unit = POSITION_GROUP[entry.position];
    const bucket = unitBuckets.get(unit) ?? { sum: 0, count: 0 };
    bucket.sum += entry.score;
    bucket.count += 1;
    unitBuckets.set(unit, bucket);

    const player = game.players[entry.playerId];
    if (isInternationalCompetition) {
      const country = player?.nationalityId ? game.countries[player.nationalityId] : undefined;
      if (country) {
        const current = representationCounts.get(country.id) ?? {
          id: country.id,
          label: country.name,
          count: 0,
        };
        current.count += 1;
        representationCounts.set(country.id, current);
      }
    } else {
      const seasonClubId = seasonClubIdFor(game, entry, activeSeasonId);
      const club = seasonClubId ? game.clubs[seasonClubId] : undefined;
      if (club) {
        const current = representationCounts.get(club.id) ?? {
          id: club.id,
          label: club.name,
          count: 0,
        };
        current.count += 1;
        representationCounts.set(club.id, current);
      }
    }
  }

  const xiAvgRating = entries.length > 0 ? scoreSum / entries.length : 0;
  const unitBreakdown = POSITION_GROUP_ORDER.map((unit) => {
    const bucket = unitBuckets.get(unit);
    if (!bucket) return null;
    return {
      unit,
      label: UNIT_LABELS[unit],
      count: bucket.count,
      avg: bucket.sum / bucket.count,
    };
  }).filter((item): item is NonNullable<typeof item> => item !== null);

  const topRepresented = Array.from(representationCounts.values())
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, 5);
  const maxRepresentedCount = topRepresented[0]?.count ?? 1;

  const inspectedPlayer = activeInspectedEntry
    ? game.players[activeInspectedEntry.playerId]
    : undefined;
  const inspectedSeasonClubId = activeInspectedEntry
    ? seasonClubIdFor(game, activeInspectedEntry, activeSeasonId)
    : undefined;
  const inspectedClub = inspectedSeasonClubId ? game.clubs[inspectedSeasonClubId] : undefined;
  const inspectedCountry = inspectedPlayer?.nationalityId
    ? game.countries[inspectedPlayer.nationalityId]
    : undefined;
  const inspectedParsed = activeInspectedEntry
    ? parseTournamentDetail(activeInspectedEntry.detail)
    : { goals: null, assists: null };
  const isInspectingMvp =
    activeInspectedEntry !== null &&
    mvpEntry !== null &&
    activeInspectedEntry.playerId === mvpEntry.playerId;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team of the Tournament"
        description={`Best XIs for the ${activeSeasonLabel} season.`}
        actions={backButton}
      />

      <section
        aria-label="Season and competition filters"
        className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5"
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Combobox
            label="Season"
            value={activeSeasonId}
            options={seasonOptions}
            placeholder="Type a season year..."
            clearable={false}
            onChange={(nextSeasonId) => {
              const nextSnapshots = snapshots.find(([id]) => id === nextSeasonId)?.[1] ?? {};
              const preservedCompId = activeXI && nextSnapshots[activeXI.competitionId]
                ? activeXI.competitionId
                : '';
              setSelectedSeasonId(nextSeasonId);
              setSelectedCompetitionId(preservedCompId);
              setInspectedPlayerId(null);
            }}
          />
          <Combobox
            label="Competition"
            value={activeXI?.competitionId ?? ''}
            options={competitionOptions}
            placeholder="Type competition, country, or tier..."
            clearable={false}
            onChange={(nextCompetitionId) => {
              setSelectedCompetitionId(nextCompetitionId);
              setInspectedPlayerId(null);
            }}
          />
        </div>
      </section>

      {activeXI && entries.length > 0 ? (
        <div className="space-y-6">
          {resolvedAwards ? (
            <TournamentAwardsStrip
              game={game}
              seasonId={activeSeasonId}
              competitionId={activeXI.competitionId}
              awards={resolvedAwards}
            />
          ) : null}

          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
          {/* Primary Pitch / List Stage */}
          <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
            <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] px-5 py-4">
              <div className="flex min-w-0 items-center gap-3">
                {activeCompetition ? (
                  <CompetitionLogo competition={activeCompetition} size={36} />
                ) : null}
                <div className="min-w-0">
                  <h2 className="truncate text-base font-semibold tracking-tight text-[var(--text)]">
                    {activeXI.formation} · Best XI
                  </h2>
                  <p className="mt-0.5 truncate text-xs text-[var(--muted)]">
                    {activeCompetition?.name ?? activeXI.competitionId} · {activeSeasonLabel}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/70 px-3 py-1.5 text-xs">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-[var(--muted)]">XI Avg</span>
                    <span className="font-semibold tabular-nums text-[var(--text)]">
                      {formatRating(xiAvgRating)}
                    </span>
                  </div>
                  {hasParsedStats ? (
                    <>
                      <span className="h-3.5 w-px bg-[var(--border)]" aria-hidden="true" />
                      <div className="flex items-baseline gap-1">
                        <span className="text-[var(--muted)]">G</span>
                        <span className="font-semibold tabular-nums text-emerald-300">
                          {totalGoals}
                        </span>
                      </div>
                      <div className="flex items-baseline gap-1">
                        <span className="text-[var(--muted)]">A</span>
                        <span className="font-semibold tabular-nums text-amber-300">
                          {totalAssists}
                        </span>
                      </div>
                    </>
                  ) : null}
                </div>

                <div
                  role="group"
                  aria-label="Display mode"
                  className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={viewMode === 'pitch'}
                    onClick={() => setViewMode('pitch')}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                      viewMode === 'pitch'
                        ? 'bg-[var(--accent)] text-[#04120c]'
                        : 'text-[var(--muted)] hover:text-[var(--text)]',
                    )}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                    Pitch
                  </button>
                  <button
                    type="button"
                    aria-pressed={viewMode === 'list'}
                    onClick={() => setViewMode('list')}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                      viewMode === 'list'
                        ? 'bg-[var(--accent)] text-[#04120c]'
                        : 'text-[var(--muted)] hover:text-[var(--text)]',
                    )}
                  >
                    <List className="h-3.5 w-3.5" aria-hidden="true" />
                    List
                  </button>
                </div>
              </div>
            </header>

            <div className="p-2 sm:p-5">
              {viewMode === 'pitch' ? (
                <FormationPitch
                  game={game}
                  formation={activeXI.formation}
                  seasonId={activeSeasonId}
                  players={entries}
                  mvpPlayerId={mvpEntry?.playerId ?? null}
                  selectedPlayerId={activeInspectedEntry?.playerId ?? null}
                  onSelectPlayer={setInspectedPlayerId}
                />
              ) : (
                <ol className="divide-y divide-[var(--border)]/60">
                  {entries.map((entry, index) => {
                    const player = game.players[entry.playerId];
                    const country = player?.nationalityId
                      ? game.countries[player.nationalityId]
                      : undefined;
                    const seasonClubId = seasonClubIdFor(game, entry, activeSeasonId);
      const club = seasonClubId ? game.clubs[seasonClubId] : undefined;
                    const parsed = parseTournamentDetail(entry.detail);
                    const isMvp = mvpEntry?.playerId === entry.playerId;

                    return (
                      <li
                        key={`${entry.playerId}:${entry.position}:${index}`}
                        onMouseEnter={() => setInspectedPlayerId(entry.playerId)}
                        className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <PositionBadge position={entry.position} />
                          {country ? <Flag country={country} width={20} /> : null}
                          <Link
                            to={`/players/${entry.playerId}`}
                            onFocus={() => setInspectedPlayerId(entry.playerId)}
                            className="truncate text-sm font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
                          >
                            {player?.displayName ?? entry.playerId}
                          </Link>
                          {isMvp ? (
                            <span
                              title="Highest rated in XI"
                              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 ring-1 ring-amber-400/30"
                            >
                              <Crown className="h-2.5 w-2.5" aria-hidden="true" />
                              MVP
                            </span>
                          ) : null}
                          {club ? (
                            <span className="hidden shrink-0 items-center gap-1.5 text-xs text-[var(--muted)] sm:inline-flex">
                              <ClubLogo club={club} size={18} />
                              {club.shortName || club.name}
                            </span>
                          ) : (
                            <span className="hidden shrink-0 text-xs text-[var(--muted)] sm:inline">
                              Free agent
                            </span>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          {parsed.goals !== null && parsed.goals > 0 ? (
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-emerald-300">
                              <SoccerBallIcon className="h-3 w-3" />
                              {parsed.goals}
                            </span>
                          ) : null}
                          {parsed.assists !== null && parsed.assists > 0 ? (
                            <span className="inline-flex items-center rounded bg-amber-500/15 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-amber-300">
                              A{parsed.assists}
                            </span>
                          ) : null}
                          <span className="inline-flex shrink-0" title={entry.detail}>
                            <RatingBadge rating={entry.score} />
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </section>

          {/* Tactical Summary & Spotlight Sidebar */}
          <aside className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
            {activeInspectedEntry ? (
              <div className="p-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--text)]">Player spotlight</h3>
                  {isInspectingMvp ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-400/30">
                      <Crown className="h-3 w-3" aria-hidden="true" />
                      Best rated
                    </span>
                  ) : null}
                </div>

                <p className="mt-3 text-base font-semibold tracking-tight text-[var(--text)]">
                  {inspectedPlayer?.displayName ?? activeInspectedEntry.playerId}
                </p>
                <p className="mt-0.5 text-xs text-[var(--muted)]">
                  {POSITION_FULL_LABELS[activeInspectedEntry.position]}
                  {inspectedClub ? ` · ${inspectedClub.name}` : ' · Free agent'}
                </p>

                <dl className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/65 p-3">
                  <div>
                    <dt className="text-[11px] text-[var(--muted)]">Rating</dt>
                    <dd className="mt-0.5 text-base font-semibold tabular-nums text-[var(--text)]">
                      {activeInspectedEntry.score.toFixed(2)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[var(--muted)]">Goals</dt>
                    <dd className="mt-0.5 text-base font-semibold tabular-nums text-emerald-300">
                      {inspectedParsed.goals !== null ? inspectedParsed.goals : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[var(--muted)]">Assists</dt>
                    <dd className="mt-0.5 text-base font-semibold tabular-nums text-amber-300">
                      {inspectedParsed.assists !== null ? inspectedParsed.assists : '—'}
                    </dd>
                  </div>
                </dl>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
                  <span>{inspectedCountry ? inspectedCountry.name : 'Unknown nation'}</span>
                  {inspectedPlayer ? (
                    <span className="tabular-nums">
                      OVR {getOverallRating(inspectedPlayer)} · Age{' '}
                      {getAge(inspectedPlayer.birthDate, `${activeSeasonYear + 1}-06-30`)}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div className="p-5">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-[var(--text)]">Unit ratings</h3>
                <span className="text-xs font-medium tabular-nums text-[var(--muted)]">
                  {activeXI.formation}
                </span>
              </div>
              <div className="mt-3 space-y-3">
                {unitBreakdown.map((item) => (
                  <div key={item.unit} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--text)]">
                        {item.label}
                        <span className="ml-1.5 text-[var(--muted)]">({item.count})</span>
                      </span>
                      <span className="font-semibold tabular-nums text-[var(--text)]">
                        {item.avg.toFixed(2)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                      <div
                        style={{ width: ratingBarWidth(item.avg) }}
                        className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-200"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {topRepresented.length > 0 ? (
              <div className="p-5">
                <h3 className="text-sm font-semibold text-[var(--text)]">
                  {isInternationalCompetition ? 'Nations represented' : 'Clubs represented'}
                </h3>
                <ul className="mt-3 space-y-2.5">
                  {topRepresented.map((item) => (
                    <li key={item.id} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-medium text-[var(--text)]">{item.label}</span>
                        <span className="shrink-0 font-semibold tabular-nums text-[var(--muted)]">
                          {item.count} {item.count === 1 ? 'player' : 'players'}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                        <div
                          style={{ width: `${Math.round((item.count / maxRepresentedCount) * 100)}%` }}
                          className="h-full rounded-full bg-[var(--accent)]/80 transition-[width] duration-200"
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </aside>
          </div>
        </div>
      ) : (
        <EmptyState
          title="No XI for this competition"
          description="This competition had no eligible players."
        />
      )}
    </div>
  );
}
