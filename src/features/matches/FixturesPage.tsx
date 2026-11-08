import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClubLogo, CompetitionLogo } from '../../components/domain';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  Select,
} from '../../components/ui';
import { formatDate, formatSeasonLabel } from '../../domain/format';
import { currentSeason } from '../../domain/selectors';
import type { Fixture, GameState } from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import { getClubDisplay } from '../display';
import { getFilteredFixtures } from '../queries';

const PAGE_STEP = 100;
const WEEKS = Array.from({ length: 34 }, (_, index) => index + 1);

function groupByDate(fixtures: Fixture[]): Array<{ date: string; fixtures: Fixture[] }> {
  const groups = new Map<string, Fixture[]>();
  for (const fixture of fixtures) {
    const group = groups.get(fixture.date);
    if (group) group.push(fixture);
    else groups.set(fixture.date, [fixture]);
  }
  return [...groups].map(([date, rows]) => ({ date, fixtures: rows }));
}

function FixtureRow({ game, fixture }: { game: GameState; fixture: Fixture }) {
  const home = getClubDisplay(game, fixture.homeClubId);
  const away = getClubDisplay(game, fixture.awayClubId);
  const competition = game.competitions[fixture.competitionId];
  const completed = fixture.status === 'completed';
  const score = fixture.homeScore !== null && fixture.awayScore !== null
    ? `${fixture.homeScore}–${fixture.awayScore}`
    : 'vs';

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
        <Badge tone={completed ? 'success' : 'neutral'}>
          {completed ? 'Completed' : 'Scheduled'}
        </Badge>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
        <div className="flex min-w-0 items-center justify-end gap-2 text-right">
          <Link
            to={`/clubs/${fixture.homeClubId}`}
            className="line-clamp-2 text-sm font-medium leading-5 text-[var(--text)] transition-colors hover:text-[var(--accent)]"
          >
            {home.name}
          </Link>
          <ClubLogo club={home} size={22} />
        </div>
        {completed && fixture.matchId ? (
          <Link
            to={`/matches/${fixture.matchId}`}
            aria-label={`View match: ${home.name} ${score} ${away.name}`}
            className="inline-flex min-w-14 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-sm font-semibold tabular-nums text-[var(--text)] transition-colors hover:border-[var(--accent)]/60 hover:text-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            {score}
          </Link>
        ) : (
          <span className="inline-flex min-w-14 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            {score}
          </span>
        )}
        <div className="flex min-w-0 items-center gap-2">
          <ClubLogo club={away} size={22} />
          <Link
            to={`/clubs/${fixture.awayClubId}`}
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
  const [limit, setLimit] = useState(PAGE_STEP);

  const seasons = useMemo(
    () => [...(game?.seasons ?? [])].sort((a, b) => b.year - a.year || a.id.localeCompare(b.id)),
    [game?.seasons],
  );
  const competitions = useMemo(
    () => Object.values(game?.competitions ?? {}).sort((a, b) => a.name.localeCompare(b.name)),
    [game?.competitions],
  );
  const clubs = useMemo(
    () => Object.values(game?.clubs ?? {}).sort((a, b) => a.name.localeCompare(b.name)),
    [game?.clubs],
  );

  if (!game) return null;

  const season = seasons.find((candidate) => candidate.id === seasonId) ?? currentSeason(game);
  const weeks = [...new Set([...WEEKS, ...season.fixtures.map((fixture) => fixture.week)])]
    .sort((a, b) => a - b);
  const effectiveWeek = week === null
    ? (season.phase === 'regular' && season.currentWeek >= 1 && season.currentWeek <= 34
      ? season.currentWeek
      : 'all')
    : week;
  const fixtures = getFilteredFixtures(game, {
    seasonId: season.id,
    competitionId: competitionId === 'all' ? undefined : competitionId,
    week: effectiveWeek === 'all' ? undefined : effectiveWeek,
    clubId: clubId === 'all' ? undefined : clubId,
  });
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
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Select
            label="Season"
            value={season.id}
            onChange={(event) => {
              setSeasonId(event.target.value);
              setWeek(null);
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
          <Select
            label="Competition"
            value={competitionId}
            onChange={(event) => {
              setCompetitionId(event.target.value);
              resetVisible();
            }}
          >
            <option value="all">All competitions</option>
            {competitions.map((competition) => (
              <option key={competition.id} value={competition.id}>{competition.name}</option>
            ))}
          </Select>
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
          <Select
            label="Club"
            value={clubId}
            onChange={(event) => {
              setClubId(event.target.value);
              resetVisible();
            }}
          >
            <option value="all">All clubs</option>
            {clubs.map((club) => (
              <option key={club.id} value={club.id}>{club.name}</option>
            ))}
          </Select>
        </div>
        <p className="mt-4 text-xs text-[var(--muted)]">
          Showing {visibleFixtures.length} of {fixtures.length} fixtures
        </p>
      </Card>

      {fixtures.length === 0 ? (
        <EmptyState
          title="No fixtures match these filters."
          description="Try another season, competition, week, or club."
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
                  <FixtureRow key={fixture.id} game={game} fixture={fixture} />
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
