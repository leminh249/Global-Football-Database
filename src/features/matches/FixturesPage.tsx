import { useDeferredValue, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import X from 'lucide-react/icons/x';
import { ClubLogo, CompetitionLogo, Flag, NationalTeamLogo } from '../../components/domain';
import {
  Badge,
  Button,
  Card,
  Combobox,
  EmptyState,
  Input,
  PageHeader,
  Select,
} from '../../components/ui';
import { formatDate, formatSeasonLabel } from '../../domain/format';
import { currentSeason } from '../../domain/selectors';
import { isNationalTeamId } from '../../domain/teams';
import type { Fixture, FixtureStage, GameState, Match } from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import { getClubDisplay, getCountryDisplay, getFixtureStageLabel, getFixtureVenueLabel, getTeamHref } from '../display';
import { getFilteredFixtures } from '../queries';
import { formatMatchScore } from './scoreFormat';
import { getFixtureTeamOptions } from './fixtureTeams';

const PAGE_STEP = 100;
const WEEKS = Array.from({ length: 34 }, (_, index) => index + 1);
const STAGE_OPTIONS: FixtureStage[] = [
  'group_stage', 'preliminary', 'round_of_32', 'playoff', 'round_of_16',
  'quarter_final', 'semi_final', 'third_place', 'final',
];

function groupByDate(fixtures: Fixture[]): Array<{ date: string; fixtures: Fixture[] }> {
  const groups = new Map<string, Fixture[]>();
  for (const fixture of fixtures) {
    const group = groups.get(fixture.date);
    if (group) group.push(fixture);
    else groups.set(fixture.date, [fixture]);
  }
  return [...groups].map(([date, rows]) => ({ date, fixtures: rows }));
}

function FixtureRow({
  game,
  fixture,
  match,
}: {
  game: GameState;
  fixture: Fixture;
  match?: Match | null;
}) {
  const home = getClubDisplay(game, fixture.homeClubId);
  const away = getClubDisplay(game, fixture.awayClubId);
  const homeNt = isNationalTeamId(fixture.homeClubId)
    ? game.nationalTeams?.[fixture.homeClubId]
    : undefined;
  const awayNt = isNationalTeamId(fixture.awayClubId)
    ? game.nationalTeams?.[fixture.awayClubId]
    : undefined;
  const competition = game.competitions[fixture.competitionId];
  const completed = fixture.status === 'completed';
  const formatted = formatMatchScore(match, fixture);
  const venue = getFixtureVenueLabel(game, fixture);

  return (
    <li className="px-4 py-3">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-[var(--muted)]">
        {competition ? (
          <span className="inline-flex items-center gap-1.5">
            <CompetitionLogo competition={competition} size={16} />
            {competition.shortName || competition.name}
          </span>
        ) : null}
        <span aria-hidden="true">·</span>
        <span>Week {fixture.week}</span>
        {fixture.isInternational && getFixtureStageLabel(fixture.stage) ? (
          <>
            <span aria-hidden="true">·</span>
            <span>{getFixtureStageLabel(fixture.stage)}</span>
          </>
        ) : null}
        {venue ? <span>· {venue}</span> : null}
        <Badge tone={completed ? 'success' : 'neutral'}>
          {completed ? 'Completed' : 'Scheduled'}
        </Badge>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
        <div className="flex min-w-0 items-center justify-end gap-2 text-right">
          <Link
            to={getTeamHref(fixture.homeClubId)}
            className="line-clamp-2 text-sm font-medium leading-5 text-[var(--text)] transition-colors hover:text-[var(--accent)]"
          >
            {home.name}
          </Link>
          {homeNt ? (
            <NationalTeamLogo
              country={getCountryDisplay(game, homeNt.countryId)}
              tier={homeNt.tier}
              size={20}
            />
          ) : (
            <ClubLogo club={home} size={22} />
          )}
        </div>
        {completed && fixture.matchId ? (
          <Link
            to={`/matches/${fixture.matchId}`}
            aria-label={`View match: ${home.name} ${formatted.display} ${away.name}`}
            className="inline-flex min-w-14 flex-col items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 text-center transition-colors hover:border-[var(--accent)]/60 hover:text-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <span className="text-sm font-semibold leading-tight tabular-nums text-[var(--text)]">
              {formatted.score}
            </span>
            {formatted.suffix ? (
              <span className="mt-0.5 text-[10px] font-semibold leading-none tabular-nums text-[var(--muted)]">
                {formatted.suffix}
              </span>
            ) : null}
          </Link>
        ) : (
          <span className="inline-flex min-w-14 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            {formatted.score}
          </span>
        )}
        <div className="flex min-w-0 items-center gap-2">
          {awayNt ? (
            <NationalTeamLogo
              country={getCountryDisplay(game, awayNt.countryId)}
              tier={awayNt.tier}
              size={20}
            />
          ) : (
            <ClubLogo club={away} size={22} />
          )}
          <Link
            to={getTeamHref(fixture.awayClubId)}
            className="line-clamp-2 text-sm font-medium leading-5 text-[var(--text)] transition-colors hover:text-[var(--accent)]"
          >
            {away.name}
          </Link>
        </div>
      </div>
    </li>
  );
}

export function FixturesPage() {
  const game = useCareerStore((state) => state.career);
  const [seasonId, setSeasonId] = useState('');
  const [competitionId, setCompetitionId] = useState('all');
  const [week, setWeek] = useState<number | 'all' | null>(null);
  const [clubId, setClubId] = useState('all');
  const [stage, setStage] = useState<FixtureStage | 'all'>('all');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [limit, setLimit] = useState(PAGE_STEP);

  const seasons = useMemo(
    () => [...(game?.seasons ?? [])].sort((a, b) => b.year - a.year || a.id.localeCompare(b.id)),
    [game?.seasons],
  );
  const competitions = useMemo(
    () => Object.values(game?.competitions ?? {}).sort((a, b) => a.name.localeCompare(b.name)),
    [game?.competitions],
  );

  const competitionOptions = useMemo(
    () =>
      competitions.map((comp) => {
        const country = comp.countryId ? game?.countries[comp.countryId] : null;
        return {
          value: comp.id,
          label: comp.name,
          sublabel: country?.name,
          icon: country ? <Flag country={country} width={20} /> : undefined,
          keywords: [comp.shortName, country?.name ?? ''].filter(Boolean),
        };
      }),
    [competitions, game?.countries],
  );

  const teamOptions = useMemo(() => {
    if (!game) return [];
    const selectedSeason = seasons.find((candidate) => candidate.id === seasonId) ?? currentSeason(game);
    return getFixtureTeamOptions(game, selectedSeason, competitionId === 'all' ? undefined : competitionId);
  }, [game, seasons, seasonId, competitionId]);

  const season = useMemo(
    () => (game ? (seasons.find((candidate) => candidate.id === seasonId) ?? currentSeason(game)) : null),
    [game, seasons, seasonId],
  );
  const effectiveWeek = week === null
    ? (season && season.phase === 'regular' && season.currentWeek >= 1 && season.currentWeek <= 34
      ? season.currentWeek
      : 'all')
    : week;
  const weeks = useMemo(() => {
    if (!season) return WEEKS;
    const weekSet = new Set<number>(WEEKS);
    for (let i = 0; i < season.fixtures.length; i += 1) weekSet.add(season.fixtures[i].week);
    return [...weekSet].sort((a, b) => a - b);
  }, [season]);
  const fixtures = useMemo(() => {
    if (!game || !season) return [];
    return getFilteredFixtures(game, {
      seasonId: season.id,
      competitionId: competitionId === 'all' ? undefined : competitionId,
      week: effectiveWeek === 'all' ? undefined : effectiveWeek,
      clubId: clubId === 'all' ? undefined : clubId,
      stage: stage === 'all' ? undefined : stage,
      search: deferredSearch.trim() || undefined,
    });
  }, [game, season, competitionId, effectiveWeek, clubId, stage, deferredSearch]);

  if (!game || !season) return null;

  const activeFilters: Array<{ label: string; onRemove: () => void }> = [];
  if (competitionId !== 'all') {
    const comp = game.competitions[competitionId];
    activeFilters.push({
      label: `Competition: ${comp?.name ?? competitionId}`,
      onRemove: () => { setCompetitionId('all'); setClubId('all'); setLimit(PAGE_STEP); },
    });
  }
  if (clubId !== 'all') {
    const c = getClubDisplay(game, clubId);
    activeFilters.push({
      label: `Team: ${c.name}`,
      onRemove: () => { setClubId('all'); setLimit(PAGE_STEP); },
    });
  }
  if (effectiveWeek !== 'all') {
    activeFilters.push({
      label: `Week ${effectiveWeek}`,
      onRemove: () => { setWeek('all'); setLimit(PAGE_STEP); },
    });
  }
  if (stage !== 'all') {
    activeFilters.push({
      label: `Round: ${getFixtureStageLabel(stage) ?? stage}`,
      onRemove: () => { setStage('all'); setLimit(PAGE_STEP); },
    });
  }
  if (search.trim()) {
    activeFilters.push({
      label: `Search: ${search.trim()}`,
      onRemove: () => { setSearch(''); setLimit(PAGE_STEP); },
    });
  }

  const visibleFixtures = fixtures.slice(0, limit);
  const groups = groupByDate(visibleFixtures);

  function resetVisible() {
    setLimit(PAGE_STEP);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fixtures"
        description={`${formatSeasonLabel(season.year)} schedule and results. Completed matches open the full timeline, lineups, and statistics.`}
      />

      <Card>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
          <Select
            label="Season"
            value={season.id}
            onChange={(event) => {
              setSeasonId(event.target.value);
              setWeek('all');
              setClubId('all');
              resetVisible();
            }}
          >
            {seasons.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {formatSeasonLabel(candidate.year)}
                {candidate.id === game.currentSeasonId ? ' (current)' : ''}
              </option>
            ))}
          </Select>
          <Combobox
            label="Competition"
            value={competitionId}
            allOptionLabel="All competitions"
            placeholder="Search competition..."
            options={competitionOptions}
            onChange={(val) => {
              setCompetitionId(val);
              setClubId('all');
              setWeek('all');
              resetVisible();
            }}
          />
          <Select
            label="Week"
            value={String(effectiveWeek)}
            onChange={(event) => {
              const value = event.target.value;
              setWeek(value === 'all' ? 'all' : Number(value));
              resetVisible();
            }}
          >
            <option value="all">All weeks</option>
            {weeks.map((value) => (
              <option key={value} value={value}>Week {value}</option>
            ))}
          </Select>
          <Combobox
            label="Team"
            value={clubId}
            allOptionLabel="All teams"
            placeholder="Search club or national team..."
            options={teamOptions}
            onChange={(val) => {
              setClubId(val);
              setWeek('all');
              resetVisible();
            }}
          />
          <Select
            label="Stage / round"
            value={stage}
            onChange={(event) => {
              setStage(event.target.value as FixtureStage | 'all');
              resetVisible();
            }}
          >
            <option value="all">All rounds</option>
            {STAGE_OPTIONS.map((option) => (
              <option key={option} value={option}>{getFixtureStageLabel(option)}</option>
            ))}
          </Select>
          <Input
            label="Search fixtures"
            type="search"
            value={search}
            placeholder="Team, competition, or round..."
            onChange={(event) => {
              setSearch(event.target.value);
              resetVisible();
            }}
          />
        </div>

        {activeFilters.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
            <span className="text-xs font-medium text-[var(--muted)]">Active filters:</span>
            {activeFilters.map((filter, i) => (
              <span
                key={i}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 text-xs text-[var(--text)]"
              >
                <span>{filter.label}</span>
                <button
                  type="button"
                  onClick={filter.onRemove}
                  aria-label={`Remove filter: ${filter.label}`}
                  className="rounded p-0.5 text-[var(--muted)] hover:text-[var(--danger)] transition-colors focus:outline-none"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={() => {
                setCompetitionId('all');
                setClubId('all');
                setWeek('all');
                setStage('all');
                setSearch('');
                resetVisible();
              }}
              className="ml-1 text-xs text-[var(--accent)] hover:underline focus:outline-none cursor-pointer"
            >
              Clear all
            </button>
          </div>
        )}
        <p className="mt-4 text-xs text-[var(--muted)]">
          Showing {visibleFixtures.length} of {fixtures.length} fixtures
        </p>
      </Card>

      {fixtures.length === 0 ? (
        <EmptyState
          title="No fixtures match these filters."
          description="Try another season, competition, week, club, round, or search term."
        />
      ) : (
        <div className="space-y-5">
          {groups.map((group) => (
            <section key={group.date} aria-label={formatDate(group.date)}>
              <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
                {formatDate(group.date)}
              </h2>
              <ul
                aria-label={`Fixtures for ${formatDate(group.date)}`}
                className="divide-y divide-[var(--border)]/60 rounded-xl border border-[var(--border)] bg-[var(--surface)]"
              >
                {group.fixtures.map((fixture) => (
                  <FixtureRow
                    key={fixture.id}
                    game={game}
                    fixture={fixture}
                    match={fixture.matchId ? season.matches[fixture.matchId] : null}
                  />
                ))}
              </ul>
            </section>
          ))}
          {visibleFixtures.length < fixtures.length ? (
            <div className="flex justify-center">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setLimit((current) => current + PAGE_STEP)}
              >
                Show {Math.min(PAGE_STEP, fixtures.length - visibleFixtures.length)} more
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
