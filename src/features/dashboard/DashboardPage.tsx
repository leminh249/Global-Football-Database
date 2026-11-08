import { ArrowRight, Globe, Trophy } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ClubLogo, Flag } from '../../components/domain';
import { Badge, Button, Card, PageHeader, ProgressBar, Select } from '../../components/ui';
import { cn, formatDate, formatMoney, formatSeasonLabel } from '../../domain/format';
import { currentSeason } from '../../domain/selectors';
import type { GameState, Season, Transfer } from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import { getClubDisplay, getCountryDisplay } from '../display';
import { getTransferClubName, getTransferPerson } from '../transfers/transferDisplay';
import {
  getChampion,
  getCompetitionTable,
  getFeaturedFixtures,
  getOffseasonProgress,
  getTopScorers,
  getTransferWindowStatus,
} from '../queries';

function StatCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <Card>
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
        {label}
      </p>
      <p className="mt-2 text-xl font-semibold tracking-tight text-[var(--text)]">{value}</p>
      <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{detail}</p>
    </Card>
  );
}

function TransferRows({
  game,
  transfers,
  emptyMessage,
  compact = false,
}: {
  game: GameState;
  transfers: Transfer[];
  emptyMessage: string;
  compact?: boolean;
}) {
  if (transfers.length === 0) {
    return <p className="text-sm text-[var(--muted)]">{emptyMessage}</p>;
  }

  return (
    <ul className="divide-y divide-[var(--border)]/60">
      {transfers.map((transfer) => {
        const person = getTransferPerson(game, transfer);
        const country = person.nationalityId ? getCountryDisplay(game, person.nationalityId) : null;
        const fromClub = transfer.fromClubId ? getClubDisplay(game, transfer.fromClubId) : null;
        const toClub = transfer.toClubId ? getClubDisplay(game, transfer.toClubId) : null;

        return (
          <li key={transfer.id} className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0">
              {person.profile ? (
                <Link
                  to={person.profile}
                  className="inline-flex max-w-full items-center gap-2 truncate text-sm font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
                >
                  {country ? <Flag country={country} width={20} /> : null}
                  <span className="truncate">{person.name}</span>
                </Link>
              ) : (
                <p className="inline-flex max-w-full items-center gap-2 truncate text-sm font-medium text-[var(--text)]">
                  {country ? <Flag country={country} width={20} /> : null}
                  <span className="truncate">{person.name}</span>
                </p>
              )}
              <p className={cn('mt-1 flex items-center gap-1.5 truncate text-xs text-[var(--muted)]', compact && 'max-w-56')}>
                {fromClub ? <ClubLogo club={fromClub} size={14} /> : null}
                <span className="truncate">{getTransferClubName(game, transfer.fromClubId)}</span>
                <span aria-hidden="true">→</span>
                {toClub ? <ClubLogo club={toClub} size={14} /> : null}
                <span className="truncate">{getTransferClubName(game, transfer.toClubId)}</span>
              </p>
            </div>
            <span className="shrink-0 text-xs font-medium tabular-nums text-[var(--muted)]">
              {transfer.fee > 0 ? formatMoney(transfer.fee) : 'Free'}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function LeagueTableCard({
  game,
  season,
  competitionId,
}: {
  game: GameState;
  season: Season;
  competitionId: string;
}) {
  const competition = game.competitions[competitionId];
  const rows = getCompetitionTable(season, competitionId);
  const visiblePositions = new Set<number>();

  for (let index = 0; index < Math.min(4, rows.length); index += 1) {
    visiblePositions.add(index);
  }
  for (let index = Math.max(0, rows.length - 2); index < rows.length; index += 1) {
    visiblePositions.add(index);
  }

  const visible = [...visiblePositions]
    .sort((a, b) => a - b)
    .map((index) => ({ position: index + 1, row: rows[index] }));

  return (
    <Card
      title={competition?.name ?? competitionId}
      actions={
        <Link
          to={`/competitions/${competitionId}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] transition-colors hover:text-[var(--accent-strong)]"
        >
          View league
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      }
    >
      {visible.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">No table data yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">{competition?.name ?? competitionId} standings</caption>
            <thead>
              <tr className="border-b border-[var(--border)] text-xs text-[var(--muted)]">
                <th scope="col" className="w-8 py-2 text-right font-medium">Pos</th>
                <th scope="col" className="py-2 pl-2 text-left font-medium">Club</th>
                <th scope="col" className="w-10 py-2 text-right font-medium">P</th>
                <th scope="col" className="w-12 py-2 text-right font-medium">GD</th>
                <th scope="col" className="w-12 py-2 text-right font-medium">Pts</th>
              </tr>
            </thead>
            <tbody>
              {visible.map(({ position, row }) => {
                const club = getClubDisplay(game, row.clubId);
                const goalDifference = row.goalsFor - row.goalsAgainst;

                return (
                  <tr key={row.clubId} className="border-b border-[var(--border)]/50 last:border-0">
                    <td className="py-2 text-right text-xs tabular-nums text-[var(--muted)]">{position}</td>
                    <td className="py-2 pl-2">
                      <Link
                        to={`/clubs/${row.clubId}`}
                        className="flex items-center gap-2 font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
                      >
                        <ClubLogo club={club} size={20} />
                        <span className="truncate">{club.name}</span>
                      </Link>
                    </td>
                    <td className="py-2 text-right tabular-nums text-[var(--muted)]">{row.played}</td>
                    <td className="py-2 text-right tabular-nums text-[var(--muted)]">
                      {goalDifference > 0 ? `+${goalDifference}` : goalDifference}
                    </td>
                    <td className="py-2 text-right font-semibold tabular-nums text-[var(--text)]">{row.points}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function FeaturedFixture({
  game,
  fixture,
}: {
  game: GameState;
  fixture: Season['fixtures'][number];
}) {
  const home = getClubDisplay(game, fixture.homeClubId);
  const away = getClubDisplay(game, fixture.awayClubId);
  const competition = game.competitions[fixture.competitionId];
  const completed = fixture.status === 'completed' && fixture.matchId !== null;
  const destination = completed
    ? `/matches/${fixture.matchId}`
    : `/competitions/${fixture.competitionId}`;

  return (
    <li>
      <Link
        to={destination}
        className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-[var(--surface-2)]"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
            <span>{competition?.shortName ?? 'Fixture'}</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">{formatDate(fixture.date)}</span>
          </div>
          <div className="mt-1 flex items-center gap-2">
            <ClubLogo club={home} size={20} />
            <span className="truncate text-sm font-medium text-[var(--text)]">{home.name}</span>
          </div>
        </div>

        <div className="flex min-w-14 flex-col items-center">
          <span className="text-base font-semibold tabular-nums text-[var(--text)]">
            {completed ? `${fixture.homeScore ?? 0}–${fixture.awayScore ?? 0}` : 'vs'}
          </span>
          <span className="mt-0.5 text-[10px] uppercase tracking-[0.12em] text-[var(--muted)]">
            {completed ? 'FT' : 'Scheduled'}
          </span>
        </div>

        <div className="flex min-w-0 items-center justify-end gap-2 text-right">
          <span className="truncate text-sm font-medium text-[var(--text)]">{away.name}</span>
          <ClubLogo club={away} size={20} />
        </div>
      </Link>
    </li>
  );
}

export function DashboardPage() {
  const game = useCareerStore((state) => state.career);
  const exitToCareerHub = useCareerStore((state) => state.exitToCareerHub);
  const currentWorldName = useCareerStore((state) => state.currentWorldName);
  const navigate = useNavigate();
  const [scorerCompetitionId, setScorerCompetitionId] = useState('all');
  if (!game) return null;

  const season = currentSeason(game);
  const transferStatus = getTransferWindowStatus(season);
  const fixturesPlayed = season.fixtures.filter((fixture) => fixture.status === 'completed').length;
  const featured = getFeaturedFixtures(game, season, season.currentWeek, 6);
  const scorers = getTopScorers(
    game,
    season.id,
    scorerCompetitionId === 'all' ? undefined : scorerCompetitionId,
    8,
  );
  const transfers = [...season.transfers]
    .sort((a, b) => b.week - a.week || b.id.localeCompare(a.id))
    .slice(0, 8);
  const domesticCompetitions = Object.values(game.competitions)
    .filter((competition) => competition.type === 'league')
    .sort((a, b) => (a.tier ?? 0) - (b.tier ?? 0) || a.name.localeCompare(b.name));
  const allCompetitions = Object.values(game.competitions)
    .sort((a, b) => (a.type === b.type ? 0 : a.type === 'league' ? -1 : 1) || a.name.localeCompare(b.name));
  const offseason = season.phase === 'offseason';
  const offseasonProgress = getOffseasonProgress(season);
  const phaseDescription = offseason
    ? `Off-season week ${season.offseasonWeek} of ${offseasonProgress.total}`
    : `Week ${season.currentWeek} · Regular season`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        eyebrow={formatSeasonLabel(season.year)}
        description={phaseDescription}
        actions={
          <div className="flex items-center gap-2">
            {currentWorldName ? (
              <Badge tone="neutral" className="hidden sm:inline-flex text-xs">
                {currentWorldName}
              </Badge>
            ) : null}
            <Button
              variant="secondary"
              onClick={() => {
                exitToCareerHub();
                navigate('/welcome');
              }}
              className="inline-flex items-center gap-1.5"
            >
              <Globe className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              Đổi World
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          label="Season"
          value={offseason ? 'Off-season' : `Week ${season.currentWeek}`}
          detail={`${season.phase === 'offseason' ? 'Off-season' : 'Regular season'} · ${fixturesPlayed} of ${season.fixtures.length} fixtures played`}
        />
        <StatCard
          label="Transfer window"
          value={transferStatus.label}
          detail={transferStatus.open ? 'Clubs can complete moves this week' : 'Mid-season window runs from week 18 to 21'}
        />
        <StatCard
          label="Career"
          value={`${Object.keys(game.clubs).length} clubs`}
          detail={`${Object.keys(game.players).length} players · ${game.seasons.length} seasons · Seed ${game.seed}`}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          {offseason ? (
            <Card
              title="Off-season"
              actions={
                <Badge tone={offseasonProgress.complete ? 'success' : 'info'}>
                  {offseasonProgress.complete ? 'Complete' : 'In progress'}
                </Badge>
              }
            >
              <div className="space-y-4">
                <div>
                  <div className="mb-2 flex items-center justify-between text-xs text-[var(--muted)]">
                    <span>Off-season week</span>
                    <span className="tabular-nums">
                      {offseasonProgress.week}/{offseasonProgress.total}
                    </span>
                  </div>
                  <ProgressBar
                    value={offseasonProgress.week}
                    max={offseasonProgress.total}
                    label="Off-season progress"
                  />
                </div>
                <p className="text-sm text-[var(--text)]">
                  Next: <span className="font-medium">{offseasonProgress.complete ? 'Start next season' : 'Advance off-season week'}</span>
                </p>
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                    Latest moves
                  </p>
                  <TransferRows
                    game={game}
                    transfers={transfers.slice(0, 3)}
                    emptyMessage="No moves yet."
                    compact
                  />
                </div>
              </div>
            </Card>
          ) : (
            <Card
              title="Featured this week"
              actions={
                <Link
                  to="/fixtures"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] transition-colors hover:text-[var(--accent-strong)]"
                >
                  All fixtures
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              }
            >
              {featured.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">No fixtures scheduled.</p>
              ) : (
                <ul className="divide-y divide-[var(--border)]/60">
                  {featured.map((fixture) => (
                    <FeaturedFixture key={fixture.id} game={game} fixture={fixture} />
                  ))}
                </ul>
              )}
            </Card>
          )}

          {offseason ? (
            <Card title="Season review">
              <ul className="grid gap-3 sm:grid-cols-2">
                {allCompetitions.map((competition) => {
                  const championId = getChampion(game, season.id, competition.id);
                  const champion = championId
                    ? getClubDisplay(game, championId).name
                    : 'Not decided';

                  return (
                    <li
                      key={competition.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/50 px-3 py-2.5"
                    >
                      <span className="min-w-0 truncate text-xs text-[var(--muted)]">
                        {competition.name}
                      </span>
                      <span className="shrink-0 text-xs font-semibold text-[var(--text)]">
                        {champion}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Card>
          ) : null}

          {domesticCompetitions.map((competition) => (
            <LeagueTableCard
              key={competition.id}
              game={game}
              season={season}
              competitionId={competition.id}
            />
          ))}
        </div>

        <div className="min-w-0 space-y-6">
          <Card
            title="Top scorers"
            actions={<Trophy className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />}
          >
            <div className="mb-3">
              <Select
                label="Top scorers competition"
                value={scorerCompetitionId}
                onChange={(event) => setScorerCompetitionId(event.target.value)}
              >
                <option value="all">All competitions</option>
                {allCompetitions.map((competition) => (
                  <option key={competition.id} value={competition.id}>
                    {competition.name}
                  </option>
                ))}
              </Select>
            </div>
            {scorers.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">No goals scored yet.</p>
            ) : (
              <ol className="divide-y divide-[var(--border)]/60">
                {scorers.map((scorer, index) => {
                  const club = scorer.clubId ? getClubDisplay(game, scorer.clubId) : null;
                  const player = game.players[scorer.playerId];
                  const country = player ? getCountryDisplay(game, player.nationalityId) : null;

                  return (
                    <li key={scorer.playerId} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                      <span className="w-5 shrink-0 text-right text-xs tabular-nums text-[var(--muted)]">
                        {index + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <Link
                          to={`/players/${scorer.playerId}`}
                          className="inline-flex max-w-full items-center gap-2 truncate text-sm font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
                        >
                          {country ? <Flag country={country} width={20} /> : null}
                          <span className="truncate">{scorer.name}</span>
                        </Link>
                        <div className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-[var(--muted)]">
                          {club ? <ClubLogo club={club} size={14} /> : null}
                          <span className="truncate">{club?.shortName ?? 'Free agent'}</span>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-sm font-semibold tabular-nums text-[var(--text)]">{scorer.goals}G</p>
                        <p className="text-[11px] tabular-nums text-[var(--muted)]">{scorer.assists}A</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>

          <Card
            title="Latest transfers"
            actions={
              <Link
                to="/transfers"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] transition-colors hover:text-[var(--accent-strong)]"
              >
                All transfers
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            }
          >
            <TransferRows game={game} transfers={transfers} emptyMessage="No transfers yet" />
          </Card>
        </div>
      </div>
    </div>
  );
}
