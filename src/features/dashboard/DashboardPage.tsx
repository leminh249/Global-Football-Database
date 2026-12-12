import ArrowRight from 'lucide-react/icons/arrow-right';
import Globe from 'lucide-react/icons/globe';
import Trophy from 'lucide-react/icons/trophy';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ClubLogo, Flag } from '../../components/domain';
import { Badge, Button, Card, Combobox, PageHeader, ProgressBar } from '../../components/ui';
import { cn, formatDate, formatMoney, formatSeasonLabel } from '../../domain/format';
import { currentSeason } from '../../domain/selectors';
import type { GameState, Match, Season, Standing, Transfer } from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import { getClubDisplay, getCountryDisplay } from '../display';
import { formatMatchScore } from '../matches/scoreFormat';
import { getTransferClubName, getTransferPerson } from '../transfers/transferDisplay';
import {
  buildDashboardModel,
  getMatchScorers,
  readStoredFocusLeague,
  writeStoredFocusLeague,
  type DashboardModel,
} from './dashboardModel';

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
                  <span className="truncate" title={person.name}>{person.name}</span>
                </Link>
              ) : (
                <p className="inline-flex max-w-full items-center gap-2 truncate text-sm font-medium text-[var(--text)]">
                  {country ? <Flag country={country} width={20} /> : null}
                  <span className="truncate" title={person.name}>{person.name}</span>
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

function LeadStory({ game, model, offseason }: { game: GameState; model: DashboardModel; offseason: boolean }) {
  const { leadMatch, leadFixture, championId, focusCompetition, focusTable } = model;

  if (offseason) {
    const champion = championId ? getClubDisplay(game, championId) : null;
    const championRow = championId ? focusTable.find((row) => row.clubId === championId) : null;

    return (
      <article
        aria-label="Lead story"
        className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]"
      >
        <div className="border-b border-[var(--border)] px-5 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">Season complete</p>
        </div>
        {champion ? (
          <>
            <div className="lead-body flex items-center gap-4 px-5 py-6">
              <ClubLogo club={champion} size={56} />
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">Champions</p>
                <p className="truncate text-2xl font-semibold tracking-tight text-[var(--text)]" title={champion.name}>
                  {champion.name}
                </p>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {championRow ? `${championRow.points} pts · ${championRow.played} played` : focusCompetition?.name}
                </p>
              </div>
            </div>
            {focusCompetition ? (
              <div className="border-t border-[var(--border)] px-5 py-3">
                <Link
                  to={`/competitions/${focusCompetition.id}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] transition-colors hover:text-[var(--accent-strong)]"
                >
                  View league
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            ) : null}
          </>
        ) : (
          <div className="lead-body px-5 py-6">
            <h2 className="text-lg font-semibold text-[var(--text)]">Season complete</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">No champion decided for the focus league.</p>
          </div>
        )}
      </article>
    );
  }

  if (!leadMatch && !leadFixture) {
    return (
      <article aria-label="Lead story" className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <p className="text-sm text-[var(--muted)]">No matches or fixtures yet.</p>
      </article>
    );
  }

  const fixture = leadMatch ?? leadFixture!;
  const home = getClubDisplay(game, fixture.homeClubId);
  const away = getClubDisplay(game, fixture.awayClubId);
  const competition = game.competitions[fixture.competitionId];
  const scorers = leadMatch ? getMatchScorers(game, leadMatch) : { home: [], away: [] };
  const destination = leadMatch ? `/matches/${leadMatch.id}` : `/competitions/${fixture.competitionId}`;
  const kicker = leadMatch ? 'FT' : 'Next up';

  return (
    <article
      aria-label="Lead story"
      className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-[var(--border)] px-5 py-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">{kicker}</p>
        <p className="text-xs text-[var(--muted)]">
          {competition?.shortName ?? 'Fixture'} · Week {fixture.week} · {formatDate(fixture.date)}
        </p>
      </div>

      <div className="lead-body px-5 py-6">
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
          <div className="flex min-w-0 flex-col items-center gap-2 text-center">
            <ClubLogo club={home} size={40} />
            <span className="max-w-full truncate text-sm font-medium text-[var(--text)]" title={home.name}>
              {home.name}
            </span>
          </div>

          <div className="flex flex-col items-center">
            <span
              className={cn(
                'lead-score font-semibold tabular-nums tracking-tight text-[var(--text)]',
                leadMatch ? 'text-4xl sm:text-5xl' : 'text-3xl text-[var(--muted)]',
              )}
            >
              {leadMatch ? `${leadMatch.homeScore}–${leadMatch.awayScore}` : 'v'}
            </span>
            {leadMatch ? (() => {
              const formatted = formatMatchScore(leadMatch);
              return formatted.suffix ? (
                <span className="mt-1 text-xs font-semibold tabular-nums text-[var(--muted)]">
                  {formatted.suffix}
                </span>
              ) : null;
            })() : null}
          </div>

          <div className="flex min-w-0 flex-col items-center gap-2 text-center">
            <ClubLogo club={away} size={40} />
            <span className="max-w-full truncate text-sm font-medium text-[var(--text)]" title={away.name}>
              {away.name}
            </span>
          </div>
        </div>

        {scorers.home.length > 0 || scorers.away.length > 0 ? (
          <div className="mt-5 grid grid-cols-[minmax(0,1fr)_2.5rem_minmax(0,1fr)] gap-3" aria-label="Goal scorers">
            <ul className="space-y-1 text-right">
              {scorers.home.map((scorer) => (
                <li key={scorer.playerId} className="text-xs">
                  <span className="font-medium text-[var(--text)]">{scorer.name}</span>{' '}
                  <span className="tabular-nums text-[var(--muted)]">{scorer.minutes.join(' ')}</span>
                </li>
              ))}
            </ul>
            <span aria-hidden="true" />
            <ul className="space-y-1 text-left">
              {scorers.away.map((scorer) => (
                <li key={scorer.playerId} className="text-xs">
                  <span className="font-medium text-[var(--text)]">{scorer.name}</span>{' '}
                  <span className="tabular-nums text-[var(--muted)]">{scorer.minutes.join(' ')}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      <div className="border-t border-[var(--border)] px-5 py-3">
        <Link
          to={destination}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] transition-colors hover:text-[var(--accent-strong)]"
        >
          {leadMatch ? 'Match report' : 'View competition'}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

function LastResults({ game, week, results }: { game: GameState; week: number | null; results: Match[] }) {
  return (
    <Card
      title="Last results"
      actions={
        <div className="flex items-center gap-3">
          {week !== null ? <span className="text-xs tabular-nums text-[var(--muted)]">Week {week}</span> : null}
          <Link
            to="/fixtures"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] transition-colors hover:text-[var(--accent-strong)]"
          >
            All fixtures
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      }
    >
      {results.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">No matches played yet.</p>
      ) : (
        <ul className="divide-y divide-[var(--border)]/60">
          {results.map((match) => {
            const home = getClubDisplay(game, match.homeClubId);
            const away = getClubDisplay(game, match.awayClubId);
            const competition = game.competitions[match.competitionId];

            return (
              <li key={match.id}>
                <Link
                  to={`/matches/${match.id}`}
                  className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-[var(--surface-2)]"
                >
                  <div className="flex min-w-0 items-center justify-end gap-2 text-right">
                    <span className="truncate text-sm font-medium text-[var(--text)]" title={home.name}>{home.name}</span>
                    <ClubLogo club={home} size={20} />
                  </div>
                  <div className="flex flex-col items-center">
                    {(() => {
                      const formatted = formatMatchScore(match);
                      return (
                        <>
                          <span className="text-sm font-semibold tabular-nums text-[var(--text)]">
                            {formatted.score}
                          </span>
                          {formatted.suffix ? (
                            <span className="text-[10px] font-semibold tabular-nums text-[var(--accent)]">
                              {formatted.suffix}
                            </span>
                          ) : null}
                        </>
                      );
                    })()}
                    <span className="mt-0.5 text-[10px] uppercase tracking-[0.12em] text-[var(--muted)]">
                      {competition?.shortName ?? 'FT'}
                    </span>
                  </div>
                  <div className="flex min-w-0 items-center gap-2">
                    <ClubLogo club={away} size={20} />
                    <span className="truncate text-sm font-medium text-[var(--text)]" title={away.name}>{away.name}</span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function NextUp({ game, upcoming }: { game: GameState; upcoming: Season['fixtures'] }) {
  const week = upcoming[0]?.week;

  return (
    <Card
      title="Next up"
      actions={
        <div className="flex items-center gap-3">
          {week !== undefined ? <span className="text-xs tabular-nums text-[var(--muted)]">Week {week}</span> : null}
          <Link
            to="/fixtures"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] transition-colors hover:text-[var(--accent-strong)]"
          >
            All fixtures
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      }
    >
      {upcoming.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">No fixtures scheduled.</p>
      ) : (
        <ul className="divide-y divide-[var(--border)]/60">
          {upcoming.map((fixture) => {
            const home = getClubDisplay(game, fixture.homeClubId);
            const away = getClubDisplay(game, fixture.awayClubId);
            const competition = game.competitions[fixture.competitionId];

            return (
              <li key={fixture.id}>
                <Link
                  to={`/competitions/${fixture.competitionId}`}
                  className="block rounded-lg px-2 py-3 transition-colors hover:bg-[var(--surface-2)]"
                >
                  <div className="grid grid-cols-[minmax(0,1fr)_1.25rem_minmax(0,1fr)] items-center gap-2">
                    <div className="flex min-w-0 items-center justify-end gap-2 text-right">
                      <span className="truncate text-sm font-medium text-[var(--text)]" title={home.name}>{home.name}</span>
                      <ClubLogo club={home} size={18} />
                    </div>
                    <span className="text-center text-xs text-[var(--muted)]" aria-hidden="true">v</span>
                    <div className="flex min-w-0 items-center gap-2">
                      <ClubLogo club={away} size={18} />
                      <span className="truncate text-sm font-medium text-[var(--text)]" title={away.name}>{away.name}</span>
                    </div>
                  </div>
                  <p className="mt-1 flex items-center justify-between gap-3 text-xs text-[var(--muted)]">
                    <span className="truncate">{competition?.shortName ?? 'Fixture'} · Week {fixture.week}</span>
                    <span className="shrink-0 tabular-nums">{formatDate(fixture.date)}</span>
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function LeagueTableRow({ game, position, row }: { game: GameState; position: number; row: Standing }) {
  const club = getClubDisplay(game, row.clubId);
  return (
    <tr className="border-b border-[var(--border)]/50 last:border-0">
      <td className={cn('py-2 text-right text-xs tabular-nums', position === 1 ? 'font-semibold text-[var(--accent)]' : 'text-[var(--muted)]')}>
        {position}
      </td>
      <td className="py-2 pl-2">
        <Link
          to={`/clubs/${row.clubId}`}
          className="flex items-center gap-2 text-sm font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
        >
          <ClubLogo club={club} size={20} />
          <span className="min-w-0 truncate" title={club.name}>{club.name}</span>
        </Link>
      </td>
      <td className="py-2 text-right text-sm tabular-nums text-[var(--muted)]">{row.played}</td>
      <td className="py-2 text-right text-sm font-semibold tabular-nums text-[var(--text)]">{row.points}</td>
    </tr>
  );
}

function FocusLeague({ game, model }: { game: GameState; model: DashboardModel }) {
  const competition = model.focusCompetition;
  if (!competition) return null;

  const rows = model.focusTable;
  const top = rows.length <= 7 ? rows : rows.slice(0, 5);
  const bottom = rows.length <= 7 || rows.length <= 5 ? [] : rows.slice(rows.length - 2);
  const bottomStart = rows.length - bottom.length;

  return (
    <Card
      title="Focus league"
      actions={
        <Link
          to={`/competitions/${competition.id}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] transition-colors hover:text-[var(--accent-strong)]"
        >
          View league
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      }
    >
      <p className="mb-3 text-xs font-medium text-[var(--muted)]">{competition.name}</p>
      {rows.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">No table data yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">{competition.name} standings</caption>
            <thead>
              <tr className="border-b border-[var(--border)] text-xs text-[var(--muted)]">
                <th scope="col" className="w-8 py-2 text-right font-medium">#</th>
                <th scope="col" className="py-2 pl-2 text-left font-medium">Club</th>
                <th scope="col" className="w-10 py-2 text-right font-medium">P</th>
                <th scope="col" className="w-12 py-2 text-right font-medium">Pts</th>
              </tr>
            </thead>
            <tbody>
              {top.map((row, index) => (
                <LeagueTableRow key={row.clubId} game={game} position={index + 1} row={row} />
              ))}
              {bottom.length > 0 ? (
                <tr aria-hidden="true">
                  <td colSpan={4} className="h-2 border-b border-dashed border-[var(--border)]" />
                </tr>
              ) : null}
              {bottom.map((row, index) => (
                <LeagueTableRow key={row.clubId} game={game} position={bottomStart + index + 1} row={row} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function OffseasonCard({ game, model }: { game: GameState; model: DashboardModel }) {
  const { week, total, complete } = model.offseasonProgress;

  return (
    <Card
      title="Off-season"
      actions={<Badge tone={complete ? 'success' : 'info'}>{complete ? 'Complete' : 'In progress'}</Badge>}
    >
      <div className="space-y-4">
        <div>
          <div className="mb-2 flex items-center justify-between text-xs text-[var(--muted)]">
            <span>Off-season progress</span>
            <span className="tabular-nums">{week}/{total}</span>
          </div>
          <ProgressBar value={week} max={total} label="Off-season progress" />
        </div>
        <p className="text-sm text-[var(--text)]">
          Next: <span className="font-medium">{complete ? 'Start next season' : 'Advance off-season week'}</span>
        </p>
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">Latest moves</p>
          <TransferRows game={game} transfers={model.transfers} emptyMessage="No moves yet." compact />
        </div>
      </div>
    </Card>
  );
}

function MidSeasonCard({ game, model }: { game: GameState; model: DashboardModel }) {
  const season = currentSeason(game);
  const total = 4;

  return (
    <Card
      title="Mid-season transfer"
      actions={<Badge tone="info">In progress</Badge>}
    >
      <div className="space-y-4">
        <div>
          <div className="mb-2 flex items-center justify-between text-xs text-[var(--muted)]">
            <span>Window progress</span>
            <span className="tabular-nums">{season.midseasonWeek}/{total}</span>
          </div>
          <ProgressBar value={season.midseasonWeek} max={total} label="Mid-season window progress" />
        </div>
        <p className="text-sm text-[var(--text)]">
          Next: <span className="font-medium">Simulate transfer week</span>
        </p>
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">Latest moves</p>
          <TransferRows game={game} transfers={model.transfers} emptyMessage="No moves yet." compact />
        </div>
      </div>
    </Card>
  );
}

function TopScorers({ game, model }: { game: GameState; model: DashboardModel }) {
  return (
    <Card
      title="Top scorers"
      actions={
        <span className="inline-flex items-center gap-1 text-xs text-[var(--muted)]">
          <Trophy className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
          All competitions
        </span>
      }
    >
      {model.scorers.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">No goals scored yet.</p>
      ) : (
        <ol className="divide-y divide-[var(--border)]/60">
          {model.scorers.map((scorer, index) => {
            const club = scorer.clubId ? getClubDisplay(game, scorer.clubId) : null;
            const player = game.players[scorer.playerId];
            const country = player ? getCountryDisplay(game, player.nationalityId) : null;

            return (
              <li key={scorer.playerId} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <span className="w-5 shrink-0 text-right text-xs tabular-nums text-[var(--muted)]">{index + 1}</span>
                <div className="min-w-0 flex-1">
                  <Link
                    to={`/players/${scorer.playerId}`}
                    className="inline-flex max-w-full items-center gap-2 truncate text-sm font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
                  >
                    {country ? <Flag country={country} width={20} /> : null}
                    <span className="truncate" title={scorer.name}>{scorer.name}</span>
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
  );
}

export function DashboardPage() {
  const game = useCareerStore((state) => state.career);
  const currentWorldName = useCareerStore((state) => state.currentWorldName);
  const exitToCareerHub = useCareerStore((state) => state.exitToCareerHub);
  const navigate = useNavigate();
  const [switching, setSwitching] = useState(false);
  const [storedFocus, setStoredFocus] = useState(() => readStoredFocusLeague());
  const model = useMemo(() => (game ? buildDashboardModel(game, storedFocus) : null), [game, storedFocus]);

  const leagueOptions = useMemo(() => {
    if (!game || !model) return [];
    return model.leagues.map((competition) => {
      const country = competition.countryId ? game.countries[competition.countryId] : null;
      return {
        value: competition.id,
        label: competition.name,
        sublabel: country?.name,
        icon: country ? <Flag country={country} width={20} /> : undefined,
        keywords: [competition.shortName, country?.name ?? ''].filter(Boolean),
      };
    });
  }, [game, model]);

  if (!game || !model) return null;

  const season = currentSeason(game);
  const offseason = season.phase === 'offseason';
  const midseason = season.phase === 'midseason';
  const phaseDescription = offseason
    ? `Off-season week ${season.offseasonWeek} of ${model.offseasonProgress.total}`
    : midseason
      ? `Mid-season week ${season.midseasonWeek} of 4`
      : `Week ${season.currentWeek} · Regular season`;

  return (
    <div className="dashboard-page space-y-6">
      <PageHeader
        title="Matchday briefing"
        eyebrow={formatSeasonLabel(season.year)}
        description={phaseDescription}
        actions={
          <div className="flex flex-wrap items-end justify-end gap-2">
            {model.leagues.length > 0 ? (
              <div className="w-60 sm:w-64">
                <Combobox
                  label="Focus league"
                  value={model.focusCompetition?.id ?? ''}
                  placeholder="Search league..."
                  options={leagueOptions}
                  onChange={(nextId) => {
                    if (!nextId) return;
                    setStoredFocus(nextId);
                    writeStoredFocusLeague(nextId);
                  }}
                />
              </div>
            ) : null}
            {currentWorldName ? (
              <Badge tone="neutral" className="hidden text-xs sm:inline-flex">{currentWorldName}</Badge>
            ) : null}
            <Button
              variant="secondary"
              onClick={async () => {
                setSwitching(true);
                await exitToCareerHub();
                navigate('/');
              }}
              disabled={switching}
              loading={switching}
              className="inline-flex items-center gap-1.5"
            >
              <Globe className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              {switching ? 'Switching…' : 'Switch world'}
            </Button>
          </div>
        }
      />

      <div className="dashboard-grid grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <LeadStory game={game} model={model} offseason={offseason} />
          {midseason ? (
            <MidSeasonCard game={game} model={model} />
          ) : offseason ? (
            <OffseasonCard game={game} model={model} />
          ) : (
            <>
              <LastResults game={game} week={model.latestWeek} results={model.results} />
              <NextUp game={game} upcoming={model.upcoming} />
            </>
          )}
        </div>

        <div className="min-w-0 space-y-6">
          <FocusLeague game={game} model={model} />
          <TopScorers game={game} model={model} />
          <Card
            title="Transfers"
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
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={model.transferStatus.open ? 'success' : 'neutral'}>{model.transferStatus.label}</Badge>
              </div>
              <p className="text-xs leading-5 text-[var(--muted)]">{model.transferNote}</p>
              {model.transferStatus.open ? (
                <TransferRows game={game} transfers={model.transfers} emptyMessage="No moves yet." compact />
              ) : null}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
