import ExternalLink from 'lucide-react/icons/external-link';
import Medal from 'lucide-react/icons/medal';
import Trophy from 'lucide-react/icons/trophy';
import { useMemo, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import {
  BackButton,
  Badge,
  Card,
  DataTable,
  EmptyState,
  PageHeader,
  Select,
  StatCard,
  Tabs,
  buttonClasses,
} from '../../components/ui';
import type { DataTableColumn } from '../../components/ui';
import type { ClubPrizeRow } from './prizeMoney';
import { ClubLogo, CompetitionLogo, Flag, OvrBadge, PlayerAvailabilityBadges, PositionBadge } from '../../components/domain';
import { POSITION_GROUP } from '../../domain/constants';
import {
  cn,
  formatDate,
  formatMoney,
  formatSeasonLabel,
} from '../../domain/format';
import { getOverallRating } from '../../domain/ratings';
import { isNationalTeamId } from '../../domain/teams';
import {
  currentSeason,
  getClubStaff,
} from '../../domain/selectors';
import type {
  Club,
  Fixture,
  GameState,
  Player,
  Season,
} from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import { getAchievementBadgeMeta, getClubDisplay, getCountryDisplay } from '../display';
import {
  getClubCompetitionAchievements,
  getClubHonorSummary,
} from '../queries';
import type { ClubCompetitionAchievement } from '../queries';
import { getAgeInSeason } from '../season';
import {
  formatMatchScore,
  getClubFixtureOutcome,
  getClubScoreBadgeClasses,
} from '../matches/scoreFormat';
import { ClubStrengthBadge } from './ClubStrengthBadge';
import { estimateClubSeasonPrizes } from './prizeMoney';
import { HistoryFilterBar, ShowMoreFooter } from '../awards/HistoryControls';

const POSITION_GROUPS: Array<{ key: 'GK' | 'DEF' | 'MID' | 'FWD'; label: string }> = [
  { key: 'GK', label: 'Goalkeepers' },
  { key: 'DEF', label: 'Defenders' },
  { key: 'MID', label: 'Midfielders' },
  { key: 'FWD', label: 'Forwards' },
];

function roleLabel(role: 'head_coach' | 'assistant'): string {
  return role === 'head_coach' ? 'Head coach' : 'Assistant';
}

function SquadPanel({
  game,
  club,
  seniorPlayers,
  youthPlayers,
  season,
}: {
  game: GameState;
  club: Club;
  seniorPlayers: Player[];
  youthPlayers: Player[];
  season: Season;
}) {
  const [activeSquad, setActiveSquad] = useState<'senior' | 'u19'>('senior');
  const players = activeSquad === 'senior' ? seniorPlayers : youthPlayers;

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 border-b border-[var(--border)] pb-3">
        <button
          type="button"
          role="tab"
          aria-selected={activeSquad === 'senior'}
          onClick={() => setActiveSquad('senior')}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
            activeSquad === 'senior'
              ? 'bg-[var(--accent)] text-black font-semibold shadow-sm'
              : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)]'
          }`}
        >
          Senior squad ({seniorPlayers.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeSquad === 'u19'}
          onClick={() => setActiveSquad('u19')}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
            activeSquad === 'u19'
              ? 'bg-[var(--accent)] text-black font-semibold shadow-sm'
              : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)]'
          }`}
        >
          U19 Academy ({youthPlayers.length})
        </button>
      </div>

      {POSITION_GROUPS.map((group) => {
        const groupPlayers = players
          .filter((player) => POSITION_GROUP[player.position] === group.key)
          .sort((a, b) => getOverallRating(b) - getOverallRating(a) || a.displayName.localeCompare(b.displayName));

        const columns: Array<DataTableColumn<Player>> = [
          {
            key: 'player',
            header: 'Player',
            render: (player) => {
              const country = getCountryDisplay(game, player.nationalityId);
              return (
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/players/${player.id}`}
                    className="inline-flex items-center gap-2 font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
                  >
                    <Flag country={country} width={20} />
                    <span className="whitespace-nowrap">{player.displayName}</span>
                  </Link>
                  <PlayerAvailabilityBadges player={player} scope="club" compact />
                </div>
              );
            },
          },
          {
            key: 'position',
            header: 'Pos',
            render: (player) => <PositionBadge position={player.position} />,
          },
          {
            key: 'age',
            header: 'Age',
            align: 'right',
            render: (player) => getAgeInSeason(player.birthDate, season),
          },
          {
            key: 'overall',
            header: 'OVR',
            align: 'right',
            render: (player) => <OvrBadge value={getOverallRating(player)} size="sm" />,
          },
          {
            key: 'potential',
            header: 'Potential',
            align: 'right',
            render: (player) => (
              <span className="font-medium text-emerald-400">
                {player.attributes.potential ?? '—'}
              </span>
            ),
          },
          {
            key: 'value',
            header: 'Value',
            align: 'right',
            render: (player) => formatMoney(player.value),
          },
          {
            key: 'contract',
            header: 'Contract',
            align: 'right',
            render: (player) => player.contractUntilSeason,
          },
        ];

        return (
          <Card key={group.key} title={group.label}>
            <DataTable
              caption={`${club.name} ${group.label} squad`}
              columns={columns}
              rows={groupPlayers}
              getRowKey={(player) => player.id}
              emptyMessage={`No ${group.label.toLowerCase()} in the squad.`}
            />
          </Card>
        );
      })}
    </div>
  );
}

function ClubFixtures({
  game,
  club,
  season,
}: {
  game: GameState;
  club: Club;
  season: Season;
}) {
  const [competitionId, setCompetitionId] = useState('all');
  const fixtures = useMemo(
    () =>
      season.fixtures
        .filter((fixture) => fixture.homeClubId === club.id || fixture.awayClubId === club.id)
        .sort((a, b) => a.week - b.week || a.date.localeCompare(b.date) || a.id.localeCompare(b.id)),
    [season.fixtures, club.id],
  );
  const competitionIds = useMemo(
    () => [...new Set(fixtures.map((fixture) => fixture.competitionId))].sort(),
    [fixtures],
  );
  const filtered = useMemo(
    () => (competitionId === 'all' ? fixtures : fixtures.filter((fixture) => fixture.competitionId === competitionId)),
    [fixtures, competitionId],
  );

  const columns: Array<DataTableColumn<Fixture>> = [
    { key: 'week', header: 'Week', align: 'right', render: (fixture) => fixture.week },
    { key: 'date', header: 'Date', render: (fixture) => formatDate(fixture.date) },
    {
      key: 'competition',
      header: 'Competition',
      render: (fixture) => game.competitions[fixture.competitionId]?.shortName ?? fixture.competitionId,
    },
    {
      key: 'opponent',
      header: 'Opponent',
      render: (fixture) => {
        const home = fixture.homeClubId === club.id;
        const opponent = getClubDisplay(game, home ? fixture.awayClubId : fixture.homeClubId);
        return (
          <div className="flex items-center gap-2">
            <ClubLogo club={opponent} size={20} />
            <span className="whitespace-nowrap">{opponent.name}</span>
            <Badge tone={home ? 'success' : 'neutral'}>{home ? 'H' : 'A'}</Badge>
          </div>
        );
      },
    },
    {
      key: 'score',
      header: 'Score',
      align: 'center',
      render: (fixture) => {
        if (fixture.status !== 'completed') {
          return <span className="text-xs text-[var(--muted)]">Scheduled</span>;
        }
        const match = fixture.matchId ? season.matches[fixture.matchId] : null;
        const formatted = formatMatchScore(match, fixture);
        const outcome = getClubFixtureOutcome(club.id, fixture, match);

        return (
          <span
            className={cn(
              'inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-bold tabular-nums ring-1 ring-inset',
              outcome ? getClubScoreBadgeClasses(outcome) : 'bg-[var(--surface-2)] text-[var(--text)] ring-[var(--border)]',
            )}
          >
            <span>{formatted.score}</span>
            {formatted.suffix ? (
              <span className="text-[10px] font-semibold opacity-90">{formatted.suffix}</span>
            ) : null}
          </span>
        );
      },
    },
    {
      key: 'match',
      header: 'Match',
      align: 'right',
      render: (fixture) => (
        fixture.matchId ? (
          <Link
            to={`/matches/${fixture.matchId}`}
            className="font-semibold text-[var(--accent)] transition-colors hover:text-[var(--accent-strong)]"
          >
            View
          </Link>
        ) : (
          <span className="text-[var(--muted)]">—</span>
        )
      ),
    },
  ];

  if (fixtures.length === 0) {
    return (
      <EmptyState
        title="No fixtures for this club this season."
        description="Competition fixtures appear when the season calendar is generated."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="max-w-64">
        <Select
          label="Competition"
          value={competitionId}
          onChange={(event) => setCompetitionId(event.target.value)}
        >
          <option value="all">All competitions</option>
          {competitionIds.map((id) => (
            <option key={id} value={id}>
              {game.competitions[id]?.name ?? id}
            </option>
          ))}
        </Select>
      </div>
      <DataTable
        caption={`${club.name} fixtures`}
        columns={columns}
        rows={filtered}
        getRowKey={(fixture) => fixture.id}
        emptyMessage="No fixtures for this competition."
      />
    </div>
  );
}

type ClubHistoryCategory = 'all' | 'leagues' | 'cups' | 'continental' | 'youth';

const CLUB_HISTORY_FILTERS: ReadonlyArray<{ key: ClubHistoryCategory; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'leagues', label: 'Leagues' },
  { key: 'cups', label: 'Cups' },
  { key: 'continental', label: 'Continental & World' },
  { key: 'youth', label: 'Youth' },
];

function matchesClubHistoryFilter(row: ClubCompetitionAchievement, filter: ClubHistoryCategory): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'leagues':
      return row.competitionType === 'league';
    case 'cups':
      return row.competitionType === 'cup'
        || row.competitionType === 'domestic_cup'
        || row.competitionType === 'domestic_super_cup';
    case 'continental':
      return row.competitionType === 'continental'
        || row.competitionType === 'continental_super_cup'
        || row.competitionType === 'club_world_cup';
    case 'youth':
      return row.competitionType === 'youth';
  }
}

function seasonLabelFor(game: GameState, seasonId: string): string {
  const season = game.seasons.find((candidate) => candidate.id === seasonId);
  return season ? formatSeasonLabel(season.year) : seasonId;
}

const DEFAULT_CLUB_HONOR_COMPETITIONS = 5;
const DEFAULT_CLUB_HONOR_PILLS = 6;
const DEFAULT_CLUB_HISTORY_ROWS = 8;

function ClubHistory({
  game,
  club,
}: {
  game: GameState;
  club: Club;
}) {
  const [honorSeasonFilter, setHonorSeasonFilter] = useState('all');
  const [honorCompFilter, setHonorCompFilter] = useState('all');
  const [showAllHonors, setShowAllHonors] = useState(false);
  const [expandedHonorComps, setExpandedHonorComps] = useState<Record<string, boolean>>({});

  const [categoryFilter, setCategoryFilter] = useState<ClubHistoryCategory>('all');
  const [historySeasonFilter, setHistorySeasonFilter] = useState('all');
  const [historyCompFilter, setHistoryCompFilter] = useState('all');
  const [showAllHistory, setShowAllHistory] = useState(false);

  const achievements = useMemo(() => getClubCompetitionAchievements(game, club.id), [game, club.id]);
  const honorSummary = useMemo(() => getClubHonorSummary(game, club.id), [game, club.id]);

  const honorSeasonOptions = useMemo(() => {
    const seen = new Map<string, number>();
    for (const row of honorSummary) {
      for (const sid of [...row.winners, ...row.runnersUp, ...row.thirdPlaces]) {
        if (seen.has(sid)) continue;
        const year = game.seasons.find((s) => s.id === sid)?.year ?? 0;
        seen.set(sid, year);
      }
    }
    return [...seen.entries()]
      .sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))
      .map(([sid, year]) => ({ value: sid, label: year > 0 ? formatSeasonLabel(year) : sid }));
  }, [honorSummary, game.seasons]);

  const honorCompOptions = useMemo(
    () => honorSummary.map((row) => ({ value: row.competitionId, label: row.competitionName })),
    [honorSummary],
  );

  const filteredHonorSummary = useMemo(() => {
    return honorSummary
      .filter((row) => honorCompFilter === 'all' || row.competitionId === honorCompFilter)
      .map((row) => {
        if (honorSeasonFilter === 'all') return row;
        return {
          ...row,
          winners: row.winners.filter((sid) => sid === honorSeasonFilter),
          runnersUp: row.runnersUp.filter((sid) => sid === honorSeasonFilter),
          thirdPlaces: row.thirdPlaces.filter((sid) => sid === honorSeasonFilter),
        };
      })
      .filter((row) => row.winners.length > 0 || row.runnersUp.length > 0 || row.thirdPlaces.length > 0);
  }, [honorSummary, honorCompFilter, honorSeasonFilter]);

  const visibleHonorSummary = showAllHonors
    ? filteredHonorSummary
    : filteredHonorSummary.slice(0, DEFAULT_CLUB_HONOR_COMPETITIONS);

  const historySeasonOptions = useMemo(() => {
    const seen = new Map<string, number>();
    for (const row of achievements) {
      if (!seen.has(row.seasonId)) seen.set(row.seasonId, row.seasonYear);
    }
    return [...seen.entries()]
      .sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))
      .map(([sid, year]) => ({ value: sid, label: formatSeasonLabel(year) }));
  }, [achievements]);

  const historyCompOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const row of achievements) {
      if (!seen.has(row.competitionId)) seen.set(row.competitionId, row.competitionName);
    }
    return [...seen.entries()]
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([id, name]) => ({ value: id, label: name }));
  }, [achievements]);

  const filteredAchievements = useMemo(
    () => achievements.filter((row) => (
      matchesClubHistoryFilter(row, categoryFilter)
      && (historySeasonFilter === 'all' || row.seasonId === historySeasonFilter)
      && (historyCompFilter === 'all' || row.competitionId === historyCompFilter)
    )),
    [achievements, categoryFilter, historySeasonFilter, historyCompFilter],
  );

  const visibleAchievements = showAllHistory
    ? filteredAchievements
    : filteredAchievements.slice(0, DEFAULT_CLUB_HISTORY_ROWS);

  const totalTitles = useMemo(
    () => filteredHonorSummary.reduce((sum, row) => sum + row.winners.length, 0),
    [filteredHonorSummary],
  );
  const totalRunnersUp = useMemo(
    () => filteredHonorSummary.reduce((sum, row) => sum + row.runnersUp.length, 0),
    [filteredHonorSummary],
  );
  const totalThirds = useMemo(
    () => filteredHonorSummary.reduce((sum, row) => sum + row.thirdPlaces.length, 0),
    [filteredHonorSummary],
  );
  const promotions = useMemo(
    () =>
      [...club.promotionHistory].sort((a, b) => {
        const aYear = game.seasons.find((season) => season.id === a.seasonId)?.year ?? 0;
        const bYear = game.seasons.find((season) => season.id === b.seasonId)?.year ?? 0;
        return bYear - aYear || a.seasonId.localeCompare(b.seasonId);
      }),
    [club.promotionHistory, game.seasons],
  );

  const achievementColumns: Array<DataTableColumn<ClubCompetitionAchievement>> = [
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
              <span className="text-[11px] font-medium text-[var(--muted)]">In progress</span>
            ) : null}
          </span>
        );
      },
    },
    {
      key: 'details',
      header: 'Record',
      align: 'right',
      render: (row) => {
        if (row.competitionType === 'league' && row.points !== undefined && row.played !== undefined) {
          return (
            <span className="tabular-nums text-xs text-[var(--muted)]">
              {row.points} pts · {row.played} P
            </span>
          );
        }
        return (
          <span className="text-xs text-[var(--muted)]">
            {row.completed ? 'Completed' : 'Active'}
          </span>
        );
      },
    },
  ];

  const honorsSummaryText = [
    totalTitles > 0 ? `${totalTitles} ${totalTitles === 1 ? 'title' : 'titles'}` : null,
    totalRunnersUp > 0 ? `${totalRunnersUp} runner-up` : null,
    totalThirds > 0 ? `${totalThirds} 3rd place` : null,
  ].filter(Boolean).join(' · ');

  return (
    <div className="space-y-5">
      <Card
        title="Honors"
        actions={
          honorsSummaryText ? (
            <span className="text-xs font-medium tabular-nums text-[var(--muted)]">
              {honorsSummaryText}
            </span>
          ) : undefined
        }
      >
        {honorSummary.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">No honors recorded yet.</p>
        ) : (
          <>
            <HistoryFilterBar
              className="mb-4"
              seasonValue={honorSeasonFilter}
              onSeasonChange={(value) => {
                setHonorSeasonFilter(value);
                setShowAllHonors(false);
              }}
              seasonOptions={honorSeasonOptions}
              seasonAriaLabel="Filter honors by season"
              competitionValue={honorCompFilter}
              onCompetitionChange={(value) => {
                setHonorCompFilter(value);
                setShowAllHonors(false);
              }}
              competitionOptions={honorCompOptions}
              competitionAriaLabel="Filter honors by competition"
              onReset={() => {
                setHonorSeasonFilter('all');
                setHonorCompFilter('all');
                setShowAllHonors(false);
              }}
            />

            {visibleHonorSummary.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">No honors match the selected filter.</p>
            ) : (
              <ul className="divide-y divide-[var(--border)]/60">
                {visibleHonorSummary.map((row) => {
                  const comp = game.competitions[row.competitionId];
                  const allPills: Array<{ kind: 'winner' | 'runner_up' | 'third_place'; seasonId: string; year: number }> = [
                    ...row.winners.map((seasonId) => ({
                      kind: 'winner' as const,
                      seasonId,
                      year: game.seasons.find((s) => s.id === seasonId)?.year ?? 0,
                    })),
                    ...row.runnersUp.map((seasonId) => ({
                      kind: 'runner_up' as const,
                      seasonId,
                      year: game.seasons.find((s) => s.id === seasonId)?.year ?? 0,
                    })),
                    ...row.thirdPlaces.map((seasonId) => ({
                      kind: 'third_place' as const,
                      seasonId,
                      year: game.seasons.find((s) => s.id === seasonId)?.year ?? 0,
                    })),
                  ].sort((a, b) => b.year - a.year || b.seasonId.localeCompare(a.seasonId));

                  const isCompExpanded = Boolean(expandedHonorComps[row.competitionId]);
                  const shownPills = isCompExpanded ? allPills : allPills.slice(0, DEFAULT_CLUB_HONOR_PILLS);
                  const hiddenPillCount = allPills.length - shownPills.length;

                  return (
                    <li
                      key={row.competitionId}
                      className="flex flex-col gap-2.5 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <CompetitionLogo
                          competition={comp ?? { name: row.competitionName, shortName: row.competitionName, logo: null }}
                          size={28}
                        />
                        <div className="min-w-0">
                          <Link
                            to={`/competitions/${row.competitionId}`}
                            className="block truncate text-sm font-semibold text-[var(--text)] transition-colors hover:text-[var(--accent)]"
                          >
                            {row.competitionName}
                          </Link>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs tabular-nums">
                            {row.winners.length > 0 ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
                                <Trophy className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                                Winner ×{row.winners.length}
                              </span>
                            ) : null}
                            {row.runnersUp.length > 0 ? (
                              <span className="inline-flex items-center gap-1 font-medium text-slate-300">
                                <Medal className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
                                Runner-up ×{row.runnersUp.length}
                              </span>
                            ) : null}
                            {row.thirdPlaces.length > 0 ? (
                              <span className="inline-flex items-center gap-1 font-medium text-orange-300">
                                <Medal className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />
                                3rd place ×{row.thirdPlaces.length}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 sm:max-w-[55%] sm:justify-end">
                        {shownPills.map((pill) => {
                          const label = seasonLabelFor(game, pill.seasonId);
                          if (pill.kind === 'winner') {
                            return (
                              <Link
                                key={`w-${pill.seasonId}`}
                                to={`/competitions/${row.competitionId}?season=${encodeURIComponent(pill.seasonId)}`}
                                title={`Winner · ${label}`}
                                className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-amber-300 transition-colors hover:border-amber-400/60"
                              >
                                <Trophy className="h-3 w-3 text-amber-400" aria-hidden="true" />
                                {label}
                              </Link>
                            );
                          }
                          if (pill.kind === 'runner_up') {
                            return (
                              <Link
                                key={`r-${pill.seasonId}`}
                                to={`/competitions/${row.competitionId}?season=${encodeURIComponent(pill.seasonId)}`}
                                title={`Runner-up · ${label}`}
                                className="inline-flex items-center gap-1 rounded-full border border-slate-400/35 bg-slate-400/15 px-2.5 py-0.5 text-xs font-medium tabular-nums text-slate-200 transition-colors hover:border-slate-300/60"
                              >
                                {label}
                                <span className="text-[10px] opacity-80">2nd</span>
                              </Link>
                            );
                          }
                          return (
                            <Link
                              key={`t-${pill.seasonId}`}
                              to={`/competitions/${row.competitionId}?season=${encodeURIComponent(pill.seasonId)}`}
                              title={`3rd place · ${label}`}
                              className="inline-flex items-center gap-1 rounded-full border border-orange-500/35 bg-orange-500/15 px-2.5 py-0.5 text-xs font-medium tabular-nums text-orange-300 transition-colors hover:border-orange-400/60"
                            >
                              {label}
                              <span className="text-[10px] opacity-80">3rd</span>
                            </Link>
                          );
                        })}
                        {hiddenPillCount > 0 ? (
                          <button
                            type="button"
                            onClick={() => setExpandedHonorComps((prev) => ({ ...prev, [row.competitionId]: true }))}
                            className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-0.5 text-xs font-medium tabular-nums text-[var(--muted)] transition-colors hover:border-[var(--accent)]/60 hover:text-[var(--text)]"
                          >
                            +{hiddenPillCount} more
                          </button>
                        ) : isCompExpanded && allPills.length > DEFAULT_CLUB_HONOR_PILLS ? (
                          <button
                            type="button"
                            onClick={() => setExpandedHonorComps((prev) => ({ ...prev, [row.competitionId]: false }))}
                            className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-0.5 text-xs font-medium text-[var(--muted)] transition-colors hover:border-[var(--accent)]/60 hover:text-[var(--text)]"
                          >
                            Show less
                          </button>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            <ShowMoreFooter
              total={filteredHonorSummary.length}
              visible={visibleHonorSummary.length}
              defaultLimit={DEFAULT_CLUB_HONOR_COMPETITIONS}
              expanded={showAllHonors}
              onToggle={() => setShowAllHonors((prev) => !prev)}
            />
          </>
        )}
      </Card>

      <Card
        title="Competition history"
        actions={
          <span className="text-xs tabular-nums text-[var(--muted)]">
            {filteredAchievements.length} {filteredAchievements.length === 1 ? 'entry' : 'entries'}
          </span>
        }
      >
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {CLUB_HISTORY_FILTERS.map((filter) => (
              <button
                key={filter.key}
                type="button"
                aria-pressed={categoryFilter === filter.key}
                onClick={() => {
                  setCategoryFilter(filter.key);
                  setShowAllHistory(false);
                }}
                className={cn(
                  'rounded-lg px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
                  categoryFilter === filter.key
                    ? 'bg-[var(--accent)] text-[#04120c] font-semibold'
                    : 'border border-[var(--border)] bg-[var(--surface-2)]/60 text-[var(--muted)] hover:text-[var(--text)]',
                )}
              >
                {filter.label}
              </button>
            ))}
          </div>

          <HistoryFilterBar
            seasonValue={historySeasonFilter}
            onSeasonChange={(value) => {
              setHistorySeasonFilter(value);
              setShowAllHistory(false);
            }}
            seasonOptions={historySeasonOptions}
            seasonAriaLabel="Filter competition history by season"
            competitionValue={historyCompFilter}
            onCompetitionChange={(value) => {
              setHistoryCompFilter(value);
              setShowAllHistory(false);
            }}
            competitionOptions={historyCompOptions}
            competitionAriaLabel="Filter competition history by competition"
            onReset={() => {
              setHistorySeasonFilter('all');
              setHistoryCompFilter('all');
              setShowAllHistory(false);
            }}
          />
        </div>

        <DataTable
          caption={`${club.name} competition history`}
          columns={achievementColumns}
          rows={visibleAchievements}
          getRowKey={(row) => `${row.seasonId}-${row.competitionId}`}
          emptyMessage="No competition achievements recorded for this filter."
        />

        <ShowMoreFooter
          total={filteredAchievements.length}
          visible={visibleAchievements.length}
          defaultLimit={DEFAULT_CLUB_HISTORY_ROWS}
          expanded={showAllHistory}
          onToggle={() => setShowAllHistory((prev) => !prev)}
        />
      </Card>

      <Card title="Promotion and relegation">
        {promotions.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">No promotions or relegations recorded.</p>
        ) : (
          <ul className="divide-y divide-[var(--border)]/60">
            {promotions.map((record) => {
              const season = game.seasons.find((candidate) => candidate.id === record.seasonId);
              const from = game.competitions[record.fromCompetitionId]?.name ?? record.fromCompetitionId;
              const to = game.competitions[record.toCompetitionId]?.name ?? record.toCompetitionId;
              return (
                <li key={`${record.seasonId}-${record.type}`} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="text-xs text-[var(--muted)]">
                    {season ? formatSeasonLabel(season.year) : record.seasonId}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm text-[var(--text)]">
                    {from} → {to}
                  </span>
                  <Badge tone={record.type === 'promoted' ? 'success' : 'danger'}>
                    {record.type === 'promoted' ? 'Promoted' : 'Relegated'}
                  </Badge>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}

function StaffCard({
  game,
  club,
  season,
}: {
  game: GameState;
  club: Club;
  season: Season;
}) {
  const staff = useMemo(
    () =>
      getClubStaff(game.staff, club.id)
        .sort((a, b) => (a.role === b.role ? a.displayName.localeCompare(b.displayName) : a.role === 'head_coach' ? -1 : 1)),
    [game.staff, club.id],
  );

  return (
    <Card title="Staff">
      {staff.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">No staff assigned.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {staff.map((member) => {
            const country = getCountryDisplay(game, member.nationalityId);
            return (
              <Link
                key={member.id}
                to={`/staff/${member.id}`}
                className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/50 px-3 py-2.5 transition-colors hover:border-[var(--accent)]/50"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Flag country={country} width={20} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-[var(--text)]">
                      {member.displayName}
                    </span>
                    <span className="block text-[11px] text-[var(--muted)]">
                      {roleLabel(member.role)} · age {getAgeInSeason(member.birthDate, season)}
                    </span>
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </Card>
  );
}

function ClubPrizeEstimate({
  game,
  club,
  season,
}: {
  game: GameState;
  club: Club;
  season: Season;
}) {
  const { rows, total } = useMemo(
    () => estimateClubSeasonPrizes(game, club.id, season),
    [game, club.id, season],
  );
  const columns: Array<DataTableColumn<ClubPrizeRow>> = [
    { key: 'competition', header: 'Competition', render: (row) => row.competitionName },
    { key: 'quality', header: 'Quality', render: (row) => row.quality },
    { key: 'progress', header: 'Progress', render: (row) => row.progress },
    {
      key: 'prize',
      header: 'Estimate',
      align: 'right',
      render: (row) => <span className="font-medium text-emerald-400">{formatMoney(row.amount)}</span>,
    },
  ];

  return (
    <Card
      title="Season prize estimate"
      actions={
        <span className="text-xs text-[var(--muted)]">
          Estimate only · based on competition quality and progress
        </span>
      }
    >
      {rows.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">No prize estimate for this season.</p>
      ) : (
        <div className="space-y-3">
          <DataTable
            caption={`${club.name} season prize estimate`}
            columns={columns}
            rows={rows}
            getRowKey={(row) => row.competitionId}
          />
          <div className="flex items-center justify-end gap-3 border-t border-[var(--border)] pt-3 text-sm">
            <span className="text-[var(--muted)]">Total</span>
            <span className="font-semibold tabular-nums text-[var(--text)]">{formatMoney(total)}</span>
          </div>
        </div>
      )}
    </Card>
  );
}

const CLUB_TABS = new Set(['squad', 'fixtures', 'history']);

export function ClubPage() {
  const { clubId } = useParams<{ clubId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const game = useCareerStore((state) => state.career);
  const club = game && clubId ? game.clubs[clubId] ?? null : null;

  const { players, youthPlayers, averageOverall, payroll } = useMemo(() => {
    if (!game || !club) {
      return { players: [] as Player[], youthPlayers: [] as Player[], averageOverall: 0, payroll: 0 };
    }
    const senior: Player[] = [];
    const youth: Player[] = [];
    let ovrSum = 0;
    let payrollSum = 0;
    for (const id in game.players) {
      const player = game.players[id];
      if (player.clubId !== club.id || player.retired) continue;
      if (player.squad === 'u19') {
        youth.push(player);
      } else if ((player.squad ?? 'senior') === 'senior') {
        senior.push(player);
        ovrSum += getOverallRating(player);
        payrollSum += player.salary;
      }
    }
    return {
      players: senior,
      youthPlayers: youth,
      averageOverall: senior.length === 0 ? 0 : Math.round(ovrSum / senior.length),
      payroll: payrollSum,
    };
  }, [game, club]);

  if (!game) return null;

  const rawTab = searchParams.get('tab');
  const activeTab = rawTab && CLUB_TABS.has(rawTab) ? rawTab : 'squad';
  const changeTab = (nextTab: string) => {
    const next = new URLSearchParams(searchParams);
    if (nextTab === 'squad') next.delete('tab');
    else next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };

  if (clubId && isNationalTeamId(clubId)) {
    return <Navigate to={`/national-teams/${clubId}`} replace />;
  }

  if (!club) {
    return (
      <EmptyState
        title="Club not found."
        description="This club is not part of the loaded career."
        action={
          <Link to="/clubs" className={buttonClasses()}>
            Back to clubs
          </Link>
        }
      />
    );
  }

  const season = currentSeason(game);
  const country = getCountryDisplay(game, club.countryId);
  const competition = game.competitions[club.competitionId] ?? null;
  const nextCompetition = club.nextCompetitionId
    ? game.competitions[club.nextCompetitionId] ?? null
    : null;

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <ClubLogo club={club} size={64} className="mt-1" />
        <PageHeader
          className="min-w-0 flex-1"
          title={club.name}
          eyebrow={`${country.name} · ${competition?.name ?? 'League'}`}
          description={
            <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
              <Flag country={country} width={20} />
              <span>{club.city}</span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span>{club.stadium}</span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span>{club.capacity.toLocaleString('en-GB')} capacity</span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span>Founded {club.founded}</span>
            </span>
          }
          actions={
            <>
              <BackButton fallbackTo="/clubs" fallbackLabel="Back to clubs" />
              {competition ? (
                <Link
                  to={`/competitions/${competition.id}`}
                  className={buttonClasses({ variant: 'secondary', size: 'sm' })}
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  League
                </Link>
              ) : null}
            </>
          }
        />
      </div>

      {nextCompetition ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-200">
          <Badge tone="info">Next season</Badge>
          <span>
            {competition?.name ?? club.competitionId} → {nextCompetition.name}
          </span>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard label="Squad" value={players.length} detail="Active players" />
        <StatCard label="Average overall" value={averageOverall || '—'} detail="Senior squad" />
        <StatCard label="Payroll" value={formatMoney(payroll)} detail="Weekly wages" />
        <StatCard label="Transfer budget" value={formatMoney(club.transferBudget)} detail="Available funds" />
        <StatCard label="Wage budget" value={formatMoney(club.wageBudget)} detail="Weekly ceiling" />
        <StatCard
          label="Wage room"
          value={formatMoney(Math.max(0, club.wageBudget - payroll))}
          detail="Weekly headroom"
        />
        <StatCard
          label="Strength"
          value={<ClubStrengthBadge club={club} />}
          detail={`Tier ${club.tier} · Reputation ${club.reputation}`}
        />
      </div>

      <ClubPrizeEstimate game={game} club={club} season={season} />

      <StaffCard game={game} club={club} season={season} />

      <Tabs
        value={activeTab}
        onChange={changeTab}
        ariaLabel={`${club.name} sections`}
        items={[
          {
            value: 'squad',
            label: 'Squad',
            panel: (
              <SquadPanel
                game={game}
                club={club}
                seniorPlayers={players}
                youthPlayers={youthPlayers}
                season={season}
              />
            ),
          },
          {
            value: 'fixtures',
            label: 'Fixtures',
            panel: <ClubFixtures game={game} club={club} season={season} />,
          },
          {
            value: 'history',
            label: 'History',
            panel: <ClubHistory key={club.id} game={game} club={club} />,
          },
        ]}
      />
    </div>
  );
}
