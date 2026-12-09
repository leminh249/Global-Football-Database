import Crown from 'lucide-react/icons/crown';
import Shield from 'lucide-react/icons/shield';
import { Link } from 'react-router-dom';
import { ClubLogo, Flag, PositionBadge, RatingBadge, SoccerBallIcon } from '../../components/domain';
import { cn } from '../../domain/format';
import type { Formation, GameState, TournamentXIEntry } from '../../domain/types';
import { assignPlayersToFormation, parseTournamentDetail, seasonClubIdFor } from './formationLayout';

export interface FormationPitchProps {
  game: GameState;
  formation: Formation;
  seasonId: string;
  players: readonly TournamentXIEntry[];
  mvpPlayerId: string | null;
  selectedPlayerId: string | null;
  onSelectPlayer?: (playerId: string) => void;
}

const PITCH_MARKINGS = (
  <svg
    viewBox="0 0 760 660"
    preserveAspectRatio="none"
    aria-hidden="true"
    className="pointer-events-none absolute inset-0 h-full w-full"
  >
    <g
      fill="none"
      stroke="rgba(236, 253, 245, 0.22)"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* Outer pitch boundary */}
      <rect x="28" y="24" width="704" height="612" rx="2" />

      {/* Halfway line, center circle, center spot */}
      <line x1="28" y1="330" x2="732" y2="330" />
      <circle cx="380" cy="330" r="68" />
      <circle cx="380" cy="330" r="3" fill="rgba(236, 253, 245, 0.34)" stroke="none" />

      {/* Top (attacking) penalty box, 6-yard box, spot, arc, goal */}
      <rect x="200" y="24" width="360" height="106" />
      <rect x="284" y="24" width="192" height="40" />
      <rect x="332" y="14" width="96" height="10" strokeOpacity="0.18" />
      <circle cx="380" cy="92" r="2.75" fill="rgba(236, 253, 245, 0.32)" stroke="none" />
      <path d="M 326 130 A 62 62 0 0 0 434 130" />

      {/* Bottom (defending) penalty box, 6-yard box, spot, arc, goal */}
      <rect x="200" y="530" width="360" height="106" />
      <rect x="284" y="596" width="192" height="40" />
      <rect x="332" y="636" width="96" height="10" strokeOpacity="0.18" />
      <circle cx="380" cy="568" r="2.75" fill="rgba(236, 253, 245, 0.32)" stroke="none" />
      <path d="M 326 530 A 62 62 0 0 1 434 530" />

      {/* Corner arcs */}
      <path d="M 28 38 A 14 14 0 0 0 42 24" />
      <path d="M 718 24 A 14 14 0 0 0 732 38" />
      <path d="M 28 622 A 14 14 0 0 1 42 636" />
      <path d="M 718 636 A 14 14 0 0 1 732 622" />
    </g>
  </svg>
);

const TURF_SURFACE_STYLE = {
  backgroundImage: [
    'radial-gradient(ellipse 78% 52% at 50% 16%, rgba(52, 211, 153, 0.14), transparent 72%)',
    'repeating-linear-gradient(to bottom, rgba(255, 255, 255, 0.032) 0px, rgba(255, 255, 255, 0.032) 54px, transparent 54px, transparent 108px)',
    'linear-gradient(180deg, #0d3020 0%, #0b291b 50%, #092116 100%)',
  ].join(', '),
} as const;

export function FormationPitch({
  game,
  formation,
  seasonId,
  players,
  mvpPlayerId,
  selectedPlayerId,
  onSelectPlayer,
}: FormationPitchProps) {
  const positioned = assignPlayersToFormation(formation, players);

  return (
    <div
      role="region"
      aria-label={`${formation} formation pitch`}
      data-formation={formation}
      style={TURF_SURFACE_STYLE}
      className="relative min-h-[560px] w-full overflow-hidden rounded-xl border border-[#244435] shadow-[inset_0_0_48px_rgba(4,12,8,0.65)] sm:min-h-[650px] lg:min-h-[680px]"
    >
      {PITCH_MARKINGS}

      <div className="relative h-full min-h-[560px] w-full px-3 py-2 sm:min-h-[650px] sm:px-4 sm:py-3 lg:min-h-[680px]">
        <ol className="relative h-full min-h-[544px] w-full list-none p-0 sm:min-h-[626px] lg:min-h-[656px]">
        {positioned.map(({ entry, slot, slotIndex }) => {
          const player = game.players[entry.playerId];
          const country = player?.nationalityId ? game.countries[player.nationalityId] : undefined;
          const seasonClubId = seasonClubIdFor(game, entry, seasonId);
          const club = seasonClubId ? game.clubs[seasonClubId] : undefined;
          const parsed = parseTournamentDetail(entry.detail);
          const isMvp = mvpPlayerId !== null && entry.playerId === mvpPlayerId;
          const isSelected = selectedPlayerId === entry.playerId;
          const displayName = player?.displayName ?? entry.playerId;
          const hasGoals = parsed.goals !== null && parsed.goals > 0;
          const hasAssists = parsed.assists !== null && parsed.assists > 0;

          return (
            <li
              key={`${entry.playerId}:${entry.position}:${slotIndex}`}
              data-slot-position={slot.position}
              style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
              className="absolute z-10 -translate-x-1/2 -translate-y-1/2 transition-transform duration-150 hover:z-20 focus-within:z-20"
            >
              <div
                onMouseEnter={() => onSelectPlayer?.(entry.playerId)}
                className={cn(
                  'group flex flex-col items-center gap-1.5 transition-transform duration-150 ease-out',
                  isSelected ? 'scale-[1.04]' : 'hover:scale-[1.03]',
                )}
              >
                {/* Player club emblem + rating, MVP crown & output chips */}
                <div className="relative">
                  <button
                    type="button"
                    aria-label={`Inspect ${displayName}`}
                    onClick={() => onSelectPlayer?.(entry.playerId)}
                    className={cn(
                      'flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-[#07150f]/95 shadow-[0_6px_16px_rgba(0,0,0,0.48)] ring-1 transition-colors duration-150 sm:h-12 sm:w-12',
                      isMvp
                        ? 'ring-amber-400/80'
                        : isSelected
                          ? 'ring-[var(--accent)]'
                          : 'ring-white/20 group-hover:ring-white/40',
                    )}
                  >
                    {club ? (
                      <ClubLogo club={club} size={28} className="h-6 w-6 sm:h-7 sm:w-7" />
                    ) : (
                      <Shield className="h-5 w-5 text-[#8cb09d]" aria-hidden="true" />
                    )}
                  </button>

                  {isMvp ? (
                    <span
                      title="Highest rated in XI"
                      aria-label="Highest rated in XI"
                      className="pointer-events-none absolute -left-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-amber-400 text-[#120d02] shadow-[0_2px_8px_rgba(0,0,0,0.45)]"
                    >
                      <Crown className="h-3 w-3" strokeWidth={2.4} aria-hidden="true" />
                    </span>
                  ) : null}

                  <span
                    title={entry.detail}
                    className="pointer-events-none absolute -right-4 -top-1.5 shadow-[0_3px_10px_rgba(0,0,0,0.45)]"
                  >
                    <RatingBadge
                      rating={entry.score}
                      className="h-5 min-w-8 px-1 text-[11px] sm:min-w-9 sm:px-1.5"
                    />
                  </span>

                  {hasGoals || hasAssists ? (
                    <div className="pointer-events-none absolute -bottom-1 -right-4 flex items-center gap-0.5">
                      {hasGoals ? (
                        <span
                          title={`${parsed.goals} ${parsed.goals === 1 ? 'goal' : 'goals'}`}
                          className="inline-flex items-center gap-0.5 rounded bg-[#07150f]/95 px-1 py-0.5 text-[10px] font-semibold tabular-nums leading-none text-emerald-300 ring-1 ring-emerald-400/35"
                        >
                          <SoccerBallIcon className="h-2.5 w-2.5" />
                          {parsed.goals}
                        </span>
                      ) : null}
                      {hasAssists ? (
                        <span
                          title={`${parsed.assists} ${parsed.assists === 1 ? 'assist' : 'assists'}`}
                          className="inline-flex items-center rounded bg-[#07150f]/95 px-1 py-0.5 text-[10px] font-semibold tabular-nums leading-none text-amber-300 ring-1 ring-amber-400/35"
                        >
                          A{parsed.assists}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {/* Compact nameplate */}
                <div
                  className={cn(
                    'flex max-w-[96px] flex-col items-center rounded-lg border px-2 py-1 text-center shadow-[0_6px_16px_rgba(0,0,0,0.45)] transition-colors duration-150 sm:max-w-[136px]',
                    isSelected
                      ? 'border-[var(--accent)]/60 bg-[#07160f]/95'
                      : 'border-white/12 bg-[#07130d]/92 group-hover:border-white/25',
                  )}
                >
                  <Link
                    to={`/players/${entry.playerId}`}
                    onFocus={() => onSelectPlayer?.(entry.playerId)}
                    title={displayName}
                    className="block w-full truncate text-[11px] font-semibold leading-tight text-[var(--text)] transition-colors hover:text-[var(--accent)] sm:text-xs"
                  >
                    {displayName}
                  </Link>
                  <div className="mt-1 flex max-w-full items-center justify-center gap-1">
                    <PositionBadge
                      position={entry.position}
                      className="min-w-6 px-1 py-0 text-[9px] leading-4"
                    />
                    {country ? (
                      <Flag country={country} width={20} className="h-[11px] w-4 shrink-0" />
                    ) : null}
                    <span className="truncate text-[10px] font-medium text-[#a7c2b3]">
                      {club ? (club.shortName || club.name) : 'Free agent'}
                    </span>
                  </div>
                </div>
              </div>
            </li>
          );
        })}
        </ol>
      </div>
    </div>
  );
}
