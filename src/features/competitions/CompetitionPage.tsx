import Award from 'lucide-react/icons/award';
import CalendarDays from 'lucide-react/icons/calendar-days';
import { useMemo } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ClubLogo, CompetitionLogo, Flag, FormBadge, NationalTeamLogo, SeasonSelector } from '../../components/domain';
import {
  BackButton,
  Badge,
  Card,
  Combobox,
  DataTable,
  EmptyState,
  PageHeader,
  Select,
  Tabs,
  buttonClasses,
} from '../../components/ui';
import type { DataTableColumn } from '../../components/ui';
import { formatDate, formatSeasonLabel } from '../../domain/format';
import { currentSeason } from '../../domain/selectors';
import type {
  Competition,
  ContinentalStage,
  Fixture,
  FixtureStage,
  GameState,
  Match,
  Season,
  Standing,
} from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import { isNationalTeamId } from '../../domain/teams';
import { getTournamentTeamIds } from '../../sim/international/participants';
import {
  CONTINENTAL_CUP_QUOTA,
  getBestRankedTierRows,
  getNationsLeagueContinentalQualifiedSet,
  getNationsLeaguePositionZone,
  getQualifierDetailedStatuses,
  getWcqBestRankedSpecs,
  getWcqRound1Fixtures,
  getWorldCupHostIds,
  getMidseasonTournamentsForYear,
  getSummerTournamentsForYear,
  getTournamentHostIds,
  isDrawnTournament,
  isInauguralU20WcQualifierSeason,
  isInternationalCompetition,
  NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION,
  resolveWcqCycleView,
  type BestRankedRow,
} from '../../sim/international';
import { getCompetitionSeasons } from './competitionSeasons';
import { getCurrentKnockoutStage, getCurrentRoundValue, hasFixtureRound, KNOCKOUT_STAGES } from './currentRound';
import { getClubDisplay, getCountryDisplay, getFixtureStageLabel, getFixtureVenueLabel, getTeamHref } from '../display';
import {
  getCompetitionFixtures,
  getCompetitionProgress,
  getCompetitionTable,
  getTopAssists,
  getTopScorers,
  getTournamentAwards,
} from '../queries';
import type { ScorerRow } from '../queries';
import { TournamentAwardsStrip } from '../awards/TournamentAwardsStrip';
import { formatMatchScore } from '../matches/scoreFormat';
import { getFixtureTeamOptions } from '../matches/fixtureTeams';
import { KnockoutBracket } from './KnockoutBracket';
import { PlayoffBracket } from './PlayoffBracket';
import { QualificationPathwayPanel } from './QualificationPathwayPanel';
import { hasQualificationPathway } from './qualificationPathway';
import { TournamentDrawPanel } from './TournamentDrawPanel';
import { getActivePromotionPairs, type ActivePromotionPair } from '../../sim/season/promotion';
import {
  computeConfederationCoefficientTable,
  type LeagueSlotAllocation,
} from '../../sim/schedule/coefficients';
import { CONFEDERATION_PYRAMIDS } from '../../sim/schedule/continental';
import { getConfederationTierMeta } from './confederationRankingsModel';

type ZoneTone = 'success' | 'warning' | 'danger' | 'info';

interface Zone {
  label: string;
  tone: ZoneTone;
}

function stageLabel(stage: ContinentalStage): string {
  return stage === 'complete' ? 'Complete' : (getFixtureStageLabel(stage) ?? 'Preliminary round');
}

function confederationLabel(competitionId: string): string {
  const slug = competitionId.replace(/^competition:/, '');
  if (slug.startsWith('wcq-') || slug.startsWith('u20q-')) {
    const confederation = slug.slice(slug.indexOf('-') + 1);
    if (confederation === 'uefa') return 'UEFA';
    if (confederation === 'conmebol') return 'CONMEBOL';
    if (confederation === 'concacaf') return 'CONCACAF';
    if (confederation === 'caf') return 'CAF';
    if (confederation === 'afc') return 'AFC';
    if (confederation === 'ofc') return 'OFC';
    return 'World';
  }
  if (
    slug.includes('world-cup')
    || slug.startsWith('fifa-')
    || slug.startsWith('international-')
  ) {
    return 'World';
  }
  if (
    slug.startsWith('aff-')
    || slug.startsWith('waff-')
    || slug.startsWith('saff-')
    || slug.startsWith('eaff-')
    || slug.startsWith('cafa-')
  ) {
    return 'AFC';
  }
  if (slug.startsWith('conmebol-')) return 'CONMEBOL';
  if (slug.startsWith('concacaf-')) return 'CONCACAF';
  if (slug.startsWith('afc-')) return 'AFC';
  if (slug.startsWith('caf-')) return 'CAF';
  if (slug.startsWith('ofc-')) return 'OFC';
  return 'UEFA';
}

interface ContinentalZoneInfo {
  slots: LeagueSlotAllocation;
  labels: { c1: string; c2: string; c3: string };
}

function getContinentalZoneInfoForLeague(
  game: GameState,
  season: Season,
  competition: Competition,
): ContinentalZoneInfo | null {
  if (
    competition.type !== 'league'
    || competition.tier !== 1
    || competition.createdSeasonId
    || !competition.countryId
  ) {
    return null;
  }
  const pyramid = CONFEDERATION_PYRAMIDS.find((p) => p.countries.includes(competition.countryId!));
  if (!pyramid) return null;
  const rows = computeConfederationCoefficientTable(pyramid, {
    countries: game.countries,
    competitions: game.competitions,
    clubs: game.clubs,
    seasons: game.seasons,
    currentYear: season.year,
  });
  const slots = rows.find((row) => row.competitionId === competition.id)?.slots ?? null;
  if (!slots) return null;
  const [c1Meta, c2Meta, c3Meta] = getConfederationTierMeta(pyramid.confederation, game.competitions);
  return {
    slots,
    labels: {
      c1: c1Meta.shortName,
      c2: c2Meta.shortName,
      c3: c3Meta.shortName,
    },
  };
}

function zoneFor(
  competition: Competition,
  index: number,
  total: number,
  promotionPair: ActivePromotionPair | null,
  relegationPair: ActivePromotionPair | null,
  continentalZoneInfo: ContinentalZoneInfo | null,
): Zone | null {
  if (competition.tier === 1) {
    if (relegationPair && index >= total - relegationPair.slots) {
      return { label: 'Relegation', tone: 'danger' };
    }
    if (!competition.createdSeasonId && continentalZoneInfo) {
      const { slots, labels } = continentalZoneInfo;
      const c1End = slots.c1Direct + slots.c1Qual;
      const c2End = c1End + slots.c2Direct + slots.c2Qual;
      const c3End = c2End + slots.c3Direct + slots.c3Qual;

      if (index < slots.c1Direct) return { label: labels.c1, tone: 'info' };
      if (index < c1End) return { label: `${labels.c1} (Qual)`, tone: 'info' };
      if (index < c1End + slots.c2Direct) return { label: labels.c2, tone: 'warning' };
      if (index < c2End) return { label: `${labels.c2} (Qual)`, tone: 'warning' };
      if (index < c2End + slots.c3Direct) return { label: labels.c3, tone: 'success' };
      if (index < c3End) return { label: `${labels.c3} (Qual)`, tone: 'success' };
    }
    return null;
  }

  if (competition.tier === 2 || competition.tier === 3) {
    if (promotionPair) {
      if (promotionPair.kind === 'seeded-playoff') {
        if (index < 2) return { label: 'Promotion', tone: 'success' };
        if (index < 6) return { label: 'Play-offs', tone: 'warning' };
      } else if (index < promotionPair.slots) {
        return { label: 'Promotion', tone: 'success' };
      }
    }
    if (relegationPair && index >= total - relegationPair.slots) {
      return { label: 'Relegation', tone: 'danger' };
    }
    return null;
  }

  return null;
}

function buildLeagueMovementHints(
  game: GameState,
  promotionPair: ActivePromotionPair | null,
  relegationPair: ActivePromotionPair | null,
): string[] {
  const hints: string[] = [];
  if (promotionPair) {
    const topName = game.competitions[promotionPair.topCompetitionId]?.name ?? 'the division above';
    hints.push(
      promotionPair.kind === 'seeded-playoff'
        ? `Promotion to ${topName}: Top 2 promoted and positions 3–6 enter the play-offs (3 up, 3 down).`
        : `Promotion to ${topName}: Top ${promotionPair.slots} promoted / bottom ${promotionPair.slots} relegated automatically (no play-offs).`,
    );
  }
  if (relegationPair) {
    const lowerName = game.competitions[relegationPair.lowerCompetitionId]?.name ?? 'the division below';
    hints.push(
      relegationPair.kind === 'seeded-playoff'
        ? `Relegation to ${lowerName}: Bottom 3 relegated (3 up, 3 down).`
        : `Relegation to ${lowerName}: Top ${relegationPair.slots} promoted / bottom ${relegationPair.slots} relegated automatically.`,
    );
  }
  if (hints.length === 0) {
    hints.push('No automatic promotion or relegation for this league.');
  }
  return hints;
}

const SIX_GROUP_BEST_THIRD_COMPETITIONS = new Set([
  'competition:fifa-u20-world-cup',
  'competition:uefa-euro',
  'competition:afc-asian-cup',
  'competition:caf-afcon',
]);

function BestRankedTableCard({
  game,
  title,
  rows,
  qualificationLabel,
  playoffLabel = 'Play-off',
}: {
  game: GameState;
  title: string;
  rows: BestRankedRow[];
  qualificationLabel: string;
  playoffLabel?: string;
}) {
  if (rows.length === 0) return null;
  const hostSet = new Set(getWorldCupHostIds(game));
  const isAdjusted = rows.some((r) => r.adjustedForGroupSize);

  const columns: Array<DataTableColumn<BestRankedRow>> = [
    {
      key: 'position',
      header: 'Pos',
      align: 'right',
      width: '2.5rem',
      render: (_row, index) => (
        <span className="text-xs tabular-nums text-[var(--muted)]">{index + 1}</span>
      ),
    },
    {
      key: 'club',
      header: 'Nation',
      render: (row) => {
        const team = getClubDisplay(game, row.clubId);
        const nt = isNationalTeamId(row.clubId) ? game.nationalTeams?.[row.clubId] : undefined;
        return (
          <Link
            to={getTeamHref(row.clubId)}
            className="inline-flex items-center gap-2 font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
          >
            {nt ? (
              <NationalTeamLogo
                country={getCountryDisplay(game, nt.countryId)}
                tier={nt.tier}
                size={24}
              />
            ) : (
              <ClubLogo club={team} size={20} />
            )}
            <span className="whitespace-nowrap">{team.name}</span>
          </Link>
        );
      },
    },
    {
      key: 'group',
      header: 'Grp',
      align: 'right',
      render: (row) => <span className="text-xs font-medium text-[var(--muted)]">{row.group}</span>,
    },
    { key: 'played', header: 'P', align: 'right', render: (row) => row.played },
    { key: 'won', header: 'W', align: 'right', render: (row) => row.won },
    { key: 'drawn', header: 'D', align: 'right', render: (row) => row.drawn },
    { key: 'lost', header: 'L', align: 'right', render: (row) => row.lost },
    {
      key: 'goalDifference',
      header: 'GD',
      align: 'right',
      render: (row) => {
        const diff = row.goalsFor - row.goalsAgainst;
        return diff > 0 ? `+${diff}` : diff;
      },
    },
    {
      key: 'points',
      header: 'Pts',
      align: 'right',
      render: (row) => <span className="font-semibold text-[var(--text)]">{row.points}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => {
        if (row.excluded) {
          return hostSet.has(row.clubId)
            ? <Badge tone="info">Host</Badge>
            : <Badge tone="success">Group Winner</Badge>;
        }
        if (row.qualified) return <Badge tone="success">{qualificationLabel}</Badge>;
        if (row.playoff) return <Badge tone="warning">{playoffLabel}</Badge>;
        return <span className="text-xs text-[var(--muted)]">—</span>;
      },
    },
  ];

  return (
    <Card title={title}>
      {isAdjusted ? (
        <p className="mb-3 text-xs text-[var(--muted)]">
          Results against bottom-placed team(s) in larger groups are excluded so all nations are compared over the same number of matches (FIFA rule).
        </p>
      ) : null}
      <DataTable
        caption={`${title} table`}
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.clubId}
      />
    </Card>
  );
}

function TablePanel({
  game,
  season,
  competition,
  activeStage,
  onStageChange,
}: {
  game: GameState;
  season: Season;
  competition: Competition;
  activeStage?: string | null;
  onStageChange?: (stage: string) => void;
}) {
  const continentalZoneInfo = useMemo(
    () => getContinentalZoneInfoForLeague(game, season, competition),
    [game, season, competition],
  );

  const isConfedQualifier = competition.format === 'wc_qualifier';
  const wcqView = useMemo(
    () => (isConfedQualifier ? resolveWcqCycleView(game, season, competition.id) : null),
    [game, season, competition.id, isConfedQualifier],
  );
  const wcqBracketSeason: Season = useMemo(() => {
    if (!isConfedQualifier || !wcqView) return season;
    const cycleSeasons = wcqView.cycleSeasons.length > 0 ? wcqView.cycleSeasons : [season];
    const mergedFixtures: Fixture[] = [];
    const mergedMatches = { ...season.matches };
    const seenFixtureIds = new Set<string>();
    for (const s of cycleSeasons) {
      for (const f of s.fixtures) {
        if (
          f.competitionId === competition.id
          && (f.stage === 'preliminary' || f.stage === 'semi_final' || f.stage === 'final' || f.stage === 'playoff')
          && !seenFixtureIds.has(f.id)
        ) {
          seenFixtureIds.add(f.id);
          mergedFixtures.push(f);
          if (f.matchId && s.matches[f.matchId]) {
            mergedMatches[f.matchId] = s.matches[f.matchId];
          }
        }
      }
    }
    if (mergedFixtures.length === 0) return season;
    return {
      ...season,
      fixtures: [
        ...season.fixtures.filter((f) => !seenFixtureIds.has(f.id)),
        ...mergedFixtures,
      ],
      matches: mergedMatches,
    };
  }, [wcqView, isConfedQualifier, competition.id, season]);

  if (competition.type === 'cup') {
    return (
      <div className="space-y-4">
        <p className="text-xs leading-5 text-[var(--muted)]">
          {stageLabel(season.continentalStages[competition.id] ?? 'preliminary')}.
          {' '}Single-leg knockout across all Tier 1 and Tier 2 clubs in the country.
        </p>
        <Card title="Knockout bracket">
          <KnockoutBracket
            key={season.id}
            game={game}
            season={season}
            competitionId={competition.id}
            activeStage={activeStage}
            onStageChange={onStageChange}
          />
        </Card>
      </div>
    );
  }

  if (competition.type === 'youth' || competition.type === 'club_world_cup' || isInternationalCompetition(competition)) {
    const isIntl = isInternationalCompetition(competition);
    const isSingleElimPlayoff = competition.format === 'single_elimination';
    const isU20Qualifier = competition.format === 'u20_qualifier';
    const isNationsLeague =
      competition.type === 'international_nations_league' || competition.format === 'nations_league';

    const cycle = game.internationalCycle;
    const r2Standings = isConfedQualifier && wcqView ? wcqView.r2Standings : [];
    const hasRound2Groups = isConfedQualifier && r2Standings.length > 0;
    const r1Standings = isConfedQualifier
      ? (wcqView ? wcqView.r1Standings : (season.standings[competition.id] ?? []))
      : [];
    const activeWcqRound: 1 | 2 = hasRound2Groups && r1Standings.length > 0 ? 2 : 1;

    const qualifierDetailedStatuses = isConfedQualifier && wcqView
      ? getQualifierDetailedStatuses(game, season, competition.id, activeWcqRound)
      : null;

    const allStandings = isConfedQualifier
      ? (activeWcqRound === 2 && hasRound2Groups ? r2Standings : r1Standings)
      : (season.standings[competition.id] ?? []);
    const byGroup = new Map<string, Standing[]>();
    for (const row of allStandings) {
      const g = row.group ?? 'A';
      const list = byGroup.get(g) ?? [];
      list.push(row);
      byGroup.set(g, list);
    }
    const groupKeys = [...byGroup.keys()].sort();
    const firstGroupSize = groupKeys.length > 0 ? (byGroup.get(groupKeys[0])?.length ?? 4) : 4;

    const showBestThird12 =
      !isConfedQualifier
      && !isU20Qualifier
      && groupKeys.length === 12
      && (competition.format === 'world_cup_48' || competition.id === 'competition:fifa-u20-world-cup');
    const showBestThirdTable =
      showBestThird12
      || (
        !isConfedQualifier
        && !isU20Qualifier
        && groupKeys.length === 6
        && SIX_GROUP_BEST_THIRD_COMPETITIONS.has(competition.id)
      );
    const bestThirdRows = showBestThirdTable
      ? getBestRankedTierRows(allStandings, 2, showBestThird12 ? 8 : 4)
      : [];
    const bestThirdQualifiedSet = new Set(
      bestThirdRows.filter((row) => row.qualified).map((row) => row.clubId),
    );
    const u20QualifierFixtures = isU20Qualifier
      ? season.fixtures.filter((f) => f.competitionId === competition.id)
      : [];
    const hasU20QualifierPlayoff = isU20Qualifier && u20QualifierFixtures.some(
      (f) => f.stage === 'playoff' || f.stage === 'semi_final' || f.stage === 'final',
    );
    const u20ConfKey = isU20Qualifier ? confederationLabel(competition.id) : '';
    const u20QualifiedSet = new Set(
      isU20Qualifier
        ? (
          isInauguralU20WcQualifierSeason(game, season)
            ? (cycle?.u20Qualifiers?.[`${u20ConfKey}:${season.year + 1}`] ?? [])
            : (cycle?.u20ContinentalQualifiers?.[`${u20ConfKey}:${season.year + 1}`] ?? [])
        )
        : [],
    );
    const nlConfKey = isNationsLeague
      ? (Object.entries(NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION).find(([, id]) => id === competition.id)?.[0] as keyof typeof CONTINENTAL_CUP_QUOTA | undefined)
      : undefined;
    const nlContinentalQualifiedSet = nlConfKey
      ? getNationsLeagueContinentalQualifiedSet(game, season, nlConfKey)
      : null;

    const wcqBestSpecs = isConfedQualifier && wcqView
      ? getWcqBestRankedSpecs(game, competition.id, activeWcqRound, season)
      : [];
    const wcqR1Fixtures = isConfedQualifier && wcqView
      ? getWcqRound1Fixtures(game, competition.id, wcqView.cycleSeasons)
      : undefined;
    const wcqBestTables = wcqBestSpecs
      .map((spec) => ({
        spec,
        rows: getBestRankedTierRows(
          allStandings,
          spec.tierIndex,
          spec.qualifyingCount,
          spec.excludedTeamIds,
          wcqR1Fixtures,
          spec.playoffCount ?? 0,
        ),
      }))
      .filter((entry) => entry.rows.length > 0);

    const hasWcqKnockoutFixtures = isConfedQualifier && wcqBracketSeason.fixtures.some(
      (f) =>
        f.competitionId === competition.id
        && (f.stage === 'preliminary' || f.stage === 'semi_final' || f.stage === 'final' || f.stage === 'playoff'),
    );
    const hasWcqPrelim = isConfedQualifier && Boolean(
      (wcqView?.byeTeams.length ?? 0) > 0
      || wcqBracketSeason.fixtures.some((f) => f.competitionId === competition.id && f.stage === 'preliminary'),
    );
    const wcqRound1Label =
      hasWcqPrelim && ['competition:wcq-afc', 'competition:wcq-caf', 'competition:wcq-ofc'].includes(competition.id)
        ? 'Round 2 (Groups)'
        : competition.id === 'competition:wcq-concacaf' && hasWcqPrelim
          ? 'Round 1 (Groups)'
          : 'Round 1';
    const wcqRound2Label =
      hasWcqPrelim && ['competition:wcq-afc', 'competition:wcq-ofc'].includes(competition.id)
        ? 'Round 3 (Final)'
        : competition.id === 'competition:wcq-caf' && hasWcqPrelim
          ? 'Round 3 (Play-off Ties)'
          : competition.id === 'competition:wcq-concacaf' && hasWcqPrelim
            ? 'Round 3 (Octagonal)'
            : 'Round 2';
    // All WCQ rounds are shown stacked (not just the latest), for every confederation.
    const wcqRoundSections = isConfedQualifier && wcqView
      ? ([
        { round: 1 as const, label: wcqRound1Label, standings: r1Standings },
        { round: 2 as const, label: wcqRound2Label, standings: r2Standings },
      ]).filter((section) => section.standings.length > 0)
      : [];

    const groupColumns: Array<DataTableColumn<Standing>> = [
      {
        key: 'position',
        header: 'Pos',
        align: 'right',
        width: '2.5rem',
        render: (_row, index) => (
          <span className="text-xs tabular-nums text-[var(--muted)]">{index + 1}</span>
        ),
      },
      {
        key: 'club',
        header: isIntl ? 'Nation' : 'Club',
        render: (row) => {
          const team = getClubDisplay(game, row.clubId);
          const nt = isNationalTeamId(row.clubId) ? game.nationalTeams?.[row.clubId] : undefined;
          return (
            <Link
              to={getTeamHref(row.clubId)}
              className="inline-flex items-center gap-2 font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
            >
              {nt ? (
                <NationalTeamLogo
                  country={getCountryDisplay(game, nt.countryId)}
                  tier={nt.tier}
                  size={24}
                />
              ) : (
                <ClubLogo club={team} size={20} />
              )}
              <span className="whitespace-nowrap">{team.name}</span>
            </Link>
          );
        },
      },
      { key: 'played', header: 'P', align: 'right', render: (row) => row.played },
      { key: 'won', header: 'W', align: 'right', render: (row) => row.won },
      { key: 'drawn', header: 'D', align: 'right', render: (row) => row.drawn },
      { key: 'lost', header: 'L', align: 'right', render: (row) => row.lost },
      { key: 'goalsFor', header: 'GF', align: 'right', render: (row) => row.goalsFor },
      { key: 'goalsAgainst', header: 'GA', align: 'right', render: (row) => row.goalsAgainst },
      {
        key: 'goalDifference',
        header: 'GD',
        align: 'right',
        render: (row) => {
          const diff = row.goalsFor - row.goalsAgainst;
          return diff > 0 ? `+${diff}` : diff;
        },
      },
      {
        key: 'points',
        header: 'Pts',
        align: 'right',
        render: (row) => <span className="font-semibold text-[var(--text)]">{row.points}</span>,
      },
      {
        key: 'zone',
        header: 'Status',
        render: (row, index) => {
          if (qualifierDetailedStatuses) {
            const detail = qualifierDetailedStatuses.get(row.clubId);
            if (!detail) return <span className="text-xs text-[var(--muted)]">—</span>;
            const badges = [];
            if (detail.wcStatus === 'host') {
              badges.push(<Badge key="wc" tone="info">Host</Badge>);
            } else if (detail.wcStatus === 'qualified') {
              badges.push(<Badge key="wc" tone="success">Qualified</Badge>);
            } else if (detail.wcStatus === 'round2') {
              badges.push(<Badge key="wc" tone="success">Round 2</Badge>);
            } else if (detail.wcStatus === 'playoff') {
              badges.push(<Badge key="wc" tone="warning">Play-off</Badge>);
            }
            if (activeWcqRound === 1 && detail.continentalQualified && detail.continentalLabel) {
              badges.push(
                <Badge key="cont" tone="info">{detail.continentalLabel}</Badge>,
              );
            }
            if (badges.length === 0) {
              return <span className="text-xs text-[var(--muted)]">—</span>;
            }
            return <div className="flex flex-wrap items-center gap-1">{badges}</div>;
          }
          if (isNationsLeague) {
            const gName = row.group ?? 'A1';
            const gSize = byGroup.get(gName)?.length ?? 4;
            const zone = getNationsLeaguePositionZone(gName, index, gSize, groupKeys);
            const contQualified = Boolean(nlContinentalQualifiedSet?.has(row.clubId));
            const contLabel = nlConfKey ? CONTINENTAL_CUP_QUOTA[nlConfKey].label : null;
            if (!zone && !contQualified) {
              return <span className="text-xs text-[var(--muted)]">—</span>;
            }
            return (
              <div className="flex flex-wrap items-center gap-1">
                {zone ? <Badge tone={zone.tone}>{zone.label}</Badge> : null}
                {contQualified && contLabel ? <Badge tone="info">{contLabel}</Badge> : null}
              </div>
            );
          }
          if (isU20Qualifier) {
            if (u20QualifiedSet.size > 0) {
              return u20QualifiedSet.has(row.clubId)
                ? <Badge tone="success">Qualified</Badge>
                : <span className="text-xs text-[var(--muted)]">—</span>;
            }
            return index === 0 ? <Badge tone="success">Qualifying</Badge> : <span className="text-xs text-[var(--muted)]">—</span>;
          }
          if (index < 2 || bestThirdQualifiedSet.has(row.clubId)) {
            return <Badge tone="success">Qualified</Badge>;
          }
          return <span className="text-xs text-[var(--muted)]">—</span>;
        },
      },
    ];

    const isFriendly =
      competition.type === 'international_friendly' || competition.format === 'international_friendly';
    const hasRevealedDraw = Boolean(season.tournamentDraws?.[competition.id]);
    const isWorldCup48 = groupKeys.length === 12 || (competition.format === 'world_cup_48' && groupKeys.length === 0);
    const subtitleText =
      isSingleElimPlayoff
        ? 'Single-match intercontinental play-offs. Winners qualify for the FIFA World Cup.'
        : competition.type === 'club_world_cup'
          ? `Every 4 years from 2025 (2025, 2029, 2033…). 32 clubs in 8 groups of 4. Top 2 advance to the Round of 16. Single-leg knockout rounds; no third-place match. ${stageLabel(season.continentalStages[competition.id] ?? 'group_stage')}.`
          : competition.format === 'world_cup_32'
            ? `${stageLabel(season.continentalStages[competition.id] ?? 'group_stage')}. 8 groups of 4 teams (FIFA Pot 1–4 draw). Top 2 from each group advance to Round of 16.`
            : isWorldCup48
              ? `${stageLabel(season.continentalStages[competition.id] ?? 'group_stage')}. 12 groups of 4 teams. Top 2 from each group plus 8 best third-placed teams advance to Round of 32.`
              : competition.id === 'competition:fifa-u20-world-cup' || competition.format === 'u20_groups_of_6'
                ? `${stageLabel(season.continentalStages[competition.id] ?? 'group_stage')}. ${groupKeys.length} groups of ${firstGroupSize} teams. Top 2 from each group plus 4 best third-placed teams advance to Round of 16.`
                : isFriendly
                  ? competition.type === 'international_u20'
                    ? 'FIFA Days U-20 international friendlies with selective intra- and inter-continental matchmaking.'
                    : 'FIFA Days international friendlies across and within confederations.'
                  : isNationsLeague
                    ? `${stageLabel(season.continentalStages[competition.id] ?? 'group_stage')}. Biennial Nations League across Leagues A–D with double round-robin groups, promotion/relegation play-offs, and League A Finals.`
                    : isU20Qualifier
                      ? hasU20QualifierPlayoff && groupKeys.length === 0
                        ? 'Preliminary U-20 continental play-off for the final tournament berth.'
                        : `Continental U-20 qualification. ${groupKeys.length} group${groupKeys.length === 1 ? '' : 's'} of ${firstGroupSize} teams.`
                      : isConfedQualifier
                        ? groupKeys.length === 0 && hasWcqKnockoutFixtures
                          ? 'World Cup qualification · Preliminary round knockout ties determine the remaining group-stage entrants.'
                          : `World Cup qualification${hasRound2Groups ? ' · all rounds shown below' : ''}. ${groupKeys.length} group${groupKeys.length === 1 ? '' : 's'} of ${firstGroupSize} teams in the latest round.`
                        : competition.id === 'competition:asean-club-championship'
                          ? `${stageLabel(season.continentalStages[competition.id] ?? 'league_phase')}. ASEAN Club Championship (Shopee Cup): 16 Southeast Asian clubs in a single league phase. Top 4 advance directly to the quarter-finals; 5th–12th enter two-legged play-offs.`
                        : isIntl
                          ? groupKeys.length === 0
                            ? competition.type === 'international_regional'
                              ? getMidseasonTournamentsForYear(season.year).some((s) => s.competitionId === competition.id)
                                ? competition.id === 'competition:fifa-arab-cup'
                                  ? 'Qualifying play-offs decide the final 7 berths for the 16-team group stage.'
                                  : `${stageLabel(season.continentalStages[competition.id] ?? 'group_stage')}.`
                                : `No ${competition.name} is scheduled for the ${season.year}–${String((season.year + 1) % 100).padStart(2, '0')} season.`
                              : `${stageLabel(season.continentalStages[competition.id] ?? 'group_stage')}.`
                            : `${stageLabel(season.continentalStages[competition.id] ?? 'group_stage')}. ${groupKeys.length} group${groupKeys.length === 1 ? '' : 's'} of ${firstGroupSize} teams.`
                          : `${stageLabel(season.continentalStages[competition.id] ?? 'group_stage')}. ${groupKeys.length} groups of 4 teams. Top two from each group advance to the 2-legged knockout stage.`;

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs leading-5 text-[var(--muted)]">{subtitleText}</p>
            {wcqView?.isOffYearFallback ? (
              <p className="text-xs font-medium text-[var(--accent)]">
                Completed {wcqView.targetWorldCupYear} World Cup qualification results — {wcqView.targetWorldCupYear + 4} qualifiers begin next season.
              </p>
            ) : null}
          </div>
        </div>

        {isConfedQualifier && wcqView && wcqRoundSections.length > 0 ? (
          wcqRoundSections.map((section) => {
            const sectionByGroup = new Map<string, Standing[]>();
            for (const row of section.standings) {
              const g = row.group ?? 'A';
              const list = sectionByGroup.get(g) ?? [];
              list.push(row);
              sectionByGroup.set(g, list);
            }
            const sectionGroupKeys = [...sectionByGroup.keys()].sort();
            const sectionStatuses = getQualifierDetailedStatuses(game, season, competition.id, section.round);
            const sectionColumns = groupColumns.map((col) => col.key === 'zone' ? {
              ...col,
              render: (row: Standing) => {
                const detail = sectionStatuses.get(row.clubId);
                if (!detail) return <span className="text-xs text-[var(--muted)]">—</span>;
                const badges = [];
                if (detail.wcStatus === 'host') {
                  badges.push(<Badge key="wc" tone="info">Host</Badge>);
                } else if (detail.wcStatus === 'qualified') {
                  badges.push(<Badge key="wc" tone="success">Qualified</Badge>);
                } else if (detail.wcStatus === 'round2') {
                  badges.push(<Badge key="wc" tone="success">Round 2</Badge>);
                } else if (detail.wcStatus === 'playoff') {
                  badges.push(<Badge key="wc" tone="warning">Play-off</Badge>);
                }
                if (section.round === 1 && detail.continentalQualified && detail.continentalLabel) {
                  badges.push(
                    <Badge key="cont" tone="info">{detail.continentalLabel}</Badge>,
                  );
                }
                if (badges.length === 0) {
                  return <span className="text-xs text-[var(--muted)]">—</span>;
                }
                return <div className="flex flex-wrap items-center gap-1">{badges}</div>;
              },
            } : col);
            const sectionBestTables = getWcqBestRankedSpecs(game, competition.id, section.round, season)
              .map((spec) => ({
                spec,
                rows: getBestRankedTierRows(
                  section.standings,
                  spec.tierIndex,
                  spec.qualifyingCount,
                  spec.excludedTeamIds,
                  section.round === 1 ? wcqR1Fixtures : undefined,
                  spec.playoffCount ?? 0,
                ),
              }))
              .filter((entry) => entry.rows.length > 0);
            return (
              <section key={section.round} className="space-y-4">
                <h3 className="text-base font-semibold text-[var(--text)]">{section.label}</h3>
                <div className={sectionGroupKeys.length === 1 ? 'grid grid-cols-1 gap-6' : 'grid grid-cols-1 gap-6 lg:grid-cols-2'}>
                  {sectionGroupKeys.map((group) => {
                    const rows = [...(sectionByGroup.get(group) ?? [])].sort((a, b) => (
                      b.points - a.points
                      || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst)
                      || b.goalsFor - a.goalsFor
                      || a.clubId.localeCompare(b.clubId)
                    ));
                    const groupTitle = `Group ${group}`;
                    return (
                      <Card key={`${section.round}-${group}`} title={groupTitle}>
                        <DataTable
                          caption={`${section.label} · ${groupTitle} table`}
                          columns={sectionColumns}
                          rows={rows}
                          getRowKey={(row) => row.clubId}
                        />
                      </Card>
                    );
                  })}
                </div>
                {sectionBestTables.map(({ spec, rows }) => (
                  <BestRankedTableCard
                    key={`${section.round}-${spec.tierIndex}-${spec.title}`}
                    game={game}
                    title={spec.title}
                    rows={rows}
                    qualificationLabel={spec.qualificationLabel}
                    playoffLabel={spec.playoffLabel}
                  />
                ))}
              </section>
            );
          })
        ) : groupKeys.length > 0 ? (
          <div className={groupKeys.length === 1 ? 'grid grid-cols-1 gap-6' : 'grid grid-cols-1 gap-6 lg:grid-cols-2'}>
            {groupKeys.map((group) => {
              const rows = [...(byGroup.get(group) ?? [])].sort((a, b) => (
                b.points - a.points
                || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst)
                || b.goalsFor - a.goalsFor
                || a.clubId.localeCompare(b.clubId)
              ));
              const groupTitle = isNationsLeague && /^[A-D]\d+$/.test(group)
                ? `League ${group[0]} · Group ${group.slice(1)}`
                : `Group ${group}`;
              return (
                <Card key={`${activeWcqRound}-${group}`} title={groupTitle}>
                  <DataTable
                    caption={`${groupTitle} table`}
                    columns={groupColumns}
                    rows={rows}
                    getRowKey={(row) => row.clubId}
                  />
                </Card>
              );
            })}
          </div>
        ) : isFriendly || isSingleElimPlayoff || hasU20QualifierPlayoff || (isConfedQualifier && hasWcqKnockoutFixtures) ? null : (
          <EmptyState
            title="No table data for this season."
            description={
              isNationsLeague
                ? 'The Nations League runs biennially in even-numbered seasons (2022–23, 2024–25, …).'
                : competition.type === 'international_regional'
                  ? getMidseasonTournamentsForYear(season.year).some((s) => s.competitionId === competition.id)
                    ? competition.id === 'competition:fifa-arab-cup'
                      ? 'Group tables appear after the late-November qualifying play-offs.'
                      : 'Group tables appear when the mid-season tournament kicks off.'
                    : `No ${competition.name} is scheduled for the ${season.year}–${String((season.year + 1) % 100).padStart(2, '0')} season.`
                  : hasRevealedDraw
                    ? 'The draw has taken place. Group tables appear when the tournament kicks off in the off-season.'
                    : 'Group tables appear once the tournament draw has taken place.'
            }
          />
        )}

        {showBestThirdTable && bestThirdRows.length > 0 ? (
          <BestRankedTableCard
            game={game}
            title="Best third-placed teams"
            rows={bestThirdRows}
            qualificationLabel="Qualified"
          />
        ) : null}

        {!isConfedQualifier && wcqBestTables.map(({ spec, rows }) => (
          <BestRankedTableCard
            key={`${activeWcqRound}-${spec.tierIndex}-${spec.title}`}
            game={game}
            title={spec.title}
            rows={rows}
            qualificationLabel={spec.qualificationLabel}
            playoffLabel={spec.playoffLabel}
          />
        ))}

        {!isFriendly
          && competition.format !== 'round_robin'
          && (!isConfedQualifier || hasWcqKnockoutFixtures)
          && (!isU20Qualifier || hasU20QualifierPlayoff) ? (
          <Card title="Knockout bracket">
            <KnockoutBracket
              key={season.id}
              game={game}
              season={wcqBracketSeason}
              competitionId={competition.id}
              activeStage={activeStage}
              onStageChange={onStageChange}
            />
          </Card>
        ) : null}
      </div>
    );
  }

  const rows = getCompetitionTable(season, competition.id);
  const activePairs = competition.type === 'league'
    ? getActivePromotionPairs(game, season)
    : [];
  const promotionPair = activePairs.find((pair) => pair.lowerCompetitionId === competition.id) ?? null;
  const relegationPair = activePairs.find((pair) => pair.topCompetitionId === competition.id) ?? null;
  const showPlayoffs = promotionPair?.kind === 'seeded-playoff'
    && (
      season.currentWeek >= 34
      || season.phase === 'offseason'
      || season.fixtures.some((fixture) => fixture.competitionId === competition.id && fixture.stage === 'playoff')
    );
  const movementHints = competition.type === 'league'
    ? buildLeagueMovementHints(game, promotionPair, relegationPair)
    : [];

  if (rows.length === 0) {
    return (
      <EmptyState
        title="No table data for this season."
        description="The table appears once this competition has started."
      />
    );
  }

  const columns: Array<DataTableColumn<Standing>> = [
    {
      key: 'position',
      header: 'Pos',
      align: 'right',
      width: '3rem',
      render: (_row, index) => (
        <span className="text-xs tabular-nums text-[var(--muted)]">{index + 1}</span>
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
            className="inline-flex items-center gap-2 font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
          >
            <ClubLogo club={club} size={22} />
            <span className="whitespace-nowrap">{club.name}</span>
          </Link>
        );
      },
    },
    { key: 'played', header: 'P', align: 'right', render: (row) => row.played },
    { key: 'won', header: 'W', align: 'right', render: (row) => row.won },
    { key: 'drawn', header: 'D', align: 'right', render: (row) => row.drawn },
    { key: 'lost', header: 'L', align: 'right', render: (row) => row.lost },
    { key: 'goalsFor', header: 'GF', align: 'right', render: (row) => row.goalsFor },
    { key: 'goalsAgainst', header: 'GA', align: 'right', render: (row) => row.goalsAgainst },
    {
      key: 'goalDifference',
      header: 'GD',
      align: 'right',
      render: (row) => {
        const difference = row.goalsFor - row.goalsAgainst;
        return difference > 0 ? `+${difference}` : difference;
      },
    },
    {
      key: 'points',
      header: 'Pts',
      align: 'right',
      render: (row) => <span className="font-semibold text-[var(--text)]">{row.points}</span>,
    },
    {
      key: 'form',
      header: 'Form',
      render: (row) => (
        <div className="flex gap-1">
          {row.form.length === 0 ? (
            <span className="text-xs text-[var(--muted)]">—</span>
          ) : (
            row.form.slice(-5).map((result, index) => (
              <FormBadge key={`${row.clubId}-${index}`} result={result} />
            ))
          )}
        </div>
      ),
    },
    {
      key: 'zone',
      header: 'Zone',
      render: (_row, index) => {
        const zone = zoneFor(
          competition,
          index,
          rows.length,
          promotionPair,
          relegationPair,
          continentalZoneInfo,
        );
        return zone ? (
          <Badge tone={zone.tone} className="whitespace-nowrap">{zone.label}</Badge>
        ) : (
          <span className="text-xs text-[var(--muted)]">—</span>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      {competition.type === 'continental' ? (
        <p className="text-xs leading-5 text-[var(--muted)]">
          {stageLabel(season.continentalStages[competition.id] ?? 'preliminary')}.
          {' '}
          {season.continentalStages[competition.id] === 'preliminary'
            ? 'Two-legged Qualification ties in Weeks 1–2 determine the final League Phase entrants; C1 losers transfer to C2, C2 losers transfer to C3, and C3 losers are eliminated.'
            : 'Top eight advance directly; ninth to 24th enter the play-off round.'}
        </p>
      ) : null}

      <DataTable
        caption={`${competition.name} table`}
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.clubId}
        emptyMessage="No table data for this season."
      />

      {movementHints.length > 0 ? (
        <div className="space-y-1 text-xs leading-5 text-[var(--muted)]">
          {movementHints.map((hint) => (
            <p key={hint}>{hint}</p>
          ))}
        </div>
      ) : null}

      {competition.type === 'continental' ? (
        <Card title="Knockout bracket">
          <KnockoutBracket
            key={season.id}
            game={game}
            season={season}
            competitionId={competition.id}
            activeStage={activeStage}
            onStageChange={onStageChange}
          />
        </Card>
      ) : null}

      {showPlayoffs ? (
        <Card title="Promotion play-offs">
          <PlayoffBracket game={game} season={season} competitionId={competition.id} />
        </Card>
      ) : null}
    </div>
  );
}

function FixtureRow({ game, fixture, match }: { game: GameState; fixture: Fixture; match?: Match | null }) {
  const home = getClubDisplay(game, fixture.homeClubId);
  const away = getClubDisplay(game, fixture.awayClubId);
  const homeNt = game.nationalTeams?.[fixture.homeClubId];
  const awayNt = game.nationalTeams?.[fixture.awayClubId];
  const completed = fixture.status === 'completed';
  const formatted = formatMatchScore(match, fixture);
  const venue = getFixtureVenueLabel(game, fixture);

  const content = (
    <>
      <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
        <span>{formatDate(fixture.date)}</span>
        {venue ? <span className="truncate">{venue}</span> : null}
        <Badge tone={completed ? 'success' : 'neutral'}>{completed ? 'FT' : 'Scheduled'}</Badge>
      </div>
      <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
        <div className="flex min-w-0 items-center gap-2">
          {homeNt ? (
            <NationalTeamLogo country={getCountryDisplay(game, homeNt.countryId)} tier={homeNt.tier} size={24} />
          ) : <ClubLogo club={home} size={20} />}
          <span className="truncate text-sm font-medium text-[var(--text)]">{home.name}</span>
        </div>
        <span className="inline-flex min-w-12 flex-col items-center text-center">
          <span className="text-sm font-semibold tabular-nums text-[var(--text)]">{formatted.score}</span>
          {formatted.suffix ? (
            <span className="text-[10px] font-semibold tabular-nums text-[var(--muted)]">{formatted.suffix}</span>
          ) : null}
        </span>
        <div className="flex min-w-0 items-center justify-end gap-2 text-right">
          <span className="truncate text-sm font-medium text-[var(--text)]">{away.name}</span>
          {awayNt ? (
            <NationalTeamLogo country={getCountryDisplay(game, awayNt.countryId)} tier={awayNt.tier} size={24} />
          ) : <ClubLogo club={away} size={20} />}
        </div>
      </div>
    </>
  );

  if (completed && fixture.matchId) {
    return (
      <Link
        to={`/matches/${fixture.matchId}`}
        className="block rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 transition-colors hover:border-[var(--accent)]/50"
      >
        {content}
      </Link>
    );
  }

  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
      {content}
    </div>
  );
}

function FixturesPanel({
  game,
  season,
  competition,
  week,
  onWeekChange,
  round,
  onRoundChange,
  teamId,
  onTeamChange,
}: {
  game: GameState;
  season: Season;
  competition: Competition;
  week: string;
  onWeekChange: (nextWeek: string) => void;
  round: string;
  onRoundChange: (nextRound: string) => void;
  teamId: string;
  onTeamChange: (nextTeam: string) => void;
}) {
  const allFixtures = useMemo(
    () => getCompetitionFixtures(season, competition.id),
    [season, competition.id],
  );
  const teamOptions = useMemo(() => getFixtureTeamOptions(game, season, competition.id), [game, season, competition.id]);
  const weekOptions = useMemo(() => [...new Set([
    ...Array.from({ length: 34 }, (_, index) => index + 1),
    ...allFixtures.map((fixture) => fixture.week),
  ])].sort((a, b) => a - b), [allFixtures]);
  const roundFixtures = useMemo(() => allFixtures.filter((fixture) => hasFixtureRound(competition, fixture)), [allFixtures, competition]);
  const hasKnockoutStages = useMemo(
    () => allFixtures.some((fixture) => KNOCKOUT_STAGES.includes(fixture.stage as FixtureStage)),
    [allFixtures],
  );
  const showRounds = roundFixtures.length > 0 || hasKnockoutStages;
  const roundOptions = useMemo(() => {
    const weekMatches = (fixture: Fixture) => week === 'all' || fixture.week === Number(week);
    const numbers = [...new Set(roundFixtures.filter(weekMatches).map((fixture) => fixture.round))]
      .sort((a, b) => a - b);
    const stages = new Set(allFixtures.filter(weekMatches).map((fixture) => fixture.stage));
    return [
      ...numbers.map((value) => ({ value: String(value), label: `Round ${value}` })),
      ...KNOCKOUT_STAGES.filter((stage) => stages.has(stage))
        .map((stage) => ({ value: stage, label: getFixtureStageLabel(stage) ?? stage })),
    ];
  }, [allFixtures, roundFixtures, week]);
  const knockoutRound = KNOCKOUT_STAGES.includes(round as FixtureStage);
  const grouped = useMemo(() => {
    const fixtures = allFixtures.filter((fixture) =>
      (week === 'all' || fixture.week === Number(week))
      && (!showRounds || round === 'all' || (knockoutRound
        ? fixture.stage === round
        : hasFixtureRound(competition, fixture) && fixture.round === Number(round)))
      && (teamId === 'all' || fixture.homeClubId === teamId || fixture.awayClubId === teamId));
    const groups = new Map<string, Fixture[]>();
    for (const fixture of fixtures) {
      const weekLabel = `Week ${fixture.week}`;
      const label = hasFixtureRound(competition, fixture)
        ? `${weekLabel} · Round ${fixture.round}`
        : weekLabel;
      const list = groups.get(label) ?? [];
      list.push(fixture);
      groups.set(label, list);
    }
    return groups;
  }, [allFixtures, week, teamId, showRounds, competition, round, knockoutRound]);

  return (
    <div className="space-y-5">
      <div className={showRounds ? 'grid gap-4 sm:max-w-2xl sm:grid-cols-3' : 'grid gap-4 sm:max-w-lg sm:grid-cols-2'}>
        <Select label="Week" value={week} onChange={(event) => onWeekChange(event.target.value)}>
          <option value="all">All weeks</option>
          {weekOptions.map((weekNumber) => (
            <option key={weekNumber} value={weekNumber}>
              Week {weekNumber}
            </option>
          ))}
        </Select>
        {showRounds && (
          <Select label="Round" value={round} onChange={(event) => onRoundChange(event.target.value)}>
            <option value="all">All rounds</option>
            {roundOptions.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </Select>
        )}
        <Combobox
          label="Team"
          value={teamId}
          onChange={onTeamChange}
          options={teamOptions}
          allOptionLabel="All teams"
          placeholder="Search club or national team..."
        />
      </div>

      {grouped.size === 0 ? (
        <EmptyState
          title="No fixtures match these filters."
          description="Choose another week or team, or return to all fixtures."
        />
      ) : (
        Array.from(grouped, ([label, fixtures]) => (
          <section key={label} className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
              {label}
            </h2>
            <div className="space-y-2">
              {fixtures.map((fixture) => (
                <FixtureRow
                  key={fixture.id}
                  game={game}
                  fixture={fixture}
                  match={fixture.matchId ? season.matches[fixture.matchId] : null}
                />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}

function ScorerTable({
  game,
  caption,
  rows,
}: {
  game: GameState;
  caption: string;
  rows: ScorerRow[];
}) {
  const columns: Array<DataTableColumn<ScorerRow>> = [
    {
      key: 'player',
      header: 'Player',
      render: (row) => {
        const player = game.players[row.playerId];
        const country = player ? getCountryDisplay(game, player.nationalityId) : null;
        return (
          <Link
            to={`/players/${row.playerId}`}
            className="inline-flex items-center gap-2 font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
          >
            {country ? <Flag country={country} width={20} /> : null}
            <span className="whitespace-nowrap">{row.name}</span>
          </Link>
        );
      },
    },
    {
      key: 'club',
      header: 'Club',
      render: (row) => {
        if (!row.clubId) return <span className="whitespace-nowrap text-[var(--muted)]">Free agent</span>;
        const club = getClubDisplay(game, row.clubId);
        const nt = isNationalTeamId(row.clubId) ? game.nationalTeams?.[row.clubId] : undefined;
        return (
          <Link
            to={getTeamHref(row.clubId)}
            className="inline-flex items-center gap-2 whitespace-nowrap text-[var(--muted)] transition-colors hover:text-[var(--accent)]"
          >
            {nt ? (
              <NationalTeamLogo
                country={getCountryDisplay(game, nt.countryId)}
                tier={nt.tier}
                size={20}
              />
            ) : (
              <ClubLogo club={club} size={20} />
            )}
            <span>{club.shortName}</span>
          </Link>
        );
      },
    },
    { key: 'appearances', header: 'Apps', align: 'right', render: (row) => row.appearances },
    { key: 'goals', header: 'Goals', align: 'right', render: (row) => row.goals },
    { key: 'assists', header: 'Assists', align: 'right', render: (row) => row.assists },
  ];

  return (
    <DataTable
      caption={caption}
      columns={columns}
      rows={rows}
      getRowKey={(row) => row.playerId}
      emptyMessage="No player statistics for this season."
    />
  );
}

function StatsPanel({
  game,
  season,
  competition,
}: {
  game: GameState;
  season: Season;
  competition: Competition;
}) {
  const scorers = useMemo(
    () => getTopScorers(game, season.id, competition.id, 10),
    [game, season.id, competition.id],
  );
  const assists = useMemo(
    () => getTopAssists(game, season.id, competition.id, 10),
    [game, season.id, competition.id],
  );
  const tournamentAwards = useMemo(
    () => getTournamentAwards(game, season.id, competition.id),
    [game, season.id, competition.id],
  );

  if (scorers.length === 0 && !tournamentAwards) {
    return (
      <EmptyState
        title="No player statistics for this season."
        description="Goals and assists appear after matches are played."
      />
    );
  }

  return (
    <div className="space-y-6">
      {tournamentAwards ? (
        <TournamentAwardsStrip
          game={game}
          seasonId={season.id}
          competitionId={competition.id}
          awards={tournamentAwards}
          showTeamLink
        />
      ) : null}
      {scorers.length > 0 ? (
        <div className="grid gap-6 xl:grid-cols-2">
          <Card title="Top scorers">
            <ScorerTable
              game={game}
              caption={`${competition.name} top scorers`}
              rows={scorers}
            />
          </Card>
          <Card title="Top assists">
            <ScorerTable
              game={game}
              caption={`${competition.name} top assists`}
              rows={assists}
            />
          </Card>
        </div>
      ) : null}
    </div>
  );
}

function ClubsPanel({
  game,
  season,
  competition,
}: {
  game: GameState;
  season: Season;
  competition: Competition;
}) {
  const clubIds = getTournamentTeamIds(game, season, competition.id);
  const spec =
    getMidseasonTournamentsForYear(season.year).find((entry) => entry.competitionId === competition.id)
    ?? getSummerTournamentsForYear(season.year + 1).find((entry) => entry.competitionId === competition.id);
  const hosts = new Set(spec && season.id === game.currentSeasonId
    ? getTournamentHostIds(game, season, spec)
    : season.tournamentHosts?.[competition.id] ?? []);

  if (clubIds.length === 0) {
    const isIntl = isInternationalCompetition(competition);
    return (
      <EmptyState
        title={isIntl ? 'No teams for this season.' : 'No clubs for this season.'}
        description={spec ? 'Teams appear as they secure qualification for this tournament.' : 'The competition line-up appears when the season begins.'}
      />
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {clubIds.map((clubId) => {
        const club = getClubDisplay(game, clubId);
        const nt = isNationalTeamId(clubId) ? game.nationalTeams?.[clubId] : undefined;
        const country = nt ? getCountryDisplay(game, nt.countryId) : null;

        return (
          <Link
            key={clubId}
            to={getTeamHref(clubId)}
            className="flex items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 transition-colors hover:border-[var(--accent)]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]"
          >
            {nt && country ? (
              <NationalTeamLogo country={country} tier={nt.tier} size={40} />
            ) : (
              <ClubLogo club={club} size={38} />
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[var(--text)]">{club.name}</p>
              {hosts.has(clubId) ? <Badge tone="info">Host · Automatic qualification</Badge> : null}
              <p className="mt-0.5 truncate text-xs text-[var(--muted)]">
                {nt ? 'National team' : game.clubs[clubId]?.stadium ?? 'Stadium unknown'}
              </p>
              <span className="mt-1 text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]">
                {nt && country ? country.confederation : `Reputation ${game.clubs[clubId]?.reputation ?? '—'}`}
              </span>
            </div>
          </Link>
        );
      })}
    </div>
  );
}

export function CompetitionPage() {
  const { competitionId } = useParams<{ competitionId: string }>();
  const game = useCareerStore((state) => state.career);
  const [searchParams, setSearchParams] = useSearchParams();

  if (!game) return null;

  const competition = competitionId ? game.competitions[competitionId] ?? null : null;
  if (!competition) {
    return (
      <EmptyState
        title="Competition not found."
        description="This competition is not part of the loaded career."
        action={
          <Link to="/competitions" className={buttonClasses()}>
            Back to competitions
          </Link>
        }
      />
    );
  }

  const current = currentSeason(game);
  const allSeasons = [...game.seasons].sort((a, b) => b.year - a.year);
  const availableSeasons = getCompetitionSeasons(game, competition);
  const requestedSeasonId = searchParams.get('season');
  const season =
    (requestedSeasonId ? allSeasons.find((candidate) => candidate.id === requestedSeasonId) : undefined)
    ?? availableSeasons.find((candidate) => candidate.id === current.id)
    ?? availableSeasons[0]
    ?? current;
  const progress = getCompetitionProgress(season, competition.id);
  const countryName = competition.countryId
    ? game.countries[competition.countryId]?.name ?? confederationLabel(competition.id)
    : confederationLabel(competition.id);
  const competitionKind = competition.type === 'club_world_cup'
    ? 'Club World Cup'
    : competition.type === 'continental'
      ? 'Continental'
      : competition.type === 'continental_super_cup'
        ? 'Continental Super Cup'
        : competition.type === 'domestic_super_cup'
          ? 'Domestic Super Cup'
          : competition.type === 'youth'
            ? 'Youth League'
            : competition.type === 'cup' || competition.type === 'domestic_cup'
              ? 'Domestic cup'
              : competition.type === 'international_tournament'
                ? 'International tournament'
                : competition.type === 'international_nations_league'
                  ? 'Nations League'
                  : competition.type === 'international_qualifier'
                    ? 'World Cup qualifier'
                    : competition.type === 'international_regional'
                      ? 'Regional tournament'
                      : competition.type === 'international_u20'
                        ? competition.format === 'international_friendly'
                          ? 'U-20 international friendlies'
                          : competition.format === 'u20_qualifier'
                            ? 'U-20 continental qualifier'
                            : 'International youth tournament'
                        : competition.type === 'international_friendly'
                          ? 'International friendlies'
                          : `Tier ${competition.tier ?? '—'}`;
  const seasonHosts = season.tournamentHosts?.[competition.id] ?? [];
  const cycleHosts = competition.id === 'competition:fifa-world-cup'
    && season.year + 1 === game.internationalCycle?.targetWorldCupYear
    ? getWorldCupHostIds(game)
    : [];
  const effectiveHosts = cycleHosts.length > 0 ? cycleHosts : seasonHosts;
  const hostNames = effectiveHosts
    .map((hostId) => getClubDisplay(game, hostId).name);
  const hostLabel = hostNames.length > 0
    ? ` · Host${hostNames.length > 1 ? 's' : ''}: ${hostNames.join(', ')}`
    : '';
  const isIntl = isInternationalCompetition(competition);
  const teamNoun = isIntl ? 'teams' : 'clubs';

  const changeSeason = (seasonId: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('season', seasonId);
    next.delete('stage');
    next.delete('week');
    next.delete('round');
    next.delete('team');
    setSearchParams(next, { replace: true });
  };

  const hasDrawTab = competition.type === 'club_world_cup' || isDrawnTournament(competition.id);
  const hasPathwayTab = hasQualificationPathway(competition.id);
  const validTabs = new Set([
    'table',
    'fixtures',
    'stats',
    'clubs',
    ...(hasDrawTab ? ['draw'] : []),
    ...(hasPathwayTab ? ['pathway'] : []),
  ]);
  const rawTab = searchParams.get('tab');
  const competitionFixtures = season.fixtures.filter((fixture) => fixture.competitionId === competition.id);
  const defaultTab = competitionFixtures.length > 0 ? 'fixtures' : 'table';
  const activeTab = rawTab && validTabs.has(rawTab) ? rawTab : defaultTab;
  const activeStage = searchParams.get('stage') ?? getCurrentKnockoutStage(season, competition);
  const activeWeek = searchParams.get('week') ?? 'all';
  const requestedRound = searchParams.get('round');
  const activeRound = requestedRound
    ?? (searchParams.get('week') ? 'all' : (getCurrentRoundValue(season, competition) ?? 'all'));
  const activeTeam = searchParams.get('team') ?? 'all';

  const changeTab = (nextTab: string) => {
    const next = new URLSearchParams(searchParams);
    if (nextTab === defaultTab) next.delete('tab');
    else next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };

  const changeStage = (nextStage: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('stage', nextStage);
    setSearchParams(next, { replace: true });
  };

  const changeWeek = (nextWeek: string) => {
    const next = new URLSearchParams(searchParams);
    next.delete('round');
    if (nextWeek === 'all') next.delete('week');
    else next.set('week', nextWeek);
    setSearchParams(next, { replace: true });
  };

  const changeTeam = (nextTeam: string) => {
    const next = new URLSearchParams(searchParams);
    if (nextTeam === 'all') next.delete('team');
    else next.set('team', nextTeam);
    next.delete('round');
    next.delete('week');
    setSearchParams(next, { replace: true });
  };

  const changeRound = (nextRound: string) => {
    const next = new URLSearchParams(searchParams);
    // Keep 'all' explicit: an absent round param means the current round.
    next.set('round', nextRound);
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <CompetitionLogo competition={competition} size={52} className="mt-1" />
        <PageHeader
          className="min-w-0 flex-1"
          title={competition.name}
          eyebrow={formatSeasonLabel(season.year)}
          description={`${countryName} · ${competitionKind} · ${competition.teamCount} ${teamNoun}${hostLabel} · ${progress.played}/${progress.total} fixtures played`}
          actions={
            <>
              <BackButton fallbackTo="/competitions" fallbackLabel="Back to competitions" />
              {availableSeasons.length > 0 ? (
                <SeasonSelector
                  seasons={availableSeasons}
                  value={season.id}
                  onChange={changeSeason}
                  className="w-48"
                />
              ) : null}
              <Link
                to="/fixtures"
                className={buttonClasses({ variant: 'secondary', size: 'sm' })}
              >
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                Fixtures
              </Link>
              <Link
                to={`/team-of-tournament?competitionId=${encodeURIComponent(competition.id)}&seasonId=${encodeURIComponent(season.id)}`}
                className={buttonClasses({ variant: 'secondary', size: 'sm' })}
              >
                <Award className="h-4 w-4" aria-hidden="true" />
                Team of the Tournament
              </Link>
            </>
          }
        />
      </div>

      <Tabs
        value={activeTab}
        onChange={changeTab}
        ariaLabel="Competition sections"
        items={[
          {
            value: 'table',
            label: 'Table',
            panel: (
              <TablePanel
                game={game}
                season={season}
                competition={competition}
                activeStage={activeStage}
                onStageChange={changeStage}
              />
            ),
          },
          ...(hasDrawTab
            ? [{
              value: 'draw',
              label: 'Draw',
              panel: <TournamentDrawPanel game={game} season={season} competition={competition} />,
            }]
            : []),
          ...(hasPathwayTab
            ? [{
              value: 'pathway',
              label: 'Qualification',
              panel: <QualificationPathwayPanel game={game} season={season} competition={competition} />,
            }]
            : []),
          {
            value: 'fixtures',
            label: 'Fixtures',
            panel: (
              <FixturesPanel
                game={game}
                season={season}
                competition={competition}
                week={activeWeek}
                onWeekChange={changeWeek}
                round={activeRound}
                onRoundChange={changeRound}
                teamId={activeTeam}
                onTeamChange={changeTeam}
              />
            ),
          },
          {
            value: 'stats',
            label: 'Stats',
            panel: <StatsPanel game={game} season={season} competition={competition} />,
          },
          {
            value: 'clubs',
            label: isIntl ? 'Teams' : 'Clubs',
            panel: <ClubsPanel game={game} season={season} competition={competition} />,
          },
        ]}
      />
    </div>
  );
}
