import { CalendarDays } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ClubLogo, CompetitionLogo, Flag, FormBadge, NationalTeamLogo, SeasonSelector } from '../../components/domain';
import {
  Badge,
  Card,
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
  GameState,
  Match,
  Season,
  Standing,
} from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import { isNationalTeamId } from '../../domain/teams';
import { isInternationalCompetition } from '../../sim/international';
import { getClubDisplay, getCountryDisplay, getFixtureStageLabel, getFixtureVenueLabel, getTeamHref } from '../display';
import {
  getCompetitionFixtures,
  getCompetitionProgress,
  getCompetitionTable,
  getTopAssists,
  getTopScorers,
} from '../queries';
import type { ScorerRow } from '../queries';
import { formatMatchScore } from '../matches/scoreFormat';
import { KnockoutBracket } from './KnockoutBracket';
import { PlayoffBracket } from './PlayoffBracket';
import { TournamentDrawPanel } from './TournamentDrawPanel';
import { getActivePromotionPairs, type ActivePromotionPair } from '../../sim/season/promotion';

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
  if (slug.startsWith('wcq-')) {
    const confederation = slug.slice(4);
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

function zoneFor(
  competition: Competition,
  index: number,
  total: number,
  promotionPair: ActivePromotionPair | null,
  relegationPair: ActivePromotionPair | null,
): Zone | null {
  if (competition.tier === 1) {
    if (!competition.createdSeasonId && total >= 12) {
      const continentalCutoff = total >= 20 ? 8 : total >= 18 ? 7 : total >= 16 ? 5 : 4;
      if (index < continentalCutoff) return { label: 'Continental places', tone: 'info' };
    }
    if (relegationPair && index >= total - relegationPair.slots) {
      return { label: 'Relegation', tone: 'danger' };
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

function TablePanel({
  game,
  season,
  competition,
}: {
  game: GameState;
  season: Season;
  competition: Competition;
}) {
  if (competition.type === 'cup') {
    return (
      <div className="space-y-4">
        <p className="text-xs leading-5 text-[var(--muted)]">
          {stageLabel(season.continentalStages[competition.id] ?? 'preliminary')}.
          {' '}Single-leg knockout across all Tier 1 and Tier 2 clubs in the country.
        </p>
        <Card title="Knockout bracket">
          <KnockoutBracket key={season.id} game={game} season={season} competitionId={competition.id} />
        </Card>
      </div>
    );
  }

  if (competition.type === 'youth' || isInternationalCompetition(competition)) {
    const isIntl = isInternationalCompetition(competition);
    const allStandings = season.standings[competition.id] ?? [];
    const byGroup = new Map<string, Standing[]>();
    for (const row of allStandings) {
      const g = row.group ?? 'A';
      const list = byGroup.get(g) ?? [];
      list.push(row);
      byGroup.set(g, list);
    }
    const groupKeys = [...byGroup.keys()].sort();
    const firstGroupSize = groupKeys.length > 0 ? (byGroup.get(groupKeys[0])?.length ?? 4) : 4;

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
        render: (_row, index) => (
          index < 2 ? <Badge tone="success">Qualified</Badge> : <span className="text-xs text-[var(--muted)]">—</span>
        ),
      },
    ];

    const subtitleText =
      competition.format === 'world_cup_32'
        ? `${stageLabel(season.continentalStages[competition.id] ?? 'group_stage')}. 8 groups of 4 teams (FIFA Pot 1–4 draw). Top 2 from each group advance to Round of 16.`
        : competition.format === 'u20_groups_of_6'
          ? `${stageLabel(season.continentalStages[competition.id] ?? 'group_stage')}. ${groupKeys.length} groups of ${firstGroupSize} teams. Top 2 from each group advance to the knockout stage.`
          : competition.type === 'international_friendly'
            ? 'FIFA Days international friendlies across and within confederations.'
            : isIntl
              ? `${stageLabel(season.continentalStages[competition.id] ?? 'group_stage')}. ${groupKeys.length} group${groupKeys.length === 1 ? '' : 's'} of ${firstGroupSize} teams.`
              : `${stageLabel(season.continentalStages[competition.id] ?? 'group_stage')}. ${groupKeys.length} groups of 4 teams. Top two from each group advance to the 2-legged knockout stage.`;

    return (
      <div className="space-y-6">
        <p className="text-xs leading-5 text-[var(--muted)]">{subtitleText}</p>

        {groupKeys.length > 0 ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {groupKeys.map((group) => {
              const rows = [...(byGroup.get(group) ?? [])].sort((a, b) => (
                b.points - a.points
                || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst)
                || b.goalsFor - a.goalsFor
                || a.clubId.localeCompare(b.clubId)
              ));
              return (
                <Card key={group} title={`Group ${group}`}>
                  <DataTable
                    caption={`Group ${group} table`}
                    columns={groupColumns}
                    rows={rows}
                    getRowKey={(row) => row.clubId}
                  />
                </Card>
              );
            })}
          </div>
        ) : competition.type === 'international_friendly' ? null : (
          <EmptyState
            title="No table data for this season."
            description="Group tables appear once the tournament draw has taken place."
          />
        )}

        {competition.type !== 'international_friendly' && competition.format !== 'round_robin' ? (
          <Card title="Knockout bracket">
            <KnockoutBracket key={season.id} game={game} season={season} competitionId={competition.id} />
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
  const playoffFixtureCount = season.fixtures.filter((fixture) => (
    fixture.competitionId === competition.id && fixture.stage === 'playoff'
  )).length;
  const showPlayoffs = promotionPair?.kind === 'seeded-playoff'
    && (playoffFixtureCount > 0 || season.currentWeek >= 34 || season.phase === 'offseason');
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
        const zone = zoneFor(competition, index, rows.length, promotionPair, relegationPair);
        return zone ? (
          <Badge tone={zone.tone}>{zone.label}</Badge>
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
          <KnockoutBracket key={season.id} game={game} season={season} competitionId={competition.id} />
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
          <ClubLogo club={home} size={20} />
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
          <ClubLogo club={away} size={20} />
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
}: {
  game: GameState;
  season: Season;
  competition: Competition;
}) {
  const [week, setWeek] = useState('all');
  const allFixtures = getCompetitionFixtures(season, competition.id);
  const weekOptions = [...new Set([
    ...Array.from({ length: 34 }, (_, index) => index + 1),
    ...allFixtures.map((fixture) => fixture.week),
  ])].sort((a, b) => a - b);
  const fixtures = week === 'all'
    ? allFixtures
    : allFixtures.filter((fixture) => fixture.week === Number(week));
  const grouped = new Map<number, Fixture[]>();

  for (const fixture of fixtures) {
    const list = grouped.get(fixture.week) ?? [];
    list.push(fixture);
    grouped.set(fixture.week, list);
  }

  const weeks = [...grouped.keys()].sort((a, b) => a - b);

  return (
    <div className="space-y-5">
      <div className="max-w-56">
        <Select label="Week" value={week} onChange={(event) => setWeek(event.target.value)}>
          <option value="all">All weeks</option>
          {weekOptions.map((weekNumber) => (
            <option key={weekNumber} value={weekNumber}>
              Week {weekNumber}
            </option>
          ))}
        </Select>
      </div>

      {weeks.length === 0 ? (
        <EmptyState
          title="No fixtures for this week."
          description="Choose another week or return to all fixtures."
        />
      ) : (
        weeks.map((weekNumber) => (
          <section key={weekNumber} className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
              Week {weekNumber}
            </h2>
            <div className="space-y-2">
              {grouped.get(weekNumber)?.map((fixture) => (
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
        return (
          <Link
            to={`/clubs/${row.clubId}`}
            className="inline-flex items-center gap-2 whitespace-nowrap text-[var(--muted)] transition-colors hover:text-[var(--accent)]"
          >
            <ClubLogo club={club} size={20} />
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
  const scorers = getTopScorers(game, season.id, competition.id, 10);
  const assists = getTopAssists(game, season.id, competition.id, 10);

  if (scorers.length === 0) {
    return (
      <EmptyState
        title="No player statistics for this season."
        description="Goals and assists appear after matches are played."
      />
    );
  }

  return (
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
  const clubIds = season.competitionClubs[competition.id] ?? [];

  if (clubIds.length === 0) {
    return (
      <EmptyState
        title="No clubs for this season."
        description="The competition line-up appears when the season begins."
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
  const seasons = [...game.seasons].sort((a, b) => b.year - a.year);
  const requestedSeasonId = searchParams.get('season');
  const season = seasons.find((candidate) => candidate.id === requestedSeasonId)
    ?? seasons.find((candidate) => candidate.id === current.id)
    ?? current;
  const progress = getCompetitionProgress(season, competition.id);
  const countryName = competition.countryId
    ? game.countries[competition.countryId]?.name ?? confederationLabel(competition.id)
    : confederationLabel(competition.id);
  const competitionKind = competition.type === 'continental'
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
              : competition.type === 'international_qualifier'
                ? 'World Cup qualifier'
                : competition.type === 'international_regional'
                  ? 'Regional tournament'
                  : competition.type === 'international_u20'
                    ? 'International youth tournament'
                    : competition.type === 'international_friendly'
                      ? 'International friendlies'
                      : `Tier ${competition.tier ?? '—'}`;
  const hostNames = (season.tournamentHosts?.[competition.id] ?? [])
    .map((hostId) => getClubDisplay(game, hostId).name);
  const hostLabel = hostNames.length > 0
    ? ` · Host${hostNames.length > 1 ? 's' : ''}: ${hostNames.join(', ')}`
    : '';
  const teamNoun = isInternationalCompetition(competition) ? 'teams' : 'clubs';

  const changeSeason = (seasonId: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('season', seasonId);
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
              <SeasonSelector
                seasons={game.seasons}
                value={season.id}
                onChange={changeSeason}
                className="w-36"
              />
              <Link
                to="/fixtures"
                className={buttonClasses({ variant: 'secondary', size: 'sm' })}
              >
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                Fixtures
              </Link>
            </>
          }
        />
      </div>

      <Tabs
        defaultValue="table"
        ariaLabel="Competition sections"
        items={[
          {
            value: 'table',
            label: 'Table',
            panel: <TablePanel game={game} season={season} competition={competition} />,
          },
          ...(competition.id === 'competition:fifa-world-cup' || competition.id === 'competition:uefa-euro'
            ? [{
              value: 'draw',
              label: 'Draw',
              panel: <TournamentDrawPanel game={game} season={season} competition={competition} />,
            }]
            : []),
          {
            value: 'fixtures',
            label: 'Fixtures',
            panel: <FixturesPanel game={game} season={season} competition={competition} />,
          },
          {
            value: 'stats',
            label: 'Stats',
            panel: <StatsPanel game={game} season={season} competition={competition} />,
          },
          {
            value: 'clubs',
            label: 'Clubs',
            panel: <ClubsPanel game={game} season={season} competition={competition} />,
          },
        ]}
      />
    </div>
  );
}
