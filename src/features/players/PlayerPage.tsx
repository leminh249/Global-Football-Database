import Award from 'lucide-react/icons/award';
import CalendarDays from 'lucide-react/icons/calendar-days';
import Clock from 'lucide-react/icons/clock';
import Crown from 'lucide-react/icons/crown';
import Medal from 'lucide-react/icons/medal';
import Shield from 'lucide-react/icons/shield';
import Sparkles from 'lucide-react/icons/sparkles';
import Star from 'lucide-react/icons/star';
import Trophy from 'lucide-react/icons/trophy';
import Users from 'lucide-react/icons/users';
import { useMemo, useState, type ComponentType, type ReactNode } from 'react';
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
import { getAchievementBadgeMeta, getClubDisplay, getCountryDisplay, getHonorPlacementMeta } from '../display';
import {
  getPlayerClubAchievements,
  getPlayerIndividualAwards,
  getPlayerInternationalHistory,
  getPlayerInternationalTotals,
  getPlayerNationalHonors,
  getPlayerNationalTeamIds,
  getPlayerRecentRatings,
} from '../queries';
import type {
  PlayerClubAchievement,
  PlayerIndividualAward,
  PlayerInternationalYearRow,
} from '../queries';
import { getAgeInSeason } from '../season';
import { HistoryFilterBar, ShowMoreFooter } from '../awards/HistoryControls';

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

const DEFAULT_INTL_HONORS = 6;
const DEFAULT_CLUB_HONORS = 6;
const DEFAULT_MAJOR_AWARDS = 5;
const DEFAULT_XI_SELECTIONS = 6;
const DEFAULT_CLUB_ACHIEVEMENTS = 8;

function PlayerInternationalStatsCard({ game, player }: { game: GameState; player: Player }) {
  const [intlYearFilter, setIntlYearFilter] = useState('all');
  const [intlCompFilter, setIntlCompFilter] = useState('all');
  const [showAllIntlHonors, setShowAllIntlHonors] = useState(false);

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
  const intlYearOptions = useMemo(() => {
    const years = [...new Set(honors.map((h) => h.year))].sort((a, b) => b - a);
    return years.map((y) => ({ value: String(y), label: String(y) }));
  }, [honors]);
  const intlCompOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const h of honors) {
      if (!seen.has(h.competitionId)) seen.set(h.competitionId, h.competitionName);
    }
    return [...seen.entries()]
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([id, name]) => ({ value: id, label: name }));
  }, [honors]);
  const filteredIntlHonors = useMemo(
    () => honors.filter((h) => (
      (intlYearFilter === 'all' || String(h.year) === intlYearFilter)
      && (intlCompFilter === 'all' || h.competitionId === intlCompFilter)
    )),
    [honors, intlYearFilter, intlCompFilter],
  );
  const visibleIntlHonors = showAllIntlHonors
    ? filteredIntlHonors
    : filteredIntlHonors.slice(0, DEFAULT_INTL_HONORS);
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
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
              International honors ({filteredIntlHonors.length})
            </h3>
          </div>
          {honors.length > 1 ? (
            <HistoryFilterBar
              className="mb-3"
              seasonValue={intlYearFilter}
              onSeasonChange={(value) => {
                setIntlYearFilter(value);
                setShowAllIntlHonors(false);
              }}
              seasonOptions={intlYearOptions}
              seasonAllLabel="All years"
              seasonAriaLabel="Filter international honors by year"
              competitionValue={intlCompFilter}
              onCompetitionChange={(value) => {
                setIntlCompFilter(value);
                setShowAllIntlHonors(false);
              }}
              competitionOptions={intlCompOptions}
              competitionAriaLabel="Filter international honors by competition"
              onReset={() => {
                setIntlYearFilter('all');
                setIntlCompFilter('all');
                setShowAllIntlHonors(false);
              }}
            />
          ) : null}
          {visibleIntlHonors.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">No international honors match the selected filter.</p>
          ) : (
            <ul className="space-y-1.5">
              {visibleIntlHonors.map((honor, idx) => {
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
          )}
          <ShowMoreFooter
            total={filteredIntlHonors.length}
            visible={visibleIntlHonors.length}
            defaultLimit={DEFAULT_INTL_HONORS}
            expanded={showAllIntlHonors}
            onToggle={() => setShowAllIntlHonors((prev) => !prev)}
          />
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

type PlayerAchievementFilter = 'all' | 'honors' | 'continental' | 'cups' | 'leagues';

const PLAYER_ACHIEVEMENT_FILTERS: ReadonlyArray<{ key: PlayerAchievementFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'honors', label: 'Honors only' },
  { key: 'continental', label: 'Continental & World' },
  { key: 'cups', label: 'Cups' },
  { key: 'leagues', label: 'Leagues' },
];

function matchesPlayerAchievementFilter(
  row: PlayerClubAchievement,
  filter: PlayerAchievementFilter,
): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'honors':
      return row.isHonor;
    case 'continental':
      return row.competitionType === 'continental'
        || row.competitionType === 'continental_super_cup'
        || row.competitionType === 'club_world_cup';
    case 'cups':
      return row.competitionType === 'cup'
        || row.competitionType === 'domestic_cup'
        || row.competitionType === 'domestic_super_cup';
    case 'leagues':
      return row.competitionType === 'league';
  }
}

function awardIconFor(kind: PlayerIndividualAward['kind']) {
  switch (kind) {
    case 'ballon_dor':
    case 'tournament_best_player':
      return { Icon: Crown, className: 'text-amber-400' };
    case 'best_goalkeeper':
    case 'tournament_best_goalkeeper':
      return { Icon: Shield, className: 'text-sky-400' };
    case 'young_player':
    case 'tournament_best_young_player':
      return { Icon: Sparkles, className: 'text-emerald-400' };
    case 'legend':
    case 'legend_top_scorer':
      return { Icon: Trophy, className: 'text-amber-400' };
    default:
      return { Icon: Award, className: 'text-[var(--accent)]' };
  }
}

function rankBadgeFor(rank: number | undefined): { label: string; className: string } | null {
  if (rank === 1) {
    return { label: 'Winner', className: 'border-amber-500/35 bg-amber-500/15 text-amber-300' };
  }
  if (rank === 2) {
    return { label: '2nd', className: 'border-slate-400/35 bg-slate-400/15 text-slate-200' };
  }
  if (rank === 3) {
    return { label: '3rd', className: 'border-orange-500/35 bg-orange-500/15 text-orange-300' };
  }
  return null;
}

function PlayerClubHonorsCard({ game, player }: { game: GameState; player: Player }) {
  const [seasonFilter, setSeasonFilter] = useState('all');
  const [compFilter, setCompFilter] = useState('all');
  const [showAll, setShowAll] = useState(false);

  const honors = useMemo(
    () => getPlayerClubAchievements(game, player.id).filter((row) => row.isHonor),
    [game, player.id],
  );
  const seasonOptions = useMemo(() => {
    const seen = new Map<string, number>();
    for (const h of honors) {
      if (!seen.has(h.seasonId)) seen.set(h.seasonId, h.seasonYear);
    }
    return [...seen.entries()]
      .sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))
      .map(([sid, year]) => ({ value: sid, label: formatSeasonLabel(year) }));
  }, [honors]);
  const compOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const h of honors) {
      if (!seen.has(h.competitionId)) seen.set(h.competitionId, h.competitionName);
    }
    return [...seen.entries()]
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([id, name]) => ({ value: id, label: name }));
  }, [honors]);

  const filtered = useMemo(
    () => honors.filter((h) => (
      (seasonFilter === 'all' || h.seasonId === seasonFilter)
      && (compFilter === 'all' || h.competitionId === compFilter)
    )),
    [honors, seasonFilter, compFilter],
  );
  const visible = showAll ? filtered : filtered.slice(0, DEFAULT_CLUB_HONORS);

  const winners = filtered.filter((h) => h.outcome === 'winner').length;
  const runnersUp = filtered.filter((h) => h.outcome === 'runner_up').length;
  const thirds = filtered.filter((h) => h.outcome === 'third_place').length;
  const summaryText = [
    winners > 0 ? `${winners} ${winners === 1 ? 'title' : 'titles'}` : null,
    runnersUp > 0 ? `${runnersUp} runner-up` : null,
    thirds > 0 ? `${thirds} 3rd place` : null,
  ].filter(Boolean).join(' · ');

  return (
    <Card
      title="Club honors"
      actions={
        summaryText ? (
          <span className="text-xs font-medium tabular-nums text-[var(--muted)]">{summaryText}</span>
        ) : undefined
      }
    >
      {honors.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">No club honors recorded yet.</p>
      ) : (
        <>
          <HistoryFilterBar
            className="mb-3.5"
            seasonValue={seasonFilter}
            onSeasonChange={(value) => {
              setSeasonFilter(value);
              setShowAll(false);
            }}
            seasonOptions={seasonOptions}
            seasonAriaLabel="Filter club honors by season"
            competitionValue={compFilter}
            onCompetitionChange={(value) => {
              setCompFilter(value);
              setShowAll(false);
            }}
            competitionOptions={compOptions}
            competitionAriaLabel="Filter club honors by competition"
            onReset={() => {
              setSeasonFilter('all');
              setCompFilter('all');
              setShowAll(false);
            }}
          />

          {visible.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">No club honors match the selected filter.</p>
          ) : (
            <ul className="divide-y divide-[var(--border)]/60">
              {visible.map((honor) => {
                const meta = getAchievementBadgeMeta(honor.outcome, honor.completed);
                const comp = game.competitions[honor.competitionId];
                const honorClub = getClubDisplay(game, honor.clubId);
                return (
                  <li
                    key={`${honor.seasonId}-${honor.competitionId}-${honor.clubId}`}
                    className="flex flex-wrap items-center justify-between gap-2.5 py-2.5 text-xs first:pt-0 last:pb-0"
                  >
                    <span className="inline-flex min-w-0 flex-wrap items-center gap-2 text-[var(--text)]">
                      {honor.outcome === 'winner' ? (
                        <Trophy className={cn('h-3.5 w-3.5 shrink-0', meta.iconClass)} aria-hidden="true" />
                      ) : (
                        <Medal className={cn('h-3.5 w-3.5 shrink-0', meta.iconClass)} aria-hidden="true" />
                      )}
                      <Link
                        to={`/competitions/${honor.competitionId}?season=${encodeURIComponent(honor.seasonId)}`}
                        className="inline-flex items-center gap-2 font-medium hover:text-[var(--accent)]"
                      >
                        <CompetitionLogo
                          competition={comp ?? { name: honor.competitionName, shortName: honor.competitionName, logo: null }}
                          size={22}
                        />
                        <span>{honor.competitionName}</span>
                      </Link>
                      <span className="tabular-nums text-[var(--muted)]">
                        ({formatSeasonLabel(honor.seasonYear)})
                      </span>
                      <Link
                        to={`/clubs/${honor.clubId}`}
                        className="inline-flex items-center gap-1.5 text-[var(--muted)] transition-colors hover:text-[var(--accent)]"
                      >
                        <ClubLogo club={honorClub} size={18} />
                        <span>{honorClub.name}</span>
                      </Link>
                    </span>
                    <span
                      className={cn(
                        'inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                        meta.pillClass,
                      )}
                    >
                      {honor.label}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}

          <ShowMoreFooter
            total={filtered.length}
            visible={visible.length}
            defaultLimit={DEFAULT_CLUB_HONORS}
            expanded={showAll}
            onToggle={() => setShowAll((prev) => !prev)}
          />
        </>
      )}
    </Card>
  );
}

const GLOBAL_AWARDS_FILTER = '__global__';

function PlayerIndividualAwardsCard({ game, player }: { game: GameState; player: Player }) {
  const [seasonFilter, setSeasonFilter] = useState('all');
  const [compFilter, setCompFilter] = useState('all');
  const [showAllMajor, setShowAllMajor] = useState(false);
  const [showAllXi, setShowAllXi] = useState(false);

  const awards = useMemo(() => getPlayerIndividualAwards(game, player.id), [game, player.id]);

  const seasonOptions = useMemo(() => {
    const seen = new Map<string, number>();
    for (const a of awards) {
      if (!seen.has(a.seasonId)) seen.set(a.seasonId, a.seasonYear);
    }
    return [...seen.entries()]
      .sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))
      .map(([sid, year]) => ({ value: sid, label: formatSeasonLabel(year) }));
  }, [awards]);

  const compOptions = useMemo(() => {
    const seen = new Map<string, string>();
    let hasGlobal = false;
    for (const a of awards) {
      if (a.competitionId && a.competitionName) {
        if (!seen.has(a.competitionId)) seen.set(a.competitionId, a.competitionName);
      } else {
        hasGlobal = true;
      }
    }
    const sorted = [...seen.entries()]
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([id, name]) => ({ value: id, label: name }));
    return hasGlobal
      ? [{ value: GLOBAL_AWARDS_FILTER, label: 'Global season awards' }, ...sorted]
      : sorted;
  }, [awards]);

  const filtered = useMemo(
    () => awards.filter((a) => (
      (seasonFilter === 'all' || a.seasonId === seasonFilter)
      && (
        compFilter === 'all'
        || (compFilter === GLOBAL_AWARDS_FILTER ? !a.competitionId : a.competitionId === compFilter)
      )
    )),
    [awards, seasonFilter, compFilter],
  );

  const majorAwards = useMemo(
    () => filtered.filter((a) => a.kind !== 'team_of_tournament'),
    [filtered],
  );
  const xiSelections = useMemo(
    () => filtered.filter((a) => a.kind === 'team_of_tournament'),
    [filtered],
  );

  const visibleMajor = showAllMajor ? majorAwards : majorAwards.slice(0, DEFAULT_MAJOR_AWARDS);
  const visibleXi = showAllXi ? xiSelections : xiSelections.slice(0, DEFAULT_XI_SELECTIONS);

  return (
    <Card
      title="Individual awards"
      actions={
        filtered.length > 0 ? (
          <span className="text-xs font-medium tabular-nums text-[var(--muted)]">
            {filtered.length} {filtered.length === 1 ? 'award' : 'awards'}
          </span>
        ) : undefined
      }
    >
      {awards.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">No individual awards recorded yet.</p>
      ) : (
        <div className="space-y-4">
          <HistoryFilterBar
            seasonValue={seasonFilter}
            onSeasonChange={(value) => {
              setSeasonFilter(value);
              setShowAllMajor(false);
              setShowAllXi(false);
            }}
            seasonOptions={seasonOptions}
            seasonAriaLabel="Filter individual awards by season"
            competitionValue={compFilter}
            onCompetitionChange={(value) => {
              setCompFilter(value);
              setShowAllMajor(false);
              setShowAllXi(false);
            }}
            competitionOptions={compOptions}
            competitionAriaLabel="Filter individual awards by competition"
            onReset={() => {
              setSeasonFilter('all');
              setCompFilter('all');
              setShowAllMajor(false);
              setShowAllXi(false);
            }}
          />

          {filtered.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">No individual awards match the selected filter.</p>
          ) : (
            <>
              {majorAwards.length > 0 ? (
                <div>
                  <ul className="divide-y divide-[var(--border)]/60">
                    {visibleMajor.map((award, idx) => {
                      const { Icon, className } = awardIconFor(award.kind);
                      const rankBadge = rankBadgeFor(award.rank);
                      const comp = award.competitionId ? game.competitions[award.competitionId] : undefined;
                      const isTournamentAward = award.kind === 'tournament_best_player'
                        || award.kind === 'tournament_best_goalkeeper'
                        || award.kind === 'tournament_best_young_player';

                      return (
                        <li
                          key={`${award.kind}-${award.seasonId}-${award.competitionId ?? 'global'}-${idx}`}
                          className="flex flex-wrap items-center justify-between gap-2.5 py-2.5 text-xs first:pt-0 last:pb-0"
                        >
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <Icon className={cn('h-4 w-4 shrink-0', className)} aria-hidden="true" />
                            <span className="font-semibold text-[var(--text)]">{award.title}</span>
                            {award.competitionId && award.competitionName ? (
                              <Link
                                to={`/competitions/${award.competitionId}?season=${encodeURIComponent(award.seasonId)}`}
                                className="inline-flex items-center gap-1.5 font-medium text-[var(--muted)] transition-colors hover:text-[var(--accent)]"
                              >
                                <CompetitionLogo
                                  competition={comp ?? { name: award.competitionName, shortName: award.competitionName, logo: null }}
                                  size={18}
                                />
                                <span>{award.competitionName}</span>
                              </Link>
                            ) : null}
                            <span className="tabular-nums text-[var(--muted)]">
                              ({formatSeasonLabel(award.seasonYear)})
                            </span>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            {rankBadge ? (
                              <span
                                className={cn(
                                  'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                                  rankBadge.className,
                                )}
                              >
                                {rankBadge.label}
                              </span>
                            ) : isTournamentAward ? (
                              <RatingBadge rating={award.score} />
                            ) : (
                              <span className="inline-flex items-center rounded-full border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                                Honoree
                              </span>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  <ShowMoreFooter
                    total={majorAwards.length}
                    visible={visibleMajor.length}
                    defaultLimit={DEFAULT_MAJOR_AWARDS}
                    expanded={showAllMajor}
                    onToggle={() => setShowAllMajor((prev) => !prev)}
                  />
                </div>
              ) : null}

              {xiSelections.length > 0 ? (
                <div className={cn(majorAwards.length > 0 && 'border-t border-[var(--border)] pt-3.5')}>
                  <h3 className="mb-2.5 text-xs font-semibold text-[var(--muted)]">
                    Team of the Tournament ({xiSelections.length})
                  </h3>
                  <ul className="flex flex-wrap gap-2">
                    {visibleXi.map((entry) => {
                      const comp = entry.competitionId ? game.competitions[entry.competitionId] : undefined;
                      const seasonText = formatSeasonLabel(entry.seasonYear);
                      return (
                        <li key={`xi-${entry.seasonId}-${entry.competitionId}`}>
                          <Link
                            to={`/team-of-tournament?competitionId=${encodeURIComponent(entry.competitionId ?? '')}&seasonId=${encodeURIComponent(entry.seasonId)}`}
                            className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/70 px-2.5 py-1.5 text-xs text-[var(--text)] transition-colors hover:border-[var(--accent)]/60 hover:text-[var(--accent)]"
                          >
                            <CompetitionLogo
                              competition={comp ?? { name: entry.competitionName ?? '', shortName: entry.competitionName ?? '', logo: null }}
                              size={18}
                            />
                            <span className="font-medium">{entry.competitionName}</span>
                            <span className="tabular-nums text-[var(--muted)]">{seasonText}</span>
                            <RatingBadge rating={entry.score} />
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                  <ShowMoreFooter
                    total={xiSelections.length}
                    visible={visibleXi.length}
                    defaultLimit={DEFAULT_XI_SELECTIONS}
                    expanded={showAllXi}
                    onToggle={() => setShowAllXi((prev) => !prev)}
                  />
                </div>
              ) : null}
            </>
          )}
        </div>
      )}
    </Card>
  );
}

function PlayerClubAchievementsCard({ game, player }: { game: GameState; player: Player }) {
  const [filter, setFilter] = useState<PlayerAchievementFilter>('all');
  const [seasonFilter, setSeasonFilter] = useState('all');
  const [compFilter, setCompFilter] = useState('all');
  const [showAll, setShowAll] = useState(false);

  const rows = useMemo(() => getPlayerClubAchievements(game, player.id), [game, player.id]);

  const seasonOptions = useMemo(() => {
    const seen = new Map<string, number>();
    for (const r of rows) {
      if (!seen.has(r.seasonId)) seen.set(r.seasonId, r.seasonYear);
    }
    return [...seen.entries()]
      .sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))
      .map(([sid, year]) => ({ value: sid, label: formatSeasonLabel(year) }));
  }, [rows]);

  const compOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const r of rows) {
      if (!seen.has(r.competitionId)) seen.set(r.competitionId, r.competitionName);
    }
    return [...seen.entries()]
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([id, name]) => ({ value: id, label: name }));
  }, [rows]);

  const filtered = useMemo(
    () => rows.filter((row) => (
      matchesPlayerAchievementFilter(row, filter)
      && (seasonFilter === 'all' || row.seasonId === seasonFilter)
      && (compFilter === 'all' || row.competitionId === compFilter)
    )),
    [rows, filter, seasonFilter, compFilter],
  );
  const visible = showAll ? filtered : filtered.slice(0, DEFAULT_CLUB_ACHIEVEMENTS);

  const columns: Array<DataTableColumn<PlayerClubAchievement>> = [
    {
      key: 'season',
      header: 'Season',
      render: (row) => <span className="tabular-nums font-medium">{formatSeasonLabel(row.seasonYear)}</span>,
    },
    {
      key: 'competition',
      header: 'Competition',
      render: (row) => {
        const comp = game.competitions[row.competitionId];
        return (
          <Link
            to={`/competitions/${row.competitionId}?season=${encodeURIComponent(row.seasonId)}`}
            className="inline-flex items-center gap-2 font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
          >
            <CompetitionLogo
              competition={comp ?? { name: row.competitionName, shortName: row.competitionName, logo: null }}
              size={22}
            />
            <span className="whitespace-nowrap">{row.competitionName}</span>
          </Link>
        );
      },
    },
    {
      key: 'club',
      header: 'Club',
      render: (row) => {
        const clubDisplay = getClubDisplay(game, row.clubId);
        return (
          <Link
            to={`/clubs/${row.clubId}`}
            className="inline-flex items-center gap-2 text-[var(--muted)] transition-colors hover:text-[var(--accent)]"
          >
            <ClubLogo club={clubDisplay} size={20} />
            <span className="whitespace-nowrap">{clubDisplay.name}</span>
          </Link>
        );
      },
    },
    {
      key: 'achievement',
      header: 'Achievement',
      render: (row) => {
        const meta = getAchievementBadgeMeta(row.outcome, row.completed);
        return (
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums',
                meta.pillClass,
              )}
            >
              {row.completed && row.outcome === 'winner' ? (
                <Trophy className={cn('h-3 w-3 shrink-0', meta.iconClass)} aria-hidden="true" />
              ) : row.completed && (row.outcome === 'runner_up' || row.outcome === 'third_place') ? (
                <Medal className={cn('h-3 w-3 shrink-0', meta.iconClass)} aria-hidden="true" />
              ) : null}
              <span>{row.label}</span>
            </span>
            {!row.completed ? (
              <span className="text-[11px] text-[var(--muted)]">In progress</span>
            ) : null}
          </span>
        );
      },
    },
    { key: 'apps', header: 'Apps', align: 'right', render: (row) => row.appearances },
    { key: 'goals', header: 'Goals', align: 'right', render: (row) => row.goals },
    { key: 'assists', header: 'Assists', align: 'right', render: (row) => row.assists },
  ];

  return (
    <Card
      title="Club competition achievements"
      actions={
        rows.length > 0 ? (
          <span className="text-xs tabular-nums text-[var(--muted)]">
            {filtered.length} {filtered.length === 1 ? 'competition' : 'competitions'}
          </span>
        ) : undefined
      }
    >
      {rows.length > 0 ? (
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {PLAYER_ACHIEVEMENT_FILTERS.map((item) => (
              <button
                key={item.key}
                type="button"
                aria-pressed={filter === item.key}
                onClick={() => {
                  setFilter(item.key);
                  setShowAll(false);
                }}
                className={cn(
                  'rounded-lg px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
                  filter === item.key
                    ? 'bg-[var(--accent)] text-[#04120c] font-semibold'
                    : 'border border-[var(--border)] bg-[var(--surface-2)]/60 text-[var(--muted)] hover:text-[var(--text)]',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          <HistoryFilterBar
            seasonValue={seasonFilter}
            onSeasonChange={(value) => {
              setSeasonFilter(value);
              setShowAll(false);
            }}
            seasonOptions={seasonOptions}
            seasonAriaLabel="Filter achievements by season"
            competitionValue={compFilter}
            onCompetitionChange={(value) => {
              setCompFilter(value);
              setShowAll(false);
            }}
            competitionOptions={compOptions}
            competitionAriaLabel="Filter achievements by competition"
            onReset={() => {
              setSeasonFilter('all');
              setCompFilter('all');
              setShowAll(false);
            }}
          />
        </div>
      ) : null}

      <DataTable
        caption={`${player.displayName} club competition achievements`}
        columns={columns}
        rows={visible}
        getRowKey={(row) => `${row.seasonId}-${row.competitionId}-${row.clubId}`}
        emptyMessage="No club competition appearances recorded yet."
      />

      <ShowMoreFooter
        total={filtered.length}
        visible={visible.length}
        defaultLimit={DEFAULT_CLUB_ACHIEVEMENTS}
        expanded={showAll}
        onToggle={() => setShowAll((prev) => !prev)}
      />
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
          <PlayerInternationalStatsCard key={`intl-stats-${player.id}`} game={game} player={player} />
          <RecentForm game={game} player={player} />
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <PlayerClubHonorsCard key={`club-honors-${player.id}`} game={game} player={player} />
        <PlayerIndividualAwardsCard key={`individual-awards-${player.id}`} game={game} player={player} />
      </div>

      <PlayerClubAchievementsCard key={`club-achievements-${player.id}`} game={game} player={player} />
      <ClubHistoryCard game={game} player={player} />
      <InternationalHistoryCard game={game} player={player} />
      <TransferHistoryCard game={game} player={player} />
      <InjuryHistoryCard player={player} />
    </div>
  );
}
