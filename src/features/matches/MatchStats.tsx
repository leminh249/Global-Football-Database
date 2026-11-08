import { Card } from '../../components/ui';
import type { GameState, Match, MatchStats as MatchStatsData } from '../../domain/types';
import { getClubDisplay } from '../display';

interface StatRowProps {
  label: string;
  home: number;
  away: number;
  format?: (value: number) => string;
}

function StatRow({ label, home, away, format = (value) => String(value) }: StatRowProps) {
  const total = home + away;
  const homeShare = total === 0 ? 50 : (home / total) * 100;

  return (
    <div>
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="w-12 text-left font-semibold tabular-nums text-[var(--text)]">
          {format(home)}
        </span>
        <span className="text-[var(--muted)]">{label}</span>
        <span className="w-12 text-right font-semibold tabular-nums text-[var(--text)]">
          {format(away)}
        </span>
      </div>
      <div
        role="img"
        aria-label={`${label}: Home ${home}, Away ${away}`}
        className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-[var(--surface-2)]"
      >
        <span className="bg-[var(--accent)]" style={{ width: `${homeShare}%` }} />
        <span className="flex-1 bg-[var(--muted)]/30" />
      </div>
    </div>
  );
}

const ROWS: Array<{
  key: keyof MatchStatsData;
  label: string;
  format?: (value: number) => string;
}> = [
  { key: 'possession', label: 'Possession', format: (value) => `${value}%` },
  { key: 'shots', label: 'Shots' },
  { key: 'shotsOnTarget', label: 'Shots on target' },
  { key: 'corners', label: 'Corners' },
  { key: 'fouls', label: 'Fouls' },
  { key: 'offsides', label: 'Offsides' },
  { key: 'yellowCards', label: 'Yellow cards' },
  { key: 'redCards', label: 'Red cards' },
  { key: 'xg', label: 'xG', format: (value) => value.toFixed(1) },
];

export interface MatchStatisticsProps {
  match: Match;
  state: GameState;
}

export function MatchStats({ match, state }: MatchStatisticsProps) {
  const home = getClubDisplay(state, match.homeClubId);
  const away = getClubDisplay(state, match.awayClubId);

  return (
    <Card title="Statistics">
      <div className="mb-5 flex items-center justify-between gap-3 text-xs font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
        <span className="truncate">{home.name}</span>
        <span className="truncate text-right">{away.name}</span>
      </div>
      <div className="space-y-4">
        {ROWS.map((row) => (
          <StatRow
            key={row.key}
            label={row.label}
            home={match.stats.home[row.key]}
            away={match.stats.away[row.key]}
            format={row.format}
          />
        ))}
      </div>
    </Card>
  );
}
