import ArrowDown from 'lucide-react/icons/arrow-down';
import ArrowUp from 'lucide-react/icons/arrow-up';
import { Link } from 'react-router-dom';
import {
  AssistIcon,
  ClubLogo,
  Flag,
  InjuryCrossIcon,
  NationalTeamLogo,
  OwnGoalIcon,
  RatingBadge,
  RedCardIcon,
  SecondYellowCardIcon,
  SoccerBallIcon,
  YellowCardIcon,
} from '../../components/domain';
import { Badge, Card } from '../../components/ui';
import { POSITION_GROUP, POSITION_GROUP_ORDER } from '../../domain/constants';
import { isNationalTeamId } from '../../domain/teams';
import type { GameState, Lineup, Match, MatchEvent, Player } from '../../domain/types';
import { getClubDisplay, getCountryDisplay, getTeamHref } from '../display';

function positionGroupRank(player: Player | undefined): number {
  return player ? POSITION_GROUP_ORDER.indexOf(POSITION_GROUP[player.position]) : POSITION_GROUP_ORDER.length;
}

interface PlayerMatchEventsSummary {
  goals: number;
  ownGoals: number;
  assists: number;
  yellowCards: number;
  secondYellow: boolean;
  redCard: boolean;
  subInMinute: number | null;
  subOutMinute: number | null;
  injured: boolean;
}

function summarizePlayerEvents(events: MatchEvent[], playerId: string): PlayerMatchEventsSummary {
  let goals = 0;
  let ownGoals = 0;
  let assists = 0;
  let yellowCards = 0;
  let secondYellow = false;
  let redCard = false;
  let subInMinute: number | null = null;
  let subOutMinute: number | null = null;
  let injured = false;

  for (const event of events) {
    if ((event.type === 'goal' || event.type === 'penalty_goal') && event.playerId === playerId) {
      goals += 1;
    }
    if (event.type === 'own_goal' && event.playerId === playerId) {
      ownGoals += 1;
    }
    if ((event.type === 'goal' || event.type === 'penalty_goal') && event.relatedPlayerId === playerId) {
      assists += 1;
    }
    if (event.type === 'yellow_card' && event.playerId === playerId) {
      yellowCards += 1;
    }
    if (event.type === 'second_yellow' && event.playerId === playerId) {
      yellowCards += 1;
      secondYellow = true;
      redCard = true;
    }
    if (event.type === 'red_card' && event.playerId === playerId) {
      redCard = true;
    }
    if (event.type === 'substitution') {
      if (event.playerId === playerId) subOutMinute = event.minute;
      if (event.relatedPlayerId === playerId) subInMinute = event.minute;
    }
    if (event.type === 'injury' && event.playerId === playerId) {
      injured = true;
    }
  }

  return { goals, ownGoals, assists, yellowCards, secondYellow, redCard, subInMinute, subOutMinute, injured };
}

interface PlayerRowProps {
  state: GameState;
  match: Match;
  playerId: string;
  captainId: string;
  teamCountryId?: string;
}

function PlayerRow({ state, match, playerId, captainId, teamCountryId }: PlayerRowProps) {
  const player = state.players[playerId];
  const country = player ? getCountryDisplay(state, teamCountryId ?? player.nationalityId) : null;
  const rating = match.playerRatings[playerId];
  const summary = summarizePlayerEvents(match.events, playerId);

  return (
    <li className="flex items-center gap-2 py-2 text-sm">
      <span className="w-8 shrink-0 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
        {player ? player.position : '—'}
      </span>
      {country ? <Flag country={country} width={20} /> : null}
      {player ? (
        <Link
          to={`/players/${player.id}`}
          className="min-w-0 flex-1 truncate font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
        >
          {player.displayName}
        </Link>
      ) : (
        <span className="min-w-0 flex-1 truncate text-[var(--muted)]">Unknown player</span>
      )}
      {playerId === captainId ? (
        <span className="text-[11px] font-semibold text-[var(--muted)]">(C)</span>
      ) : null}

      <div className="flex shrink-0 items-center gap-1.5">
        {summary.subInMinute !== null ? (
          <span
            aria-label={`Substituted on ${summary.subInMinute}'`}
            title={`Substituted on ${summary.subInMinute}'`}
            className="inline-flex items-center gap-0.5 text-[11px] font-medium tabular-nums text-emerald-400"
          >
            <ArrowUp className="h-3 w-3" aria-hidden="true" />
            {summary.subInMinute}&apos;
          </span>
        ) : null}
        {summary.subOutMinute !== null ? (
          <span
            aria-label={`Substituted off ${summary.subOutMinute}'`}
            title={`Substituted off ${summary.subOutMinute}'`}
            className="inline-flex items-center gap-0.5 text-[11px] font-medium tabular-nums text-rose-400"
          >
            <ArrowDown className="h-3 w-3" aria-hidden="true" />
            {summary.subOutMinute}&apos;
          </span>
        ) : null}
        {summary.injured ? (
          <span
            aria-label="Injured"
            title="Injured"
            className="inline-flex items-center text-rose-400"
          >
            <InjuryCrossIcon className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        ) : null}
        {summary.goals > 0 ? (
          <span
            aria-label={summary.goals === 1 ? '1 goal' : `${summary.goals} goals`}
            title={summary.goals === 1 ? '1 goal' : `${summary.goals} goals`}
            className="inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-1 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-300"
          >
            <SoccerBallIcon className="h-3.5 w-3.5" aria-hidden="true" />
            {summary.goals > 1 ? summary.goals : null}
          </span>
        ) : null}
        {summary.ownGoals > 0 ? (
          <span
            aria-label={summary.ownGoals === 1 ? '1 own goal' : `${summary.ownGoals} own goals`}
            title={summary.ownGoals === 1 ? '1 own goal' : `${summary.ownGoals} own goals`}
            className="inline-flex items-center gap-0.5 rounded bg-rose-500/15 px-1 py-0.5 text-[11px] font-semibold tabular-nums text-rose-300"
          >
            <OwnGoalIcon className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
            {summary.ownGoals > 1 ? summary.ownGoals : null}
          </span>
        ) : null}
        {summary.assists > 0 ? (
          <span
            aria-label={summary.assists === 1 ? '1 assist' : `${summary.assists} assists`}
            title={summary.assists === 1 ? '1 assist' : `${summary.assists} assists`}
            className="inline-flex items-center"
          >
            <AssistIcon>{summary.assists > 1 ? summary.assists : null}</AssistIcon>
          </span>
        ) : null}
        {summary.secondYellow ? (
          <span
            aria-label="Second yellow card"
            title="Second yellow card"
            className="inline-flex items-center"
          >
            <SecondYellowCardIcon className="h-4 w-4" aria-hidden="true" />
          </span>
        ) : (
          <>
            {summary.yellowCards > 0 ? (
              <span
                aria-label="Yellow card"
                title="Yellow card"
                className="inline-flex items-center"
              >
                <YellowCardIcon className="h-4 w-4" aria-hidden="true" />
              </span>
            ) : null}
            {summary.redCard ? (
              <span
                aria-label="Red card"
                title="Red card"
                className="inline-flex items-center"
              >
                <RedCardIcon className="h-4 w-4" aria-hidden="true" />
              </span>
            ) : null}
          </>
        )}
        {rating !== undefined ? (
          <RatingBadge rating={rating} />
        ) : (
          <span className="inline-flex min-w-10 items-center justify-center text-xs text-[var(--muted)]">
            —
          </span>
        )}
      </div>
    </li>
  );
}

function TeamLineup({
  state,
  match,
  clubId,
  lineup,
  coachId,
  side,
}: {
  state: GameState;
  match: Match;
  clubId: string;
  lineup: Lineup;
  coachId: string;
  side: 'Home' | 'Away';
}) {
  const club = getClubDisplay(state, clubId);
  const nt = isNationalTeamId(clubId) ? state.nationalTeams?.[clubId] : undefined;
  const coach = state.staff[coachId];
  const coachCountry = coach ? getCountryDisplay(state, coach.nationalityId) : null;
  const bench = [...lineup.bench].sort((a, b) => {
    const playerA = state.players[a];
    const playerB = state.players[b];
    return positionGroupRank(playerA) - positionGroupRank(playerB)
      || (playerA?.displayName ?? '').localeCompare(playerB?.displayName ?? '');
  });

  return (
    <Card>
      <div className="flex items-center gap-3">
        {nt ? (
          <NationalTeamLogo
            country={getCountryDisplay(state, nt.countryId)}
            tier={nt.tier}
            size={40}
          />
        ) : (
          <ClubLogo club={club} size={40} />
        )}
        <div className="min-w-0 flex-1">
          <Link
            to={getTeamHref(clubId)}
            className="block truncate text-sm font-semibold text-[var(--text)] transition-colors hover:text-[var(--accent)]"
          >
            {club.name}
          </Link>
          <p className="mt-0.5 truncate text-xs text-[var(--muted)]">{side} lineup</p>
        </div>
        <Badge tone="info">{lineup.formation}</Badge>
      </div>

      <div className="mb-2 mt-5 flex items-center justify-between border-t border-[var(--border)] pt-4">
        <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
          Starting XI
        </h3>
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
          Rating
        </span>
      </div>
      <ul className="divide-y divide-[var(--border)]/50">
        {lineup.starters.map((playerId) => (
          <PlayerRow
            key={playerId}
            state={state}
            match={match}
            playerId={playerId}
            captainId={lineup.captainId}
            teamCountryId={nt?.countryId}
          />
        ))}
      </ul>

      <h3 className="mb-2 mt-5 border-t border-[var(--border)] pt-4 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
        Bench
      </h3>
      {bench.length === 0 ? (
        <p className="py-1.5 text-sm text-[var(--muted)]">No bench players listed.</p>
      ) : (
        <ul className="divide-y divide-[var(--border)]/50">
          {bench.map((playerId) => (
            <PlayerRow
              key={playerId}
              state={state}
              match={match}
              playerId={playerId}
              captainId={lineup.captainId}
              teamCountryId={nt?.countryId}
            />
          ))}
        </ul>
      )}

      {lineup.absences && lineup.absences.length > 0 ? (
        <>
          <h3 className="mb-2 mt-5 border-t border-[var(--border)] pt-4 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
            Injuries &amp; Suspensions
          </h3>
          <ul className="divide-y divide-[var(--border)]/50">
            {lineup.absences.map((absence) => {
              const player = state.players[absence.playerId];
              const country = player ? getCountryDisplay(state, nt?.countryId ?? player.nationalityId) : null;
              const isInjured = absence.reason === 'injured';
              return (
                <li key={absence.playerId} className="flex items-center gap-2 py-2 text-sm">
                  <span className="w-8 shrink-0 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                    {player ? player.position : '—'}
                  </span>
                  {country ? <Flag country={country} width={20} /> : null}
                  {player ? (
                    <Link
                      to={`/players/${player.id}`}
                      className="min-w-0 flex-1 truncate font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
                    >
                      {player.displayName}
                    </Link>
                  ) : (
                    <span className="min-w-0 flex-1 truncate text-[var(--muted)]">Unknown player</span>
                  )}
                  <span
                    className={
                      isInjured
                        ? 'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 text-[11px] font-medium text-rose-300'
                        : 'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300'
                    }
                  >
                    {isInjured ? (
                      <InjuryCrossIcon className="h-3 w-3 shrink-0 text-rose-400" aria-hidden="true" />
                    ) : (
                      <RedCardIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                    )}
                    <span>{absence.detail}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}

      <div className="mt-5 space-y-2 border-t border-[var(--border)] pt-4 text-xs">
        <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/70 px-3 py-2">
          <span className="font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
            Coach
          </span>
          <span className="inline-flex min-w-0 items-center gap-2 font-medium text-[var(--text)]">
            <span className="sr-only">{side} coach: </span>
            {coachCountry ? <Flag country={coachCountry} width={20} /> : null}
            {coach ? (
              <Link
                to={`/staff/${coach.id}`}
                className="truncate transition-colors hover:text-[var(--accent)]"
              >
                {coach.displayName}
              </Link>
            ) : (
              'Unknown coach'
            )}
          </span>
        </div>
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/40 px-3 py-2 text-center font-medium text-[var(--muted)]">
          Formation: {lineup.formation}
        </div>
      </div>
    </Card>
  );
}

export interface MatchLineupsProps {
  match: Match;
  state: GameState;
}

export function MatchLineups({ match, state }: MatchLineupsProps) {
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <TeamLineup
        state={state}
        match={match}
        clubId={match.homeClubId}
        lineup={match.homeLineup}
        coachId={match.homeCoachId}
        side="Home"
      />
      <TeamLineup
        state={state}
        match={match}
        clubId={match.awayClubId}
        lineup={match.awayLineup}
        coachId={match.awayCoachId}
        side="Away"
      />
    </div>
  );
}
