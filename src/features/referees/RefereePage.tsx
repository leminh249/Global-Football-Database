import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import {
  Card,
  DataTable,
  EmptyState,
  PageHeader,
  StatCard,
  buttonClasses,
} from '../../components/ui';
import type { DataTableColumn } from '../../components/ui';
import { ClubLogo, Flag } from '../../components/domain';
import { formatDate, formatSeasonLabel } from '../../domain/format';
import { currentSeason } from '../../domain/selectors';
import type { GameState, Match, Referee } from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import { getClubDisplay, getCountryDisplay } from '../display';
import { getRefereeStats } from '../queries';
import { getAgeInSeason } from '../season';

interface RecentMatchRow {
  match: Match;
  seasonYear: number;
}

function recentMatches(game: GameState, referee: Referee, limit = 20): RecentMatchRow[] {
  const rows: RecentMatchRow[] = [];

  for (const season of [...game.seasons].sort((a, b) => b.year - a.year)) {
    const matches = Object.values(season.matches)
      .filter((match) => match.refereeId === referee.id)
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
    for (const match of matches) {
      rows.push({ match, seasonYear: season.year });
      if (rows.length >= limit) return rows;
    }
  }

  return rows;
}

export function RefereePage() {
  const { refereeId } = useParams<{ refereeId: string }>();
  const game = useCareerStore((state) => state.career);
  const referee = game && refereeId ? game.referees[refereeId] ?? null : null;

  if (!game) return null;

  if (!referee) {
    return (
      <EmptyState
        title="Referee not found."
        description="This referee is not part of the loaded career."
        action={<Link to="/referees" className={buttonClasses()}>Back to referees</Link>}
      />
    );
  }

  const season = currentSeason(game);
  const country = getCountryDisplay(game, referee.nationalityId);
  const stats = getRefereeStats(game, referee.id);
  const recent = recentMatches(game, referee);

  const columns: Array<DataTableColumn<RecentMatchRow>> = [
    {
      key: 'date',
      header: 'Date',
      render: ({ match }) => (
        <Link
          to={`/matches/${match.id}`}
          className="whitespace-nowrap font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
        >
          {formatDate(match.date)}
        </Link>
      ),
    },
    {
      key: 'competition',
      header: 'Competition',
      render: ({ match }) => game.competitions[match.competitionId]?.shortName ?? 'Match',
    },
    {
      key: 'fixture',
      header: 'Match',
      render: ({ match }) => {
        const home = getClubDisplay(game, match.homeClubId);
        const away = getClubDisplay(game, match.awayClubId);
        return (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <ClubLogo club={home} size={18} />
            <span>{home.name}</span>
            <span className="font-semibold tabular-nums">
              {match.homeScore}–{match.awayScore}
            </span>
            <ClubLogo club={away} size={18} />
            <span>{away.name}</span>
          </span>
        );
      },
    },
    {
      key: 'season',
      header: 'Season',
      align: 'right',
      render: ({ seasonYear }) => formatSeasonLabel(seasonYear),
    },
    {
      key: 'cards',
      header: 'Yellow / Red',
      align: 'right',
      render: ({ match }) => {
        const yellow = match.stats.home.yellowCards + match.stats.away.yellowCards;
        const red = match.stats.home.redCards + match.stats.away.redCards;
        return `${yellow} / ${red}`;
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <div className="mt-1 flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)]">
          <Flag country={country} width={40} />
        </div>
        <PageHeader
          className="min-w-0 flex-1"
          eyebrow="Referee profile"
          title={referee.fullName}
          description={
            <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
              {referee.displayName !== referee.fullName ? (
                <>
                  <span>Known as {referee.displayName}</span>
                  <span aria-hidden="true" className="hidden sm:inline">·</span>
                </>
              ) : null}
              <span>age {getAgeInSeason(referee.birthDate, season)}</span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span className="inline-flex items-center gap-1.5">
                <Flag country={country} width={20} />
                {country.name}
              </span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span>Strictness {referee.strictness}</span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span>Consistency {referee.consistency}</span>
            </span>
          }
          actions={
            <Link to="/referees" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to referees
            </Link>
          }
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label="Matches" value={stats?.matches ?? 0} detail="Career appointments" />
        <StatCard label="Yellow cards" value={stats?.yellowCards ?? 0} detail="Career total" />
        <StatCard label="Red cards" value={stats?.redCards ?? 0} detail="Career total" />
        <StatCard label="Penalties" value={stats?.penalties ?? 0} detail="Career total" />
        <StatCard
          label="Cards/match"
          value={stats ? stats.cardsPerMatch.toFixed(2) : '0.00'}
          detail="Yellow plus red"
        />
      </div>

      <Card title="Recent matches">
        <DataTable
          caption={`${referee.displayName} recent matches`}
          columns={columns}
          rows={recent}
          getRowKey={({ match }) => match.id}
          emptyMessage="No matches refereed yet."
        />
      </Card>
    </div>
  );
}
