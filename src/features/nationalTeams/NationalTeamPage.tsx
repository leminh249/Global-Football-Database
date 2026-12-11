import CalendarDays from 'lucide-react/icons/calendar-days';
import Trophy from 'lucide-react/icons/trophy';
import Users from 'lucide-react/icons/users';
import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ClubLogo,
  CompetitionLogo,
  Flag,
  FormBadge,
  NationalTeamLogo,
  OvrBadge,
  PlayerAvailabilityBadges,
  PositionBadge,
  StrengthTierBadge,
  SeasonSelector,
} from '../../components/domain';
import { BackButton, Card, EmptyState, Input, Select } from '../../components/ui';
import { POSITION_GROUP, POSITION_GROUP_ORDER } from '../../domain/constants';
import { cn, formatRating, formatSeasonLabel } from '../../domain/format';
import { getOverallRating } from '../../domain/ratings';
import { currentSeason } from '../../domain/selectors';
import { nationalTeamIdFor, resolveTeamInfo } from '../../domain/teams';
import type { Player } from '../../domain/types';
import { normalizeText } from '../../lib/normalize';
import { useCareerStore } from '../../store/careerStore';
import { getCountryDisplay, getFixtureStageLabel, getHonorPlacementMeta } from '../display';
import { HistoryFilterBar, ShowMoreFooter } from '../awards/HistoryControls';
import { getPlayerInternationalTotals } from '../queries';
import {
  formatMatchScore,
  getClubFixtureOutcome,
  getClubScoreBadgeClasses,
} from '../matches/scoreFormat';
import { hasFixtureRound, KNOCKOUT_STAGES } from '../competitions/currentRound';
import {
  filterFixturesByRound,
  getCompetitionOptions,
  getRoundOptions,
  shouldShowRoundFilter,
} from './matchHistoryFilters';

type Tab = 'squad' | 'regional_squad' | 'fixtures' | 'honors';
type PositionFilter = 'all' | (typeof POSITION_GROUP_ORDER)[number];

function averageOf(values: number[]): number | null {
  if (values.length === 0) return null;
  return Math.round(values.reduce((acc, v) => acc + v, 0) / values.length);
}

function fitnessTone(fitness: number): { pill: string; bar: string } {
  if (fitness >= 85) {
    return {
      pill: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
      bar: 'bg-emerald-400',
    };
  }
  if (fitness >= 70) {
    return {
      pill: 'border-sky-500/35 bg-sky-500/15 text-sky-300',
      bar: 'bg-sky-400',
    };
  }
  if (fitness >= 55) {
    return {
      pill: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
      bar: 'bg-amber-400',
    };
  }
  return {
    pill: 'border-rose-500/35 bg-rose-500/15 text-rose-300',
    bar: 'bg-rose-400',
  };
}

function formTone(form: number): { pill: string; bar: string } {
  if (form >= 7.5) {
    return {
      pill: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
      bar: 'bg-emerald-400',
    };
  }
  if (form >= 6.5) {
    return {
      pill: 'border-sky-500/35 bg-sky-500/15 text-sky-300',
      bar: 'bg-sky-400',
    };
  }
  if (form >= 5.5) {
    return {
      pill: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
      bar: 'bg-amber-400',
    };
  }
  return {
    pill: 'border-rose-500/35 bg-rose-500/15 text-rose-300',
    bar: 'bg-rose-400',
  };
}

function FormMeter({ form }: { form: number }) {
  const value = Math.min(10, Math.max(0, form));
  const tone = formTone(value);
  const label =
    value >= 7.5 ? 'Excellent' : value >= 6.5 ? 'Good' : value >= 5.5 ? 'Average' : 'Poor';

  return (
    <span
      role="img"
      aria-label={`Form ${formatRating(value)} out of 10, ${label}`}
      title={`Form ${formatRating(value)}/10 — ${label}`}
      className="inline-flex items-center gap-2"
    >
      <span
        className={cn(
          'inline-flex min-w-10 items-center justify-center rounded border px-1.5 py-0.5 text-xs font-semibold tabular-nums',
          tone.pill,
        )}
      >
        {formatRating(value)}
      </span>
      <span
        aria-hidden="true"
        className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-[var(--surface-2)] sm:block"
      >
        <span
          className={cn('block h-full rounded-full', tone.bar)}
          style={{ width: `${value * 10}%` }}
        />
      </span>
    </span>
  );
}

function computeSectorRatings(players: Player[]) {
  const ovrs = players.map(getOverallRating);
  const att = players.filter((p) => ['LW', 'RW', 'ST'].includes(p.position)).map(getOverallRating);
  const mid = players.filter((p) => ['DM', 'CM', 'AM'].includes(p.position)).map(getOverallRating);
  const def = players.filter((p) => ['GK', 'CB', 'LB', 'RB'].includes(p.position)).map(getOverallRating);
  const avgForm =
    players.length > 0
      ? players.reduce((acc, p) => acc + p.form, 0) / players.length
      : null;
  const avgFitness =
    players.length > 0
      ? Math.round(players.reduce((acc, p) => acc + p.fitness, 0) / players.length)
      : null;

  return {
    overall: averageOf(ovrs),
    attack: averageOf(att),
    midfield: averageOf(mid),
    defense: averageOf(def),
    avgForm,
    avgFitness,
  };
}

const NATIONAL_TEAM_TABS = new Set<Tab>(['squad', 'regional_squad', 'fixtures', 'honors']);
const POSITION_FILTERS: Array<{ value: PositionFilter; label: string }> = [
  { value: 'all', label: 'All positions' },
  { value: 'GK', label: 'Goalkeepers' },
  { value: 'DEF', label: 'Defenders' },
  { value: 'MID', label: 'Midfielders' },
  { value: 'FWD', label: 'Forwards' },
];

function sortSquadPlayers(playersById: Record<string, Player>, playerIds: readonly string[]): Player[] {
  return playerIds
    .map((id) => playersById[id])
    .filter(Boolean)
    .sort((a, b) =>
      POSITION_GROUP_ORDER.indexOf(POSITION_GROUP[a.position])
      - POSITION_GROUP_ORDER.indexOf(POSITION_GROUP[b.position])
      || getOverallRating(b) - getOverallRating(a)
      || a.fullName.localeCompare(b.fullName));
}

function filterSquadPlayers(players: readonly Player[], query: string, positionFilter: PositionFilter): Player[] {
  const q = normalizeText(query);
  return players.filter((p) =>
    (positionFilter === 'all' || POSITION_GROUP[p.position] === positionFilter)
    && (!q || normalizeText(p.fullName).includes(q)));
}

const DEFAULT_NT_HONORS = 8;

function NationalTeamHonorsTab({
  career,
  honors,
}: {
  career: NonNullable<ReturnType<typeof useCareerStore.getState>['career']>;
  honors: NonNullable<NonNullable<ReturnType<typeof useCareerStore.getState>['career']>['nationalTeams']>[string]['honors'];
}) {
  const [honorYearFilter, setHonorYearFilter] = useState('all');
  const [honorCompFilter, setHonorCompFilter] = useState('all');
  const [showAllHonors, setShowAllHonors] = useState(false);

  const sortedHonors = useMemo(
    () => [...honors].sort((a, b) => b.year - a.year || a.competitionName.localeCompare(b.competitionName)),
    [honors],
  );
  const honorYearOptions = useMemo(
    () => [...new Set(sortedHonors.map((h) => h.year))].sort((a, b) => b - a).map((y) => ({ value: String(y), label: String(y) })),
    [sortedHonors],
  );
  const honorCompOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const h of sortedHonors) {
      if (!seen.has(h.competitionId)) seen.set(h.competitionId, h.competitionName);
    }
    return [...seen.entries()]
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([id, name]) => ({ value: id, label: name }));
  }, [sortedHonors]);
  const filteredHonors = useMemo(
    () => sortedHonors.filter((h) => (
      (honorYearFilter === 'all' || String(h.year) === honorYearFilter)
      && (honorCompFilter === 'all' || h.competitionId === honorCompFilter)
    )),
    [sortedHonors, honorYearFilter, honorCompFilter],
  );
  const visibleHonors = showAllHonors ? filteredHonors : filteredHonors.slice(0, DEFAULT_NT_HONORS);

  return (
    <section aria-label="National team honors">
      <Card>
        {sortedHonors.length === 0 ? (
          <div className="p-4 text-center text-sm text-[var(--muted)]">
            No international honors recorded yet.
          </div>
        ) : (
          <>
            <HistoryFilterBar
              className="mb-4"
              seasonValue={honorYearFilter}
              onSeasonChange={(value) => {
                setHonorYearFilter(value);
                setShowAllHonors(false);
              }}
              seasonOptions={honorYearOptions}
              seasonAllLabel="All years"
              seasonAriaLabel="Filter honors by year"
              competitionValue={honorCompFilter}
              onCompetitionChange={(value) => {
                setHonorCompFilter(value);
                setShowAllHonors(false);
              }}
              competitionOptions={honorCompOptions}
              competitionAriaLabel="Filter honors by competition"
              onReset={() => {
                setHonorYearFilter('all');
                setHonorCompFilter('all');
                setShowAllHonors(false);
              }}
            />

            {visibleHonors.length === 0 ? (
              <p className="py-4 text-center text-sm text-[var(--muted)]">
                No international honors match the selected filter.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border)]/60">
                {visibleHonors.map((h, idx) => {
                  const meta = getHonorPlacementMeta(h.placement);
                  const comp = career.competitions[h.competitionId];
                  return (
                    <li
                      key={`${h.competitionId}-${h.year}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2.5 py-2.5 text-sm first:pt-0 last:pb-0"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Trophy className={cn('h-4 w-4 shrink-0', meta.iconClass)} aria-hidden="true" />
                        <Link
                          to={`/competitions/${h.competitionId}?season=${encodeURIComponent(h.seasonId)}`}
                          className="inline-flex min-w-0 items-center gap-2 font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
                        >
                          <CompetitionLogo
                            competition={comp ?? { name: h.competitionName, shortName: h.competitionName, logo: null }}
                            size={22}
                          />
                          <span className="truncate">{h.competitionName}</span>
                        </Link>
                        <span className="shrink-0 text-xs tabular-nums text-[var(--muted)]">({h.year})</span>
                      </div>
                      <span
                        className={cn(
                          'inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold',
                          meta.pillClass,
                        )}
                      >
                        {meta.label}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}

            <ShowMoreFooter
              total={filteredHonors.length}
              visible={visibleHonors.length}
              defaultLimit={DEFAULT_NT_HONORS}
              expanded={showAllHonors}
              onToggle={() => setShowAllHonors((prev) => !prev)}
            />
          </>
        )}
      </Card>
    </section>
  );
}

export function NationalTeamPage() {
  const { nationalTeamId } = useParams<{ nationalTeamId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [positionFilter, setPositionFilter] = useState<PositionFilter>('all');
  const [fixtureSeasonId, setFixtureSeasonId] = useState('all');
  const [fixtureCompetitionId, setFixtureCompetitionId] = useState('all');
  const [fixtureRound, setFixtureRound] = useState('all');
  const career = useCareerStore((s) => s.career);
  const rawTab = searchParams.get('tab') as Tab | null;
  const tab: Tab = rawTab && NATIONAL_TEAM_TABS.has(rawTab) ? rawTab : 'squad';
  const setTab = (nextTab: Tab) => {
    const next = new URLSearchParams(searchParams);
    if (nextTab === 'squad') next.delete('tab');
    else next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };

  const nt = nationalTeamId ? career?.nationalTeams?.[nationalTeamId] : undefined;
  const country = nt ? career?.countries[nt.countryId] : undefined;

  const squadPlayers = useMemo(() => {
    if (!career || !nt) return [];
    return sortSquadPlayers(career.players, nt.squadPlayerIds);
  }, [career, nt]);

  const activeSeason = useMemo(() => (career ? currentSeason(career) : null), [career]);

  const regionalSquadPlayers = useMemo(() => {
    if (!career || !nt || !activeSeason) return [];
    const altIds = activeSeason.regionalAlternateSquads?.[nt.id];
    if (!altIds || altIds.length === 0) return [];
    const primarySet = new Set(nt.squadPlayerIds);
    return sortSquadPlayers(career.players, altIds.filter((id) => !primarySet.has(id)));
  }, [activeSeason, career, nt]);

  const regionalCompetitionNames = useMemo(() => {
    if (!career || !nt || !activeSeason) return [];
    return Object.entries(activeSeason.competitionClubs)
      .filter(([compId, ids]) =>
        career.competitions[compId]?.type === 'international_regional' && ids.includes(nt.id),
      )
      .map(([compId]) => career.competitions[compId]?.shortName ?? career.competitions[compId]?.name ?? compId);
  }, [activeSeason, career, nt]);

  const visibleSquadPlayers = useMemo(
    () => filterSquadPlayers(squadPlayers, query, positionFilter),
    [positionFilter, query, squadPlayers],
  );
  const visibleRegionalSquadPlayers = useMemo(
    () => filterSquadPlayers(regionalSquadPlayers, query, positionFilter),
    [positionFilter, query, regionalSquadPlayers],
  );
  const activeTab: Tab = tab === 'regional_squad' && regionalSquadPlayers.length === 0 ? 'squad' : tab;

  const ratings = useMemo(() => computeSectorRatings(squadPlayers), [squadPlayers]);

  const fixtureSeasons = useMemo(() => {
    if (!career || !nt) return [];
    const currentYear = currentSeason(career).year;
    return career.seasons
      .filter((season) => season.year <= currentYear)
      .sort((a, b) => b.year - a.year)
      .map((season) => ({
        season,
        fixtures: season.fixtures
          .filter((f) => f.homeClubId === nt.id || f.awayClubId === nt.id)
          .sort((a, b) => b.date.localeCompare(a.date) || b.week - a.week || b.id.localeCompare(a.id)),
      }))
      .filter(({ fixtures }) => fixtures.length > 0);
  }, [career, nt]);

  const teamFixtures = useMemo(() => fixtureSeasons.flatMap(({ fixtures }) => fixtures), [fixtureSeasons]);
  const seasonsById = useMemo(() => new Map(career?.seasons.map((season) => [season.id, season])), [career?.seasons]);
  const effectiveFixtureSeasonId =
    fixtureSeasonId === 'all' || fixtureSeasons.some(({ season }) => season.id === fixtureSeasonId)
      ? fixtureSeasonId
      : 'all';

  const seasonScopedFixtures = useMemo(
    () => (effectiveFixtureSeasonId === 'all'
      ? teamFixtures
      : fixtureSeasons.find(({ season }) => season.id === effectiveFixtureSeasonId)?.fixtures ?? []),
    [effectiveFixtureSeasonId, fixtureSeasons, teamFixtures],
  );
  const fixtureCompetitionOptions = useMemo(
    () => getCompetitionOptions(seasonScopedFixtures, career?.competitions ?? {}),
    [career?.competitions, seasonScopedFixtures],
  );
  const effectiveFixtureCompetitionId =
    fixtureCompetitionId === 'all'
    || fixtureCompetitionOptions.some((option) => option.value === fixtureCompetitionId)
      ? fixtureCompetitionId
      : 'all';
  const selectedFixtureCompetition = effectiveFixtureCompetitionId !== 'all'
    ? career?.competitions[effectiveFixtureCompetitionId]
    : undefined;
  const competitionScopedFixtures = useMemo(
    () => (effectiveFixtureCompetitionId === 'all'
      ? seasonScopedFixtures
      : seasonScopedFixtures.filter((fixture) => fixture.competitionId === effectiveFixtureCompetitionId)),
    [effectiveFixtureCompetitionId, seasonScopedFixtures],
  );
  const fixtureRoundOptions = useMemo(
    () => (selectedFixtureCompetition
      ? getRoundOptions(competitionScopedFixtures, selectedFixtureCompetition)
      : []),
    [competitionScopedFixtures, selectedFixtureCompetition],
  );
  const showFixtureRoundFilter = Boolean(
    selectedFixtureCompetition
    && shouldShowRoundFilter(competitionScopedFixtures, selectedFixtureCompetition),
  );
  const effectiveFixtureRound = fixtureRoundOptions.some((option) => option.value === fixtureRound)
    ? fixtureRound
    : 'all';
  const multiRoundCompetitionIds = useMemo(() => {
    const roundsByCompetition = new Map<string, Set<number>>();
    for (const fixture of seasonScopedFixtures) {
      const comp = career?.competitions[fixture.competitionId];
      if (!comp || !hasFixtureRound(comp, fixture)) continue;
      const rounds = roundsByCompetition.get(fixture.competitionId) ?? new Set<number>();
      rounds.add(fixture.round);
      roundsByCompetition.set(fixture.competitionId, rounds);
    }
    return new Set(
      [...roundsByCompetition.entries()].filter(([, rounds]) => rounds.size > 1).map(([id]) => id),
    );
  }, [career?.competitions, seasonScopedFixtures]);

  const handleFixtureSeasonChange = (value: string) => {
    setFixtureSeasonId(value);
    setFixtureCompetitionId('all');
    setFixtureRound('all');
  };
  const handleFixtureCompetitionChange = (value: string) => {
    setFixtureCompetitionId(value);
    setFixtureRound('all');
  };

  const visibleFixtureSeasons = fixtureSeasons
    .filter(({ season }) => effectiveFixtureSeasonId === 'all' || season.id === effectiveFixtureSeasonId)
    .map(({ season, fixtures }) => ({
      season,
      fixtures: fixtures.filter((fixture) => {
        if (effectiveFixtureCompetitionId !== 'all' && fixture.competitionId !== effectiveFixtureCompetitionId) {
          return false;
        }
        if (effectiveFixtureRound === 'all') return true;
        const comp = career?.competitions[fixture.competitionId];
        return comp ? filterFixturesByRound([fixture], comp, effectiveFixtureRound).length > 0 : false;
      }),
    }))
    .filter(({ fixtures }) => fixtures.length > 0);

  const recentMatches = useMemo(() => {
    const completed: typeof teamFixtures = [];
    for (const { fixtures } of fixtureSeasons) {
      for (const fixture of fixtures) {
        if (fixture.status === 'completed') {
          completed.push(fixture);
          if (completed.length === 5) return completed;
        }
      }
    }
    return completed;
  }, [fixtureSeasons]);

  if (!career || !nt || !country) {
    return (
      <EmptyState
        title="National team not found"
        description="This national team does not exist in the current world."
      />
    );
  }

  const headCoach = nt.headCoachId ? career.staff[nt.headCoachId] : undefined;
  const assistant = nt.assistantCoachId ? career.staff[nt.assistantCoachId] : undefined;
  const otherTier = nt.tier === 'senior' ? 'u20' : 'senior';
  const otherNtId = nationalTeamIdFor(nt.countryId, otherTier);
  const otherNt = career.nationalTeams?.[otherNtId];

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-4">
            <NationalTeamLogo country={country} tier={nt.tier} size={64} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
                  {country.name}
                  {nt.tier === 'u20' ? ' U20' : ''}
                </h1>
                <StrengthTierBadge tier={nt.strengthTier} />
              </div>

              <p className="mt-1 text-sm text-[var(--muted)]">
                {country.confederation} · FIFA Rank{' '}
                <strong className="tabular-nums text-[var(--text)]">#{nt.fifaRank}</strong> (
                <span className="tabular-nums">{nt.fifaPoints.toFixed(1)}</span> pts) ·{' '}
                {nt.active
                  ? `${nt.squadPlayerIds.length} called-up players`
                  : 'Inactive (< 21 eligible players)'}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[var(--muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <span>Head Coach:</span>
                  {headCoach ? (
                    <Link
                      to={`/staff/${headCoach.id}`}
                      className="inline-flex items-center gap-1.5 font-medium text-[var(--text)] hover:text-[var(--accent)]"
                    >
                      <Flag country={getCountryDisplay(career, headCoach.nationalityId)} width={20} />
                      <span>{headCoach.fullName}</span>
                    </Link>
                  ) : (
                    <span>Vacant</span>
                  )}
                </span>

                <span className="inline-flex items-center gap-1.5">
                  <span>Assistant Manager:</span>
                  {assistant ? (
                    <Link
                      to={`/staff/${assistant.id}`}
                      className="inline-flex items-center gap-1.5 font-medium text-[var(--text)] hover:text-[var(--accent)]"
                    >
                      <Flag country={getCountryDisplay(career, assistant.nationalityId)} width={20} />
                      <span>{assistant.fullName}</span>
                    </Link>
                  ) : (
                    <span>Vacant</span>
                  )}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {ratings.overall !== null ? (
              <div className="flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/50 px-3.5 py-2">
                <div className="flex flex-col items-center gap-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                    OVR
                  </span>
                  <OvrBadge value={ratings.overall} size="md" />
                </div>
                {ratings.attack !== null ? (
                  <div className="flex flex-col items-center gap-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                      ATT
                    </span>
                    <OvrBadge value={ratings.attack} size="sm" />
                  </div>
                ) : null}
                {ratings.midfield !== null ? (
                  <div className="flex flex-col items-center gap-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                      MID
                    </span>
                    <OvrBadge value={ratings.midfield} size="sm" />
                  </div>
                ) : null}
                {ratings.defense !== null ? (
                  <div className="flex flex-col items-center gap-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                      DEF
                    </span>
                    <OvrBadge value={ratings.defense} size="sm" />
                  </div>
                ) : null}
              </div>
            ) : null}

            <BackButton fallbackTo="/national-teams" fallbackLabel="Back to national teams" />

            {otherNt ? (
              <Link
                to={`/national-teams/${otherNt.id}`}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs font-semibold text-[var(--text)] transition-colors hover:border-[var(--accent)]"
              >
                Switch to {otherTier === 'u20' ? 'U20 Squad' : 'Senior Squad'}
              </Link>
            ) : null}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border)] pt-4">
          <div className="flex flex-wrap items-center gap-5 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-medium text-[var(--muted)]">Recent Form</span>
              {nt.form.length > 0 ? (
                <span className="inline-flex items-center gap-1">
                  {nt.form.map((r, i) => (
                    <FormBadge key={i} result={r} />
                  ))}
                </span>
              ) : (
                <span className="text-[var(--muted)]">No matches yet</span>
              )}
            </div>

            {ratings.avgForm !== null ? (
              <div className="flex items-center gap-2">
                <span className="font-medium text-[var(--muted)]">Avg Form</span>
                <FormMeter form={ratings.avgForm} />
              </div>
            ) : null}

            {ratings.avgFitness !== null ? (
              <div className="flex items-center gap-2">
                <span className="font-medium text-[var(--muted)]">Avg Fitness</span>
                <span
                  className={cn(
                    'inline-flex items-center rounded border px-1.5 py-0.5 text-xs font-semibold tabular-nums',
                    fitnessTone(ratings.avgFitness).pill,
                  )}
                >
                  {ratings.avgFitness}%
                </span>
              </div>
            ) : null}
          </div>

          {recentMatches.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              {recentMatches.slice(0, 3).map((m) => {
                const isHome = m.homeClubId === nt.id;
                const oppId = isHome ? m.awayClubId : m.homeClubId;
                const opp = resolveTeamInfo(career, oppId);
                const myScore = isHome ? m.homeScore : m.awayScore;
                const oppScore = isHome ? m.awayScore : m.homeScore;
                const match = m.matchId ? seasonsById.get(m.seasonId)?.matches[m.matchId] : null;
                const penSuffix = match && match.homePenaltyScore !== null && match.awayPenaltyScore !== null
                  ? ` (${isHome ? match.homePenaltyScore : match.awayPenaltyScore}–${isHome ? match.awayPenaltyScore : match.homePenaltyScore}p)`
                  : match && match.duration === 120
                    ? ' AET'
                    : '';
                return (
                  <Link
                    key={m.id}
                    to={m.matchId ? `/matches/${m.matchId}` : '#'}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-2)]/60 px-2 py-1 text-xs text-[var(--text)] hover:border-[var(--accent)]/60"
                  >
                    <NationalTeamLogo country={opp?.country} tier={opp?.tier} size={20} />
                    <span className="font-medium">{opp?.shortName ?? oppId}</span>
                    <span className="font-semibold tabular-nums">
                      {myScore}–{oppScore}{penSuffix}
                    </span>
                  </Link>
                );
              })}
            </div>
          ) : null}
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] pb-2">
        {(
          [
            { id: 'squad' as const, label: `Squad (${squadPlayers.length})`, icon: Users },
            ...(regionalSquadPlayers.length > 0
              ? [{ id: 'regional_squad' as const, label: `Regional B Squad (${regionalSquadPlayers.length})`, icon: Users }]
              : []),
            { id: 'fixtures' as const, label: `Fixtures (${teamFixtures.length})`, icon: CalendarDays },
            { id: 'honors' as const, label: `Honors (${nt.honors.length})`, icon: Trophy },
          ]
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={cn(
              'inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
              activeTab === id
                ? 'bg-[var(--surface-2)] text-[var(--text)] ring-1 ring-[var(--accent)]/30'
                : 'text-[var(--muted)] hover:text-[var(--text)]',
            )}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {activeTab === 'squad' || activeTab === 'regional_squad' ? (() => {
        const isRegionalTab = activeTab === 'regional_squad';
        const fullList = isRegionalTab ? regionalSquadPlayers : squadPlayers;
        const visibleList = isRegionalTab ? visibleRegionalSquadPlayers : visibleSquadPlayers;
        const regionalLabel = regionalCompetitionNames.length > 0
          ? regionalCompetitionNames.join(', ')
          : 'Regional Cup';
        return (
        <Card className="overflow-hidden">
          {isRegionalTab ? (
            <div className="border-b border-[var(--border)] bg-[var(--surface-2)]/40 px-4 py-3 text-xs text-[var(--muted)]">
              <strong className="font-semibold text-[var(--text)]">{regionalLabel}</strong> alternate squad. Finalized World Cup squad players (starters and reserves) are excluded and remain on the primary Squad tab.
              {assistant ? (
                <>
                  {' '}Managed by Assistant Manager{' '}
                  <Link to={`/staff/${assistant.id}`} className="font-medium text-[var(--text)] hover:text-[var(--accent)]">
                    {assistant.fullName}
                  </Link>
                  .
                </>
              ) : null}
            </div>
          ) : null}
          {fullList.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--muted)]">
              No players currently called up.
            </div>
          ) : (
            <>
              <div className="grid gap-4 border-b border-[var(--border)] p-4 sm:grid-cols-2">
                <Input
                  label="Search players"
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search squad by name..."
                />
                <Select
                  label="Position"
                  value={positionFilter}
                  onChange={(event) => setPositionFilter(event.target.value as PositionFilter)}
                >
                  {POSITION_FILTERS.map(({ value, label }) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </Select>
              </div>
              {visibleList.length === 0 ? (
                <div className="p-8 text-center text-sm text-[var(--muted)]">
                  No players match your filters.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-[var(--border)] bg-[var(--surface-2)]/50 text-xs uppercase tracking-wider text-[var(--muted)]">
                      <tr>
                        <th className="px-4 py-3">Pos</th>
                        <th className="px-4 py-3">Player</th>
                        <th className="px-4 py-3">Club</th>
                        <th className="px-4 py-3 text-center">OVR</th>
                        <th className="px-4 py-3 text-center">Form</th>
                        <th className="px-4 py-3">Fitness</th>
                        <th className="px-4 py-3 text-right">Caps</th>
                        <th className="px-4 py-3 text-right">Goals</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]/60">
                      {visibleList.map((p) => {
                        const club = p.clubId ? career.clubs[p.clubId] : undefined;
                        const totals = getPlayerInternationalTotals(career, p.id);
                        const caps = nt.tier === 'u20' ? totals.u20Caps : totals.internationalCaps;
                        const goals = nt.tier === 'u20' ? totals.u20Goals : totals.internationalGoals;
                        const fit = Math.round(p.fitness);
                        const fitStyle = fitnessTone(fit);

                        return (
                          <tr key={p.id} className="transition-colors hover:bg-[var(--surface-2)]/40">
                            <td className="px-4 py-2.5">
                              <PositionBadge position={p.position} />
                            </td>
                            <td className="px-4 py-2.5 font-medium">
                              <div className="flex flex-wrap items-center gap-2">
                                <Link
                                  to={`/players/${p.id}`}
                                  className="text-[var(--text)] hover:text-[var(--accent)]"
                                >
                                  {p.fullName}
                                </Link>
                                <PlayerAvailabilityBadges player={p} scope="international" compact />
                              </div>
                            </td>
                            <td className="px-4 py-2.5 text-xs">
                              {club ? (
                                <Link
                                  to={`/clubs/${club.id}`}
                                  className="inline-flex items-center gap-2 text-[var(--text)] hover:text-[var(--accent)]"
                                >
                                  <ClubLogo club={club} size={20} />
                                  <span className="whitespace-nowrap">{club.name}</span>
                                </Link>
                              ) : (
                                <span className="text-[var(--muted)]">Free Agent</span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              <OvrBadge value={getOverallRating(p)} size="sm" />
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              <FormMeter form={p.form} />
                            </td>
                            <td className="px-4 py-2.5">
                              <div className="flex items-center gap-2">
                                <span
                                  className={cn(
                                    'inline-flex min-w-11 items-center justify-center rounded border px-1.5 py-0.5 text-xs font-semibold tabular-nums',
                                    fitStyle.pill,
                                  )}
                                >
                                  {fit}%
                                </span>
                                <div className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-[var(--surface-2)] sm:block">
                                  <div
                                    className={cn('h-full rounded-full', fitStyle.bar)}
                                    style={{ width: `${Math.min(100, Math.max(0, fit))}%` }}
                                  />
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-2.5 text-right text-xs tabular-nums text-[var(--text)]">
                              {caps}
                            </td>
                            <td className="px-4 py-2.5 text-right text-xs tabular-nums text-[var(--text)]">
                              {goals}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </Card>
        );
      })() : null}

      {activeTab === 'fixtures' ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-end gap-4">
            <SeasonSelector
              seasons={fixtureSeasons.map(({ season }) => season)}
              value={effectiveFixtureSeasonId}
              onChange={handleFixtureSeasonChange}
              allOptionLabel="All seasons"
              className="max-w-64"
            />
            <Select
              label="Competition"
              value={effectiveFixtureCompetitionId}
              onChange={(event) => handleFixtureCompetitionChange(event.target.value)}
              className="w-56"
            >
              <option value="all">All competitions</option>
              {fixtureCompetitionOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </Select>
            {showFixtureRoundFilter ? (
              <Select
                label="Round"
                value={effectiveFixtureRound}
                onChange={(event) => setFixtureRound(event.target.value)}
                className="w-48"
              >
                <option value="all">All rounds</option>
                {fixtureRoundOptions.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </Select>
            ) : null}
          </div>
          {teamFixtures.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--muted)]">
              No international fixtures recorded yet.
            </div>
          ) : visibleFixtureSeasons.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--muted)]">
              No matches match the selected filters.
            </div>
          ) : (
            visibleFixtureSeasons
              .map(({ season, fixtures }) => (
              <section key={season.id} className="space-y-2" aria-label={`Fixtures ${formatSeasonLabel(season.year)}`}>
                <h2 className="text-sm font-semibold text-[var(--text)]">{formatSeasonLabel(season.year)}</h2>
                <Card className="divide-y divide-[var(--border)]/60">
                  {fixtures.map((f) => {
                    const home = resolveTeamInfo(career, f.homeClubId);
                    const away = resolveTeamInfo(career, f.awayClubId);
                    const comp = career.competitions[f.competitionId];
                    const match = f.matchId ? season.matches[f.matchId] : null;
                    const formatted = formatMatchScore(match, f);
                    const outcome = getClubFixtureOutcome(nt.id, f, match);
                    const stageLabel = f.stage && (KNOCKOUT_STAGES as readonly string[]).includes(f.stage)
                      ? getFixtureStageLabel(f.stage)
                      : null;
                    const roundLabel = !stageLabel && comp && multiRoundCompetitionIds.has(f.competitionId) && hasFixtureRound(comp, f)
                      ? `Round ${f.round}`
                      : null;
                    return (
                      <div
                        key={f.id}
                        className="grid grid-cols-1 gap-2 px-4 py-3 text-sm sm:grid-cols-[minmax(0,11.5rem)_minmax(0,1fr)_4.5rem] sm:items-center sm:gap-3"
                      >
                        <div className="truncate text-xs text-[var(--muted)]">
                          <span className="tabular-nums">{f.date}</span> ·{' '}
                          {comp?.shortName ?? f.competitionId}
                          {stageLabel ?? roundLabel ? <> · {stageLabel ?? roundLabel}</> : null}
                        </div>
                        <div
                          data-testid="nt-fixture-matchup"
                          className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 font-medium"
                        >
                          <span className="flex min-w-0 items-center justify-end gap-2">
                            <span className="truncate text-right">{home?.name ?? f.homeClubId}</span>
                            <NationalTeamLogo country={home?.country} tier={home?.tier} size={20} />
                          </span>
                          <span
                            className={cn(
                              'inline-flex min-w-[4.5rem] items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-bold tabular-nums ring-1 ring-inset',
                              outcome
                                ? getClubScoreBadgeClasses(outcome)
                                : 'bg-[var(--surface-2)] text-[var(--text)] ring-[var(--border)]',
                            )}
                          >
                            <span>{formatted.score}</span>
                            {formatted.suffix ? (
                              <span className="text-[10px] font-semibold opacity-90">
                                {formatted.suffix}
                              </span>
                            ) : null}
                          </span>
                          <span className="flex min-w-0 items-center justify-start gap-2">
                            <NationalTeamLogo country={away?.country} tier={away?.tier} size={20} />
                            <span className="truncate text-left">{away?.name ?? f.awayClubId}</span>
                          </span>
                        </div>
                        <div className="sm:text-right">
                          {f.matchId ? (
                            <Link
                              to={`/matches/${f.matchId}`}
                              className="text-xs font-medium text-[var(--accent)] hover:underline"
                            >
                              Report
                            </Link>
                          ) : (
                            <span className="text-xs text-[var(--muted)]">Scheduled</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </Card>
              </section>
            ))
          )}
        </div>
      ) : null}

      {activeTab === 'honors' ? (
        <NationalTeamHonorsTab key={nt.id} career={career} honors={nt.honors} />
      ) : null}
    </div>
  );
}
