import { useState } from 'react';
import ChevronLeft from 'lucide-react/icons/chevron-left';
import ChevronRight from 'lucide-react/icons/chevron-right';
import { Link } from 'react-router-dom';
import { ClubLogo, NationalTeamLogo } from '../../components/domain';
import { Badge } from '../../components/ui';
import { cn, formatDate } from '../../domain/format';
import { isNationalTeamId } from '../../domain/teams';
import type { ClubId, CompetitionId, Fixture, FixtureStage, GameState, Season } from '../../domain/types';
import { getMatchWinner } from '../../sim/match/knockout';
import { getClubDisplay, getCountryDisplay } from '../display';

type KnockoutStage = Exclude<FixtureStage, 'league_phase'>;

const STAGES: Array<{ stage: KnockoutStage; label: string }> = [
  { stage: 'preliminary', label: 'Preliminary round' },
  { stage: 'round_of_32', label: 'Round of 32' },
  { stage: 'playoff', label: 'Play-off round' },
  { stage: 'round_of_16', label: 'Round of 16' },
  { stage: 'quarter_final', label: 'Quarter-finals' },
  { stage: 'semi_final', label: 'Semi-finals' },
  { stage: 'third_place', label: 'Third-place play-off' },
  { stage: 'final', label: 'Final' },
];

interface Tie {
  round: number;
  legs: Fixture[];
  homeClubId: ClubId | null;
  awayClubId: ClubId | null;
  scores: [number, number] | null;
  winner: ClubId | null;
  singleLeg: boolean;
}

function matchFor(season: Season, fixture: Fixture) {
  return fixture.matchId ? season.matches[fixture.matchId] ?? null : null;
}

function buildTie(season: Season, fixtures: Fixture[]): Tie {
  const legs = [...fixtures].sort((a, b) => (a.leg ?? 0) - (b.leg ?? 0) || a.id.localeCompare(b.id));
  const single = fixtures.find((fixture) => fixture.leg === null);

  if (single) {
    const match = matchFor(season, single);
    return {
      round: single.round,
      legs,
      homeClubId: single.homeClubId,
      awayClubId: single.awayClubId,
      scores: match ? [match.homeScore, match.awayScore] : null,
      winner: match ? getMatchWinner(match) : null,
      singleLeg: true,
    };
  }

  const first = fixtures.find((fixture) => fixture.leg === 1);
  const second = fixtures.find((fixture) => fixture.leg === 2);
  const lead = first ?? second ?? fixtures[0];
  if (!lead) {
    return {
      round: 0,
      legs,
      homeClubId: null,
      awayClubId: null,
      scores: null,
      winner: null,
      singleLeg: false,
    };
  }

  const firstMatch = first ? matchFor(season, first) : null;
  const secondMatch = second ? matchFor(season, second) : null;
  const firstHome = first?.homeClubId ?? lead.homeClubId;
  const firstAway = first?.awayClubId ?? lead.awayClubId;

  if (!firstMatch || !secondMatch) {
    return {
      round: lead.round,
      legs,
      homeClubId: firstHome,
      awayClubId: firstAway,
      scores: null,
      winner: null,
      singleLeg: false,
    };
  }

  const homeAggregate = firstMatch.homeScore + secondMatch.awayScore;
  const awayAggregate = firstMatch.awayScore + secondMatch.homeScore;
  const winner = homeAggregate === awayAggregate
    ? getMatchWinner(secondMatch)
    : homeAggregate > awayAggregate
      ? firstHome
      : firstAway;

  return {
    round: lead.round,
    legs,
    homeClubId: firstHome,
    awayClubId: firstAway,
    scores: [homeAggregate, awayAggregate],
    winner,
    singleLeg: false,
  };
}

function tieLabel(tie: Tie, index: number): string {
  const stage = tie.legs[0]?.stage;
  if (stage === 'final' || stage === 'third_place') {
    return stage === 'final' ? 'Final' : 'Third-place play-off';
  }
  return tie.singleLeg ? `Tie ${index + 1}` : `Tie ${tie.round}`;
}

function tieKey(fixture: Fixture): string {
  if (fixture.leg === null) {
    return `single:${[fixture.homeClubId, fixture.awayClubId].sort().join('|')}`;
  }
  return `legs:${fixture.round}`;
}

function ClubRow({
  game,
  clubId,
  score,
  winner,
  singleLeg,
}: {
  game: GameState;
  clubId: ClubId;
  score: number | null;
  winner: boolean;
  singleLeg: boolean;
}) {
  const club = getClubDisplay(game, clubId);
  const nt = isNationalTeamId(clubId) ? game.nationalTeams?.[clubId] : undefined;

  return (
    <div
      className={cn(
        'flex items-center justify-between gap-3 rounded-lg px-3 py-2',
        winner && 'bg-emerald-500/10',
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        {nt ? (
          <NationalTeamLogo
            country={getCountryDisplay(game, nt.countryId)}
            tier={nt.tier}
            size={24}
          />
        ) : (
          <ClubLogo club={club} size={24} />
        )}
        <span
          className={cn(
            'truncate text-base',
            winner ? 'font-semibold text-[var(--text)]' : 'text-[var(--muted)]',
          )}
        >
          {club.name}
        </span>
      </div>
      <span
        className={cn(
          'shrink-0 text-base tabular-nums',
          winner ? 'font-semibold text-[var(--text)]' : 'text-[var(--muted)]',
        )}
        title={singleLeg ? 'Score' : 'Aggregate'}
      >
        {score ?? '—'}
      </span>
    </div>
  );
}

function LegRow({ season, fixture }: { season: Season; fixture: Fixture }) {
  const match = matchFor(season, fixture);
  const penalty = match
    && match.homePenaltyScore !== null
    && match.awayPenaltyScore !== null
    ? ` (${match.homePenaltyScore}–${match.awayPenaltyScore} pens)`
    : '';
  const extraTime = match?.duration === 120 && !penalty ? ' AET' : '';

  return (
    <div className="flex items-center justify-between gap-3 text-xs text-[var(--muted)]">
      <span>
        {fixture.leg === null ? (fixture.stage === 'final' ? 'Final' : 'Single leg') : `Leg ${fixture.leg}`}
        {' · '}
        {formatDate(fixture.date)}
      </span>
      {match ? (
        <span className="flex items-center gap-3">
          <span className="tabular-nums">
            {match.homeScore}–{match.awayScore}{penalty}{extraTime}
          </span>
          <Link
            to={`/matches/${match.id}`}
            className="font-semibold text-[var(--accent)] transition-colors hover:text-[var(--accent-strong)]"
          >
            Match
          </Link>
        </span>
      ) : (
        <span>Scheduled</span>
      )}
    </div>
  );
}

function TieCard({
  game,
  season,
  tie,
  index,
}: {
  game: GameState;
  season: Season;
  tie: Tie;
  index: number;
}) {
  const homeScore = tie.scores?.[0] ?? null;
  const awayScore = tie.scores?.[1] ?? null;

  return (
    <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <header className="mb-3 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
          {tieLabel(tie, index)}
        </span>
        {tie.winner ? <Badge tone="success">Winner</Badge> : <Badge>Pending</Badge>}
      </header>

      <div className="space-y-1">
        {tie.homeClubId ? (
          <ClubRow
            game={game}
            clubId={tie.homeClubId}
            score={homeScore}
            winner={tie.winner === tie.homeClubId}
            singleLeg={tie.singleLeg}
          />
        ) : null}
        {tie.awayClubId ? (
          <ClubRow
            game={game}
            clubId={tie.awayClubId}
            score={awayScore}
            winner={tie.winner === tie.awayClubId}
            singleLeg={tie.singleLeg}
          />
        ) : null}
      </div>

      <div className="mt-3 space-y-1.5 border-t border-[var(--border)]/60 pt-3">
        {tie.legs.map((fixture) => (
          <LegRow key={fixture.id} season={season} fixture={fixture} />
        ))}
      </div>
    </article>
  );
}

export interface KnockoutBracketProps {
  game: GameState;
  season: Season;
  competitionId: CompetitionId;
  activeStage?: string | null;
  onStageChange?: (stage: string) => void;
}

export function KnockoutBracket({
  game,
  season,
  competitionId,
  activeStage,
  onStageChange,
}: KnockoutBracketProps) {
  const knockoutFixtures = season.fixtures.filter((fixture) => (
    fixture.competitionId === competitionId
    && fixture.stage !== null
    && fixture.stage !== 'league_phase'
  ));

  const stages = STAGES.map(({ stage, label }) => {
    const stageFixtures = knockoutFixtures.filter((fixture) => fixture.stage === stage);
    const grouped = new Map<string, Fixture[]>();
    for (const fixture of stageFixtures) {
      const key = tieKey(fixture);
      const group = grouped.get(key) ?? [];
      group.push(fixture);
      grouped.set(key, group);
    }
    return {
      key: stage,
      label,
      ties: [...grouped.values()]
        .sort((a, b) => a[0].round - b[0].round || a[0].id.localeCompare(b[0].id))
        .map((legs) => buildTie(season, legs)),
    };
  }).filter((group) => group.ties.length > 0);

  const [activeIndex, setActiveIndex] = useState(() => stages.reduce(
    (latest, stage, index) => stage.ties.some((tie) => tie.scores !== null) ? index : latest,
    0,
  ));
  const controlledIndex = activeStage
    ? stages.findIndex((stage) => stage.key === activeStage)
    : -1;
  const currentIndex = controlledIndex >= 0
    ? controlledIndex
    : Math.min(activeIndex, Math.max(0, stages.length - 1));
  const active = stages[currentIndex];

  const selectIndex = (nextIndex: number) => {
    setActiveIndex(nextIndex);
    const nextStage = stages[nextIndex];
    if (nextStage) onStageChange?.(nextStage.key);
  };

  const competition = game.competitions[competitionId];
  const isPlayoffComp = competition?.format === 'single_elimination';
  const isSingleLegTournament =
    isPlayoffComp
    || competition?.format === 'world_cup_32'
    || competition?.format === 'world_cup_48'
    || competition?.type === 'cup'
    || competition?.type === 'domestic_cup'
    || competition?.type === 'international_tournament'
    || (competition?.type === 'international_regional' && competition.id !== 'competition:aff-championship')
    || (competition?.type === 'international_u20' && competition?.format !== 'u20_qualifier');
  const isNationsLeague = competition?.type === 'international_nations_league';
  const isWcqQualifier = competition?.format === 'wc_qualifier';
  const ruleCopy = isNationsLeague
    ? 'Quarter-finals and promotion/relegation play-offs are two-legged; Finals are single-match.'
    : isWcqQualifier
      ? 'Two-legged ties decided on aggregate (extra time & penalties if level); single-match ties go straight to extra time and penalties.'
      : isSingleLegTournament
        ? 'Single match; level after 90 minutes goes to extra time and penalties.'
        : 'Aggregate level after 180 minutes: extra time, then penalties.';
  const emptyCopy = isPlayoffComp
    ? 'Play-off fixtures appear after the confederation qualifiers conclude.'
    : competition?.type === 'international_tournament'
      || competition?.type === 'international_regional'
      || competition?.type === 'international_u20'
      || isNationsLeague
      ? 'Knockout fixtures appear after the group stage.'
      : 'Knockout fixtures appear after the league phase.';

  return (
    <div className="space-y-4">
      <p className="text-xs leading-5 text-[var(--muted)]">
        {ruleCopy}
      </p>

      {stages.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--border)] px-4 py-8 text-center text-sm text-[var(--muted)]">
          {emptyCopy}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Knockout stages">
              <button
                type="button"
                aria-label="Previous stage"
                disabled={currentIndex === 0}
                onClick={() => selectIndex(Math.max(0, currentIndex - 1))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] text-[var(--muted)] transition-colors hover:border-[var(--accent)]/50 hover:text-[var(--text)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              {stages.map((stage, index) => (
                <button
                  key={stage.key}
                  type="button"
                  aria-current={index === currentIndex ? 'step' : undefined}
                  onClick={() => selectIndex(index)}
                  className={cn(
                    'rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors',
                    index === currentIndex
                      ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text)]'
                      : 'border-[var(--border)] text-[var(--muted)] hover:border-[var(--accent)]/50 hover:text-[var(--text)]',
                  )}
                >
                  {stage.label}
                </button>
              ))}
              <button
                type="button"
                aria-label="Next stage"
                disabled={currentIndex === stages.length - 1}
                onClick={() => selectIndex(Math.min(stages.length - 1, currentIndex + 1))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] text-[var(--muted)] transition-colors hover:border-[var(--accent)]/50 hover:text-[var(--text)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <span className="text-xs tabular-nums text-[var(--muted)]">
              Stage {currentIndex + 1} of {stages.length}
            </span>
          </div>

          <section className="space-y-3" aria-label={active.label}>
            <h3 className="text-sm font-semibold text-[var(--text)]">{active.label}</h3>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {active.ties.map((tie, index) => (
                <TieCard
                  key={tie.legs.map((leg) => leg.id).join('|')}
                  game={game}
                  season={season}
                  tie={tie}
                  index={index}
                />
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
