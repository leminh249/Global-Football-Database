import { Link } from 'react-router-dom';
import { ClubLogo } from '../../components/domain';
import { Badge, Card } from '../../components/ui';
import type { GameState, Lineup, Match } from '../../domain/types';
import { getClubDisplay } from '../display';

interface PlayerRowProps {
  state: GameState;
  playerId: string;
  captainId: string;
}

function PlayerRow({ state, playerId, captainId }: PlayerRowProps) {
  const player = state.players[playerId];

  return (
    <li className="flex items-center gap-2 py-1.5 text-sm">
      <span className="w-9 shrink-0 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
        {player ? player.position : '—'}
      </span>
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
    </li>
  );
}

function TeamLineup({
  state,
  clubId,
  lineup,
  coachId,
  side,
}: {
  state: GameState;
  clubId: string;
  lineup: Lineup;
  coachId: string;
  side: 'Home' | 'Away';
}) {
  const club = getClubDisplay(state, clubId);
  const coach = state.staff[coachId];

  return (
    <Card>
      <div className="flex items-center gap-3">
        <ClubLogo club={club} size={40} />
        <div className="min-w-0 flex-1">
          <Link
            to={`/clubs/${clubId}`}
            className="block truncate text-sm font-semibold text-[var(--text)] transition-colors hover:text-[var(--accent)]"
          >
            {club.name}
          </Link>
          <p className="mt-0.5 truncate text-xs text-[var(--muted)]">
            <span className="sr-only">{side} coach: </span>
            {coach ? (
              <Link
                to={`/staff/${coach.id}`}
                className="transition-colors hover:text-[var(--accent)]"
              >
                {coach.displayName}
              </Link>
            ) : (
              'Unknown coach'
            )}
          </p>
        </div>
        <Badge tone="info">{lineup.formation}</Badge>
      </div>

      <h3 className="mb-2 mt-5 border-t border-[var(--border)] pt-4 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
        Starting XI
      </h3>
      <ul className="divide-y divide-[var(--border)]/50">
        {lineup.starters.map((playerId) => (
          <PlayerRow
            key={playerId}
            state={state}
            playerId={playerId}
            captainId={lineup.captainId}
          />
        ))}
      </ul>

      <h3 className="mb-2 mt-5 border-t border-[var(--border)] pt-4 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
        Bench
      </h3>
      {lineup.bench.length === 0 ? (
        <p className="py-1.5 text-sm text-[var(--muted)]">No bench players listed.</p>
      ) : (
        <ul className="divide-y divide-[var(--border)]/50">
          {lineup.bench.map((playerId) => (
            <PlayerRow
              key={playerId}
              state={state}
              playerId={playerId}
              captainId={lineup.captainId}
            />
          ))}
        </ul>
      )}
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
        clubId={match.homeClubId}
        lineup={match.homeLineup}
        coachId={match.homeCoachId}
        side="Home"
      />
      <TeamLineup
        state={state}
        clubId={match.awayClubId}
        lineup={match.awayLineup}
        coachId={match.awayCoachId}
        side="Away"
      />
    </div>
  );
}
