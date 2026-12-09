import Award from 'lucide-react/icons/award';
import Crown from 'lucide-react/icons/crown';
import Shield from 'lucide-react/icons/shield';
import Sparkles from 'lucide-react/icons/sparkles';
import { Link } from 'react-router-dom';
import {
  ClubLogo,
  Flag,
  NationalTeamLogo,
  PositionBadge,
  RatingBadge,
  SoccerBallIcon,
} from '../../components/domain';
import { cn } from '../../domain/format';
import type {
  CompetitionId,
  GameState,
  SeasonId,
  TournamentAwards,
  TournamentXIEntry,
} from '../../domain/types';
import { isInternationalCompetition } from '../../sim/international';
import { getCountryDisplay } from '../display';
import { parseTournamentDetail, seasonClubIdFor } from '../teamOfTournament/formationLayout';

interface TournamentAwardsStripProps {
  game: GameState;
  seasonId: SeasonId;
  competitionId: CompetitionId;
  awards: TournamentAwards;
  showTeamLink?: boolean;
}

const SLOTS: ReadonlyArray<{
  key: keyof TournamentAwards;
  label: string;
  icon: typeof Crown;
  accentClass: string;
  badgeClass: string;
}> = [
  {
    key: 'bestPlayer',
    label: 'Best Player',
    icon: Crown,
    accentClass: 'text-amber-400',
    badgeClass: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
  },
  {
    key: 'bestGoalkeeper',
    label: 'Best Goalkeeper',
    icon: Shield,
    accentClass: 'text-sky-400',
    badgeClass: 'border-sky-500/35 bg-sky-500/10 text-sky-300',
  },
  {
    key: 'bestYoungPlayer',
    label: 'Best Young Player',
    icon: Sparkles,
    accentClass: 'text-emerald-400',
    badgeClass: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300',
  },
];

export function TournamentAwardsStrip({
  game,
  seasonId,
  competitionId,
  awards,
  showTeamLink = false,
}: TournamentAwardsStripProps) {
  const populated = SLOTS
    .map((slot) => ({ slot, entry: awards[slot.key] }))
    .filter((item): item is { slot: (typeof SLOTS)[number]; entry: TournamentXIEntry } => Boolean(item.entry));

  if (populated.length === 0) return null;

  const competition = game.competitions[competitionId];
  const isIntl = competition ? isInternationalCompetition(competition) : false;
  const intlTier = competition?.type === 'international_u20' ? 'u20' : 'senior';

  return (
    <section
      aria-label="Tournament awards"
      className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
        <div className="flex items-center gap-2">
          <Award className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <h2 className="text-sm font-semibold tracking-tight text-[var(--text)]">
            Tournament awards
          </h2>
        </div>
        {showTeamLink ? (
          <Link
            to={`/team-of-tournament?competitionId=${encodeURIComponent(competitionId)}&seasonId=${encodeURIComponent(seasonId)}`}
            className="text-xs font-medium text-[var(--accent)] transition-colors hover:text-[var(--accent-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            View Team of the Tournament
          </Link>
        ) : null}
      </header>

      <div className="grid divide-y divide-[var(--border)] md:grid-cols-3 md:divide-x md:divide-y-0">
        {populated.map(({ slot, entry }) => {
          const Icon = slot.icon;
          const player = game.players[entry.playerId];
          const country = player ? getCountryDisplay(game, player.nationalityId) : null;
          const seasonClubId = seasonClubIdFor(game, entry, seasonId);
          const club = seasonClubId ? game.clubs[seasonClubId] : undefined;
          const parsed = parseTournamentDetail(entry.detail);

          return (
            <div key={slot.key} className="flex flex-col justify-between gap-3 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                    slot.badgeClass,
                  )}
                >
                  <Icon className={cn('h-3.5 w-3.5', slot.accentClass)} aria-hidden="true" />
                  {slot.label}
                </span>
                <RatingBadge rating={entry.score} />
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <PositionBadge position={entry.position} />
                  {country ? <Flag country={country} width={20} /> : null}
                  <Link
                    to={`/players/${entry.playerId}`}
                    className="truncate text-sm font-semibold text-[var(--text)] transition-colors hover:text-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                  >
                    {player?.displayName ?? entry.playerId}
                  </Link>
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
                  {isIntl && country ? (
                    <Link
                      to={`/national-teams/nt:${intlTier}:${country.id}`}
                      className="inline-flex min-w-0 items-center gap-1.5 transition-colors hover:text-[var(--accent)]"
                    >
                      <NationalTeamLogo country={country} tier={intlTier} size={20} />
                      <span className="truncate">{country.name}</span>
                    </Link>
                  ) : club ? (
                    <Link
                      to={`/clubs/${club.id}`}
                      className="inline-flex min-w-0 items-center gap-1.5 transition-colors hover:text-[var(--accent)]"
                    >
                      <ClubLogo club={club} size={18} />
                      <span className="truncate">{club.name}</span>
                    </Link>
                  ) : (
                    <span>Free agent</span>
                  )}

                  {parsed.goals !== null || parsed.assists !== null ? (
                    <span className="inline-flex shrink-0 items-center gap-2 tabular-nums">
                      {parsed.goals !== null && parsed.goals > 0 ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-300">
                          <SoccerBallIcon className="h-3 w-3" />
                          {parsed.goals}
                        </span>
                      ) : null}
                      {parsed.assists !== null && parsed.assists > 0 ? (
                        <span className="font-semibold text-amber-300">
                          {parsed.assists}A
                        </span>
                      ) : null}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
