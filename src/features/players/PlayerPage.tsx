import { CalendarDays, Clock, Star, Trophy, Users } from 'lucide-react';
import type { ComponentType, ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  BackButton,
  Badge,
  Card,
  DataTable,
  EmptyState,
  PageHeader,
  ProgressBar,
  StatCard,
  buttonClasses,
} from '../../components/ui';
import type { DataTableColumn } from '../../components/ui';
import {
  AssistIcon,
  ClubLogo,
  CompetitionLogo,
  Flag,
  NationalTeamLogo,
  OvrBadge,
  PlayerAvailabilityBadges,
  PositionBadge,
  RatingBadge,
  RedCardIcon,
  SoccerBallIcon,
  YellowCardIcon,
} from '../../components/domain';
import {
  cn,
  formatDate,
  formatMoney,
  formatSeasonLabel,
} from '../../domain/format';
import {
  getAverageRating,
  getOverallRating,
  getPositionRating,
} from '../../domain/ratings';
import { currentSeason, getClubHistorySeasonId } from '../../domain/selectors';
import type {
  GameState,
  Player,
  PlayerAttributes,
  PlayerClubHistory,
  PlayerTransferHistory,
} from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import { getClubDisplay, getCountryDisplay, getHonorPlacementMeta } from '../display';
import {
  getPlayerInternationalHistory,
  getPlayerInternationalTotals,
  getPlayerNationalHonors,
  getPlayerNationalTeamIds,
  getPlayerRecentRatings,
} from '../queries';
import type { PlayerInternationalYearRow } from '../queries';
import { getAgeInSeason } from '../season';

const ATTRIBUTE_ROWS: Array<{ key: keyof PlayerAttributes; label: string }> = [
  { key: 'pace', label: 'Pace' },
  { key: 'shooting', label: 'Shooting' },
  { key: 'passing', label: 'Passing' },
  { key: 'dribbling', label: 'Dribbling' },
  { key: 'defending', label: 'Defending' },
  { key: 'physical', label: 'Physical' },
  { key: 'goalkeeping', label: 'Goalkeeping' },
  { key: 'potential', label: 'Potential' },
];

function seasonYear(game: GameState, seasonId: string): number | null {
  const season = game.seasons.find((candidate) => candidate.id === seasonId);
  if (season) return season.year;
  const match = /^season:(\d{4})-\d{2,4}$/.exec(seasonId);
  return match ? Number(match[1]) : null;
}

function seasonLabel(game: GameState, seasonId: string): string {
  const year = seasonYear(game, seasonId);
  return year === null ? seasonId : formatSeasonLabel(year);
}

function PlayerAttributesCard({ player }: { player: Player }) {
  return (
    <Card title="Attributes">
      <div className="grid gap-4 sm:grid-cols-2">
        {ATTRIBUTE_ROWS.map(({ key, label }) => (
          <div key={key} role="group" aria-label={label}>
            <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
              <span className="font-medium text-[var(--text)]">{label}</span>
              <OvrBadge value={player.attributes[key]} />
            </div>
            <ProgressBar
              label={`${label}: ${player.attributes[key]}`}
              value={player.attributes[key]}
              max={100}
            />
          </div>
        ))}
      </div>
      <div className="mt-5 flex flex-wrap gap-2 border-t border-[var(--border)] pt-4 text-xs text-[var(--muted)]">
        <span className="inline-flex items-center gap-2">Overall <OvrBadge value={getOverallRating(player)} size="md" /></span>
        <span className="inline-flex items-center gap-2">Position rating <OvrBadge value={getPositionRating(player, player.position)} /></span>
        <span>Preferred foot: {player.foot}</span>
        <span aria-hidden="true" className="hidden sm:inline">·</span>
        <span>{player.heightCm} cm</span>
        <span aria-hidden="true" className="hidden sm:inline">·</span>
        <span>{player.weightKg} kg</span>
      </div>
    </Card>
  );
}

function PlayerInternationalStatsCard({ game, player }: { game: GameState; player: Player }) {
  const {
    internationalCaps: caps,
    internationalGoals: goals,
    internationalAssists: assists,
    u20Caps,
    u20Goals,
    u20Assists,
    totalCaps,
    totalGoals,
    totalAssists,
  } = getPlayerInternationalTotals(game, player.id);
  const capTied = player.capTiedCountryId ? getCountryDisplay(game, player.capTiedCountryId) : null;
  const honors = getPlayerNationalHonors(game, player.id);
  const history = getPlayerInternationalHistory(game, player.id);
  const ntIds = getPlayerNationalTeamIds(game, player.id);
  const averageFor = (tier: 'senior' | 'u20') => {
    const rows = history.filter((row) => row.tier === tier);
    const appearances = rows.reduce((total, row) => total + row.appearances, 0);
    return appearances > 0
      ? <RatingBadge rating={rows.reduce((total, row) => total + row.ratingSum, 0) / appearances} />
      : '—';
  };
  const country = capTied ?? getCountryDisplay(game, player.nationalityId);
  const u20TeamId = ntIds.find((id) => id.startsWith('nt:u20:'))
    ?? (u20Caps > 0 || honors.some((h) => h.nationalTeamId.startsWith('nt:u20:'))
      ? `nt:u20:${country.id}`
      : null);
  const u20Country = u20TeamId
    ? getCountryDisplay(game, game.nationalTeams?.[u20TeamId]?.countryId ?? country.id)
    : null;
  const items = [
    { label: 'Senior Caps', value: caps, icon: Users },
    { label: 'Goals', value: goals, icon: SoccerBallIcon },
    { label: 'Assists', value: assists, icon: AssistIcon },
    { label: 'Senior avg rating', value: averageFor('senior'), icon: Star },
    { label: 'U20 Caps', value: u20Caps, icon: Users },
    { label: 'U20 Goals', value: u20Goals, icon: SoccerBallIcon },
    { label: 'U20 Assists', value: u20Assists, icon: AssistIcon },
    { label: 'U20 avg rating', value: averageFor('u20'), icon: Star },
  ];

  return (
    <Card title={<span className="inline-flex items-center gap-2"><Trophy className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />International career</span>}>
      <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-2">
        <Link to={`/national-teams/nt:senior:${country.id}`} className="inline-flex items-center gap-2.5 text-sm font-medium text-[var(--text)] hover:text-[var(--accent)]">
          <NationalTeamLogo country={country} tier="senior" size={36} />
          {country.name}
        </Link>
        {u20TeamId && u20Country ? (
          <Link to={`/national-teams/${u20TeamId}`} className="inline-flex items-center gap-2 text-sm font-medium text-[var(--muted)] hover:text-[var(--accent)]">
            <NationalTeamLogo country={u20Country} tier="u20" size={28} />
            <span>{u20Country.name} U20</span>
          </Link>
        ) : null}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-4">
        {items.map(({ label, value, icon: Icon }) => (
          <div key={label}>
            <dt className="flex items-center gap-1.5 text-xs text-[var(--muted)]">
              <Icon className={cn('shrink-0', Icon !== AssistIcon && 'h-3.5 w-3.5', Icon === SoccerBallIcon && 'text-emerald-300')} aria-hidden={true} />{label}
            </dt>
            <dd className="mt-2 text-lg font-semibold tabular-nums text-[var(--text)]">{value}</dd>
          </div>
        ))}
      </dl>
      {totalCaps > 0 ? (
        <p className="mt-4 border-t border-[var(--border)] pt-3 text-xs tabular-nums text-[var(--muted)]">
          Total: {totalCaps} {totalCaps === 1 ? 'cap' : 'caps'} · {totalGoals} {totalGoals === 1 ? 'goal' : 'goals'} · {totalAssists} {totalAssists === 1 ? 'assist' : 'assists'} (Senior + U20)
        </p>
      ) : null}
      {honors.length > 0 ? (
        <div className="mt-4 border-t border-[var(--border)] pt-3">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
            International honors
          </h3>
          <ul className="space-y-1.5">
            {honors.map((honor, idx) => {
              const meta = getHonorPlacementMeta(honor.placement);
              const nt = game.nationalTeams?.[honor.nationalTeamId];
              const ntDisplay = getClubDisplay(game, honor.nationalTeamId);
              const ntCountry = nt ? getCountryDisplay(game, nt.countryId) : null;
              return (
                <li
                  key={`${honor.nationalTeamId}-${honor.competitionId}-${honor.year}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <span className="inline-flex items-center gap-2 text-[var(--text)]">
                    <Trophy className={cn('h-3.5 w-3.5 shrink-0', meta.iconClass)} aria-hidden="true" />
                    <Link to={`/competitions/${honor.competitionId}?season=${honor.seasonId}`} className="inline-flex items-center gap-2 font-medium hover:text-[var(--accent)]">
                      <CompetitionLogo competition={game.competitions[honor.competitionId] ?? { name: honor.competitionName, shortName: honor.competitionName, logo: null }} size={22} />
                      <span>{honor.competitionName}</span>
                    </Link>
                    <span className="tabular-nums text-[var(--muted)]">({honor.year})</span>
                    <Link
                      to={`/national-teams/${honor.nationalTeamId}`}
                      className="inline-flex items-center gap-1 text-[var(--muted)] transition-colors hover:text-[var(--accent)]"
                    >
                      {ntCountry ? <NationalTeamLogo country={ntCountry} tier={nt?.tier} size={20} /> : null}
                      <span>{ntDisplay.name}</span>
                    </Link>
                  </span>
                  <span
                    className={cn(
                      'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                      meta.pillClass,
                    )}
                  >
                    {meta.label}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {capTied ? (
        <div className="mt-4 flex items-center gap-2 border-t border-[var(--border)] pt-3 text-xs text-[var(--muted)]">
          <span>Cap-tied to</span>
          <Flag country={capTied} width={20} />
          <Link
            to={`/national-teams/nt:senior:${capTied.id}`}
            className="font-medium text-[var(--accent)] hover:underline"
          >
            {capTied.name}
          </Link>
        </div>
      ) : null}
    </Card>
  );
}

function InternationalHistoryCard({ game, player }: { game: GameState; player: Player }) {
  const rows = getPlayerInternationalHistory(game, player.id);

  const columns: Array<DataTableColumn<PlayerInternationalYearRow>> = [
    {
      key: 'year',
      header: 'Year',
      render: (row) => <span className="tabular-nums font-medium">{row.year}</span>,
    },
    {
      key: 'team',
      header: 'National team',
      render: (row) => {
        const nt = game.nationalTeams?.[row.nationalTeamId];
        const ntDisplay = getClubDisplay(game, row.nationalTeamId);
        const ntCountry = nt ? getCountryDisplay(game, nt.countryId) : null;
        return (
          <Link
            to={`/national-teams/${row.nationalTeamId}`}
            className="inline-flex items-center gap-2 text-[var(--text)] transition-colors hover:text-[var(--accent)]"
          >
            {ntCountry ? <NationalTeamLogo country={ntCountry} tier={nt?.tier} size={24} /> : null}
            <span className="whitespace-nowrap">{ntDisplay.name}</span>
          </Link>
        );
      },
    },
    { key: 'apps', header: 'Apps', align: 'right', render: (row) => row.appearances },
    { key: 'goals', header: 'Goals', align: 'right', render: (row) => row.goals },
    { key: 'assists', header: 'Assists', align: 'right', render: (row) => row.assists },
    {
      key: 'rating',
      header: 'Avg rating',
      align: 'right',
      render: (row) => {
        if (row.appearances <= 0 || row.ratingSum <= 0) {
          return <span className="text-[var(--muted)]">—</span>;
        }
        const avg = Math.round((row.ratingSum / row.appearances) * 10) / 10;
        return <RatingBadge rating={avg} />;
      },
    },
  ];

  return (
    <Card title="International history">
      <DataTable
        caption={`${player.displayName} international history`}
        columns={columns}
        rows={rows}
        getRowKey={(row) => `${row.year}-${row.nationalTeamId}`}
        emptyMessage="No international appearances recorded."
      />
    </Card>
  );
}

function PlayerSeasonStatsCard({ game, player }: { game: GameState; player: Player }) {
  const stats = player.seasonStats;
  const club = player.clubId ? game.clubs[player.clubId] : undefined;
  const competition = club?.competitionId ? game.competitions[club.competitionId] : undefined;
  const items: Array<{ label: string; value: ReactNode; icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }> }> = [
    { label: 'Appearances', value: stats.appearances, icon: Users },
    { label: 'Goals', value: stats.goals, icon: SoccerBallIcon },
    { label: 'Assists', value: stats.assists, icon: AssistIcon },
    { label: 'Yellow cards', value: stats.yellowCards, icon: YellowCardIcon },
    { label: 'Red cards', value: stats.redCards, icon: RedCardIcon },
    { label: 'Minutes', value: stats.minutes.toLocaleString('en-GB'), icon: Clock },
    { label: 'Average rating', value: stats.appearances > 0 && stats.ratingSum > 0 ? <RatingBadge rating={getAverageRating(stats)} /> : '—', icon: Star },
  ];

  return (
    <Card title={<span className="inline-flex items-center gap-2"><CalendarDays className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />Season stats</span>}>
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        {club ? <Link to={`/clubs/${club.id}`} className="inline-flex items-center gap-2 font-medium text-[var(--text)] hover:text-[var(--accent)]"><ClubLogo club={club} size={28} />{club.name}</Link> : null}
        {competition ? <Link to={`/competitions/${competition.id}?season=${currentSeason(game).id}`} className="inline-flex items-center gap-2 text-[var(--muted)] hover:text-[var(--accent)]"><CompetitionLogo competition={competition} size={24} />{competition.name}</Link> : null}
      </div>
      <p className="mb-4 text-xs text-[var(--muted)]">{formatSeasonLabel(currentSeason(game).year)} · All club competitions</p>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {items.map(({ label, value, icon: Icon }) => (
          <div key={label}>
            <dt className="flex items-center gap-1.5 text-xs text-[var(--muted)]">
              <Icon className={cn('shrink-0', Icon !== AssistIcon && 'h-3.5 w-3.5', Icon === SoccerBallIcon && 'text-emerald-300', label === 'Yellow cards' && 'text-[var(--warning)]', label === 'Red cards' && 'text-[var(--danger)]')} aria-hidden={true} />
              {label}
            </dt>
            <dd className="mt-2 text-lg font-semibold tabular-nums text-[var(--text)]">{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function RecentForm({ game, player }: { game: GameState; player: Player }) {
  const ratings = getPlayerRecentRatings(game, player.id);

  return (
    <Card title="Recent form">
      {ratings.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">No match ratings yet.</p>
      ) : (
        <ul className="divide-y divide-[var(--border)]/60">
          {ratings.map((rating) => {
            const opponent = getClubDisplay(game, rating.opponentClubId);
            const competition = game.competitions[rating.competitionId];
            return (
              <li key={rating.matchId} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <Link
                    to={`/matches/${rating.matchId}`}
                    className="inline-flex max-w-full items-center gap-2 truncate text-sm font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
                  >
                    <ClubLogo club={opponent} size={18} />
                    <span className="truncate">vs {opponent.name}</span>
                  </Link>
                  <p className="truncate text-[11px] text-[var(--muted)]">
                    {formatDate(rating.date)} · {competition?.shortName ?? competition?.name ?? 'Match'}
                  </p>
                </div>
                <RatingBadge rating={rating.rating} />
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

interface ClubHistoryRow extends PlayerClubHistory {
  isCurrent?: boolean;
}

function ClubHistoryCard({ game, player }: { game: GameState; player: Player }) {
  const activeSeason = currentSeason(game);
  const historySeasonId = getClubHistorySeasonId(activeSeason);
  const rows: ClubHistoryRow[] = [];

  if (player.clubId) {
    const hasArchivedCurrent = player.clubHistory.some((h) => h.seasonId === historySeasonId && h.clubId === player.clubId);
    if (!hasArchivedCurrent) {
      rows.push({
        seasonId: historySeasonId,
        clubId: player.clubId,
        isLoan: Boolean(player.loan),
        appearances: player.seasonStats.appearances,
        goals: player.seasonStats.goals,
        assists: player.seasonStats.assists,
        ratingSum: player.seasonStats.ratingSum,
        isCurrent: true,
      });
    }
  }

  const pastRows = [...player.clubHistory].sort((a, b) => {
    const aYear = seasonYear(game, a.seasonId) ?? 0;
    const bYear = seasonYear(game, b.seasonId) ?? 0;
    return bYear - aYear || a.seasonId.localeCompare(b.seasonId);
  });
  rows.push(...pastRows);

  const columns: Array<DataTableColumn<ClubHistoryRow>> = [
    {
      key: 'season',
      header: 'Season',
      render: (row) => (
        <span className="inline-flex items-center gap-1.5">
          <span>{seasonLabel(game, row.seasonId)}</span>
          {row.isCurrent ? <Badge tone="info">Current</Badge> : null}
        </span>
      ),
    },
    {
      key: 'club',
      header: 'Club',
      render: (row) => {
        const club = getClubDisplay(game, row.clubId);
        return (
          <Link
            to={`/clubs/${row.clubId}`}
            className="inline-flex items-center gap-2 text-[var(--text)] transition-colors hover:text-[var(--accent)]"
          >
            <ClubLogo club={club} size={20} />
            <span className="whitespace-nowrap">{club.name}</span>
            {row.isLoan ? <Badge tone="info">Loan</Badge> : null}
          </Link>
        );
      },
    },
    { key: 'apps', header: 'Apps', align: 'right', render: (row) => row.appearances },
    { key: 'goals', header: 'Goals', align: 'right', render: (row) => row.goals },
    { key: 'assists', header: 'Assists', align: 'right', render: (row) => row.assists },
    {
      key: 'rating',
      header: 'Avg rating',
      align: 'right',
      render: (row) => {
        if (row.appearances <= 0 || !row.ratingSum || row.ratingSum <= 0) {
          return <span className="text-[var(--muted)]">—</span>;
        }
        const avg = Math.round((row.ratingSum / row.appearances) * 10) / 10;
        return <RatingBadge rating={avg} />;
      },
    },
  ];

  return (
    <Card title="Club history">
      <DataTable
        caption={`${player.displayName} club history`}
        columns={columns}
        rows={rows}
        getRowKey={(row) => `${row.seasonId}-${row.clubId}-${row.isCurrent ? 'current' : 'past'}`}
        emptyMessage="No club history recorded."
      />
    </Card>
  );
}

function TransferHistoryCard({ game, player }: { game: GameState; player: Player }) {
  const rows = [...player.transferHistory].sort((a, b) => {
    const aYear = seasonYear(game, a.seasonId) ?? 0;
    const bYear = seasonYear(game, b.seasonId) ?? 0;
    return bYear - aYear || a.seasonId.localeCompare(b.seasonId);
  });
  const loanUntilById = new Map<string, number>();
  if (rows.length > 0) {
    const needed = new Set(rows.map((r) => r.transferId));
    for (const candidate of game.seasons) {
      for (const transfer of candidate.transfers) {
        if (transfer.type === 'loan' && transfer.loanUntilSeason !== undefined && needed.has(transfer.id)) {
          loanUntilById.set(transfer.id, transfer.loanUntilSeason);
        }
      }
    }
  }
  const columns: Array<DataTableColumn<PlayerTransferHistory>> = [
    { key: 'season', header: 'Season', render: (row) => seasonLabel(game, row.seasonId) },
    {
      key: 'kind',
      header: 'Kind',
      render: (row) => {
        const until = loanUntilById.get(row.transferId);
        return until === undefined
          ? <span className="text-[var(--muted)]">Transfer</span>
          : <span>Loan · until {formatSeasonLabel(until)}</span>;
      },
    },
    {
      key: 'from',
      header: 'From',
      render: (row) => {
        if (!row.fromClubId) return <span className="text-[var(--muted)]">Free agent</span>;
        const fromClub = getClubDisplay(game, row.fromClubId);
        return (
          <Link
            to={`/clubs/${row.fromClubId}`}
            className="inline-flex items-center gap-2 text-[var(--text)] transition-colors hover:text-[var(--accent)]"
          >
            <ClubLogo club={fromClub} size={20} />
            <span className="whitespace-nowrap">{fromClub.name}</span>
          </Link>
        );
      },
    },
    {
      key: 'to',
      header: 'To',
      render: (row) => {
        if (!row.toClubId) return <span className="text-[var(--muted)]">Free agent</span>;
        const toClub = getClubDisplay(game, row.toClubId);
        return (
          <Link
            to={`/clubs/${row.toClubId}`}
            className="inline-flex items-center gap-2 text-[var(--text)] transition-colors hover:text-[var(--accent)]"
          >
            <ClubLogo club={toClub} size={20} />
            <span className="whitespace-nowrap">{toClub.name}</span>
          </Link>
        );
      },
    },
    { key: 'fee', header: 'Fee', align: 'right', render: (row) => formatMoney(row.fee) },
  ];

  return (
    <Card title="Transfer history">
      <DataTable
        caption={`${player.displayName} transfer history`}
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.transferId}
        emptyMessage="No transfers recorded."
      />
    </Card>
  );
}

function InjuryHistoryCard({ player }: { player: Player }) {
  return (
    <Card title="Injury history">
      {player.injury ? (
        <div className="mb-4 rounded-lg border border-[var(--warning)]/40 bg-[var(--warning)]/10 px-4 py-3 text-sm text-[var(--text)]">
          <span className="font-semibold">Current injury:</span> {player.injury.type} ·{' '}
          {player.injury.weeksOut} {player.injury.weeksOut === 1 ? 'week' : 'weeks'} out
        </div>
      ) : null}
      {player.injuryHistory.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">No injuries recorded.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">{player.displayName} injury history</caption>
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--surface-2)]">
                <th scope="col" className="px-4 py-3 text-left text-xs font-semibold text-[var(--muted)]">Type</th>
                <th scope="col" className="px-4 py-3 text-right text-xs font-semibold text-[var(--muted)]">Weeks out</th>
                <th scope="col" className="px-4 py-3 text-right text-xs font-semibold text-[var(--muted)]">Occurred week</th>
              </tr>
            </thead>
            <tbody>
              {[...player.injuryHistory].reverse().map((injury, index) => (
                <tr key={`${injury.type}-${injury.occurredWeek}-${index}`} className="border-b border-[var(--border)]/60 last:border-0">
                  <td className="px-4 py-3">{injury.type}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{injury.weeksOut}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{injury.occurredWeek}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

export function PlayerPage() {
  const { playerId } = useParams<{ playerId: string }>();
  const game = useCareerStore((state) => state.career);
  const player = game && playerId ? game.players[playerId] ?? null : null;

  if (!game) return null;

  if (!player) {
    return (
      <EmptyState
        title="Player not found."
        description="This player is not part of the loaded career."
        action={<Link to="/players" className={buttonClasses()}>Back to players</Link>}
      />
    );
  }

  const season = currentSeason(game);
  const country = getCountryDisplay(game, player.nationalityId);
  const secondCountry = player.secondNationalityId
    ? getCountryDisplay(game, player.secondNationalityId)
    : null;
  const birthCountry = player.birthCountryId !== player.nationalityId
    ? getCountryDisplay(game, player.birthCountryId)
    : null;
  const club = player.clubId ? getClubDisplay(game, player.clubId) : null;

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <div className="mt-1 flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)]">
          <Flag country={country} width={40} />
        </div>
        <PageHeader
          className="min-w-0 flex-1"
          eyebrow="Player profile"
          title={player.displayName}
          description={
            <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>age {getAgeInSeason(player.birthDate, season)} ({formatDate(player.birthDate)})</span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span className="inline-flex items-center gap-1.5">
                <Flag country={country} width={20} />
                {country.name}
              </span>
              {secondCountry ? (
                <>
                  <span aria-hidden="true" className="hidden sm:inline">·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <Flag country={secondCountry} width={20} />
                    {secondCountry.name}
                  </span>
                </>
              ) : null}
              {birthCountry ? (
                <>
                  <span aria-hidden="true" className="hidden sm:inline">·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <Flag country={birthCountry} width={20} />
                    Born in {birthCountry.name}
                  </span>
                </>
              ) : null}
              {player.naturalized ? <Badge tone="info">Naturalized</Badge> : null}
              <PlayerAvailabilityBadges player={player} scope="all" />
              {player.retired ? <Badge tone="neutral">Retired</Badge> : null}
              {!player.retired && !player.clubId ? <Badge tone="warning">Free agent</Badge> : null}
              {club && player.clubId ? (
                <>
                  <span aria-hidden="true" className="hidden sm:inline">·</span>
                  <Link
                    to={`/clubs/${player.clubId}`}
                    className="inline-flex items-center gap-1.5 font-medium text-[var(--accent)] transition-colors hover:text-[var(--accent-strong)]"
                  >
                    <ClubLogo club={club} size={18} />
                    {club.name}
                  </Link>
                </>
              ) : null}
            </span>
          }
          actions={
            <BackButton fallbackTo="/players" fallbackLabel="Back to players" />
          }
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <PositionBadge position={player.position} />
        {player.secondaryPositions.map((position) => (
          <PositionBadge key={position} position={position} />
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Value" value={formatMoney(player.value)} detail="Current market value" />
        <StatCard label="Salary" value={formatMoney(player.salary)} detail="Weekly wage" />
        <StatCard label="Contract" value={player.contractUntilSeason} detail="Until end of season" />
        <StatCard
          label="Overall"
          value={<OvrBadge value={getOverallRating(player)} size="lg" />}
          detail={<span className="inline-flex items-center gap-2">Potential <OvrBadge value={player.attributes.potential} /></span>}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <PlayerAttributesCard player={player} />
        <div className="space-y-5">
          <PlayerSeasonStatsCard game={game} player={player} />
          <PlayerInternationalStatsCard game={game} player={player} />
          <RecentForm game={game} player={player} />
        </div>
      </div>

      <ClubHistoryCard game={game} player={player} />
      <InternationalHistoryCard game={game} player={player} />
      <TransferHistoryCard game={game} player={player} />
      <InjuryHistoryCard player={player} />
    </div>
  );
}
