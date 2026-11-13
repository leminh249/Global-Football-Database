import { Link } from 'react-router-dom';
import { ClubLogo } from '../../components/domain';
import { Badge } from '../../components/ui';
import { cn, formatDate } from '../../domain/format';
import type { CompetitionId, Fixture, GameState, Season } from '../../domain/types';
import { getMatchWinner } from '../../sim/match/knockout';
import { getActivePromotionPairs } from '../../sim/season/promotion';
import { getClubDisplay } from '../display';

const PLAYOFF_LABELS: Record<number, string> = {
  1: 'Semi-final 1 · 3rd vs 6th',
  2: 'Semi-final 2 · 4th vs 5th',
  3: 'Final',
};

function PlayoffMatchCard({
  game,
  season,
  fixture,
}: {
  game: GameState;
  season: Season;
  fixture: Fixture;
}) {
  const match = fixture.matchId ? season.matches[fixture.matchId] ?? null : null;
  const home = getClubDisplay(game, fixture.homeClubId);
  const away = getClubDisplay(game, fixture.awayClubId);
  const winner = match ? getMatchWinner(match) : null;
  const shootout = match
    && match.homePenaltyScore !== null
    && match.awayPenaltyScore !== null
    ? ` (${match.homePenaltyScore}–${match.awayPenaltyScore} pens)`
    : '';

  return (
    <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
      <header className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
          {PLAYOFF_LABELS[fixture.round] ?? `Round ${fixture.round}`}
        </span>
        {winner ? <Badge tone="success">Winner</Badge> : <Badge>Pending</Badge>}
      </header>

      <div className="space-y-1">
        {[
          { clubId: fixture.homeClubId, club: home, score: match?.homeScore ?? null, isWinner: winner === fixture.homeClubId },
          { clubId: fixture.awayClubId, club: away, score: match?.awayScore ?? null, isWinner: winner === fixture.awayClubId },
        ].map(({ clubId, club, score, isWinner }) => (
          <div
            key={clubId}
            className={cn(
              'flex items-center justify-between gap-3 rounded-md px-2 py-1.5',
              isWinner && 'bg-emerald-500/10',
            )}
          >
            <div className="flex min-w-0 items-center gap-2">
              <ClubLogo club={club} size={18} />
              <span
                className={cn(
                  'truncate text-sm',
                  isWinner ? 'font-semibold text-[var(--text)]' : 'text-[var(--muted)]',
                )}
              >
                {club.name}
              </span>
            </div>
            <span
              className={cn(
                'shrink-0 text-sm tabular-nums',
                isWinner ? 'font-semibold text-[var(--text)]' : 'text-[var(--muted)]',
              )}
            >
              {score ?? '—'}
            </span>
          </div>
        ))}
      </div>

      <footer className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--border)]/60 pt-2 text-[11px] text-[var(--muted)]">
        <span>
          {formatDate(fixture.date)}
          {shootout ? <span className="tabular-nums">{shootout}</span> : null}
        </span>
        {match ? (
          <Link
            to={`/matches/${match.id}`}
            className="font-semibold text-[var(--accent)] transition-colors hover:text-[var(--accent-strong)]"
          >
            Match
          </Link>
        ) : (
          <span>Scheduled</span>
        )}
      </footer>
    </article>
  );
}

export interface PlayoffBracketProps {
  game: GameState;
  season: Season;
  competitionId: CompetitionId;
}

export function PlayoffBracket({ game, season, competitionId }: PlayoffBracketProps) {
  const isSeededPair = getActivePromotionPairs(game, season).some(
    (pair) => pair.lowerCompetitionId === competitionId && pair.kind === 'seeded-playoff',
  );
  if (!isSeededPair) {
    return null;
  }

  const fixtures = season.fixtures
    .filter((fixture) => fixture.competitionId === competitionId && fixture.stage === 'playoff')
    .sort((a, b) => a.round - b.round);
  const final = fixtures.find((fixture) => fixture.round === 3);

  return (
    <div className="space-y-5">
      <p className="text-xs leading-5 text-[var(--muted)]">
        Single match; level after 90 minutes goes to extra time and penalties.
      </p>

      {fixtures.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--border)] px-4 py-8 text-center text-sm text-[var(--muted)]">
          Play-off fixtures appear after the final league week.
        </p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {fixtures.map((fixture) => (
            <PlayoffMatchCard key={fixture.id} game={game} season={season} fixture={fixture} />
          ))}

          {!final ? (
            <article className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface)]/50 p-3">
              <header className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
                  Final
                </span>
                <Badge>Pending</Badge>
              </header>
              <p className="mt-4 text-sm text-[var(--muted)]">
                Awaiting semi-final winners.
              </p>
            </article>
          ) : null}
        </div>
      )}
    </div>
  );
}
