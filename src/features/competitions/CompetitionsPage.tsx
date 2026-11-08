import { ArrowUpRight, CalendarDays } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CompetitionLogo } from '../../components/domain';
import { Badge, PageHeader, ProgressBar, buttonClasses } from '../../components/ui';
import { currentSeason } from '../../domain/selectors';
import type { Competition, GameState, Season } from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import { getClubDisplay } from '../display';
import { getChampion, getCompetitionProgress, getCompetitionTable } from '../queries';

function CompetitionCard({
  game,
  season,
  competition,
}: {
  game: GameState;
  season: Season;
  competition: Competition;
}) {
  const progress = getCompetitionProgress(season, competition.id);
  const championId = getChampion(game, season.id, competition.id);
  const leaderId = championId ?? getCompetitionTable(season, competition.id)[0]?.clubId ?? null;
  const leader = leaderId ? getClubDisplay(game, leaderId).name : null;
  const leaderLabel = championId
    ? 'Champion'
    : competition.type === 'continental'
      ? 'League phase leader'
      : 'Leader';

  return (
    <Link
      to={`/competitions/${competition.id}`}
      className="group flex flex-col gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 transition-colors hover:border-[var(--accent)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <CompetitionLogo competition={competition} size={38} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-[var(--text)]">{competition.name}</p>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              {competition.teamCount} clubs
              {competition.tier ? ` · Tier ${competition.tier}` : ''}
            </p>
          </div>
        </div>
        <ArrowUpRight
          className="h-4 w-4 shrink-0 text-[var(--muted)] transition-colors group-hover:text-[var(--accent)]"
          aria-hidden="true"
        />
      </div>

      <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/50 px-3 py-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
          {leader ? leaderLabel : 'Season'}
        </span>
        <span className="min-w-0 truncate text-xs font-medium text-[var(--text)]">
          {leader ?? 'Not started'}
        </span>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between text-[11px] text-[var(--muted)]">
          <span>Fixtures played</span>
          <span className="tabular-nums">
            {progress.played}/{progress.total}
          </span>
        </div>
        <ProgressBar
          value={progress.played}
          max={Math.max(progress.total, 1)}
          label={`${competition.name} fixtures played`}
        />
      </div>
    </Link>
  );
}

function CompetitionGroup({
  title,
  description,
  competitions,
  game,
  season,
}: {
  title: string;
  description: string;
  competitions: Competition[];
  game: GameState;
  season: Season;
}) {
  if (competitions.length === 0) return null;

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold text-[var(--text)]">{title}</h2>
        <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{description}</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {competitions.map((competition) => (
          <CompetitionCard
            key={competition.id}
            game={game}
            season={season}
            competition={competition}
          />
        ))}
      </div>
    </section>
  );
}

export function CompetitionsPage() {
  const game = useCareerStore((state) => state.career);
  if (!game) return null;

  const season = currentSeason(game);
  const competitions = Object.values(game.competitions);
  const topDivisions = competitions
    .filter((competition) => competition.type === 'league' && competition.tier === 1)
    .sort((a, b) => a.name.localeCompare(b.name));
  const secondDivisions = competitions
    .filter((competition) => competition.type === 'league' && competition.tier === 2)
    .sort((a, b) => a.name.localeCompare(b.name));
  const domesticCups = competitions
    .filter((competition) => competition.type === 'domestic_cup' || competition.type === 'cup')
    .sort((a, b) => a.name.localeCompare(b.name));
  const superCups = competitions
    .filter((competition) => competition.type === 'domestic_super_cup' || competition.type === 'continental_super_cup')
    .sort((a, b) => a.name.localeCompare(b.name));
  const european = competitions
    .filter((competition) => competition.type === 'continental')
    .sort((a, b) => a.name.localeCompare(b.name));
  const youthCompetitions = competitions
    .filter((competition) => competition.type === 'youth')
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="space-y-8">
      <PageHeader
        title="Competitions"
        description="Domestic leagues, national cups, super cups, continental pyramids, and youth leagues across all 6 confederations."
        actions={
          <Link to="/fixtures" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
            Fixtures
          </Link>
        }
      />

      <CompetitionGroup
        title="Top divisions"
        description="First divisions across Europe, South America, North America, Asia, Africa, and Oceania."
        competitions={topDivisions}
        game={game}
        season={season}
      />

      <CompetitionGroup
        title="Second divisions"
        description="The second tier feeds three promoted clubs into each paired top division."
        competitions={secondDivisions}
        game={game}
        season={season}
      />

      <CompetitionGroup
        title="Domestic cups"
        description="Single-elimination national cups across all 29 active football nations."
        competitions={domesticCups}
        game={game}
        season={season}
      />

      <CompetitionGroup
        title="Super cups"
        description="Single-match season curtain-raisers contested by domestic and continental winners."
        competitions={superCups}
        game={game}
        season={season}
      />

      <CompetitionGroup
        title="Continental"
        description="UEFA, CONMEBOL, CONCACAF, AFC, CAF, and OFC club tournaments (Tier 1, Tier 2, and Tier 3)."
        competitions={european}
        game={game}
        season={season}
      />

      <CompetitionGroup
        title="Youth competitions"
        description="Continental Under-19 youth knockout leagues across all 6 confederations."
        competitions={youthCompetitions}
        game={game}
        season={season}
      />

      <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--muted)]">
        <Badge tone="info">New</Badge>
        Knockout ties are decided without away goals: extra time, then penalties.
      </div>
    </div>
  );
}
