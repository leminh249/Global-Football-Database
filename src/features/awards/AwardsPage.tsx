import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, EmptyState, PageHeader, Select } from '../../components/ui';
import { formatSeasonLabel } from '../../domain/format';
import type { AwardEntry, GameState, SeasonAwards } from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';

type AwardKey = Exclude<keyof SeasonAwards, 'seasonId' | 'year'>;

const CATEGORIES: Array<{ key: AwardKey; title: string; kind: 'player' | 'staff' }> = [
  { key: 'ballonDor', title: "Ballon d'Or", kind: 'player' },
  { key: 'goldenBoot', title: 'Golden Boot', kind: 'player' },
  { key: 'youngPlayer', title: 'Young Player of the Year', kind: 'player' },
  { key: 'bestGoalkeeper', title: 'Best Goalkeeper', kind: 'player' },
  { key: 'managerOfYear', title: 'Manager of the Year', kind: 'staff' },
  { key: 'legends', title: 'Legendary', kind: 'player' },
  { key: 'legendTopScorer', title: 'Legendary Top Scorer', kind: 'player' },
];

function personName(game: GameState, id: string): string {
  return game.players[id]?.displayName ?? game.staff[id]?.displayName ?? id;
}

function AwardCard({
  game,
  title,
  entries,
  kind,
}: {
  game: GameState;
  title: string;
  entries: AwardEntry[];
  kind: 'player' | 'staff';
}) {
  return (
    <Card title={title}>
      {entries.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">No qualifiers this season.</p>
      ) : (
        <ol className="space-y-2">
          {entries.map((entry, index) => (
            <li key={`${entry.personId}:${index}`} className="flex items-baseline justify-between gap-3">
              <span className="flex min-w-0 items-baseline gap-2">
                <span className="w-5 shrink-0 text-right text-xs tabular-nums text-[var(--muted)]">{index + 1}</span>
                <Link
                  to={kind === 'player' ? `/players/${entry.personId}` : `/staff/${entry.personId}`}
                  className="truncate font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
                >
                  {personName(game, entry.personId)}
                </Link>
              </span>
              <span className="shrink-0 text-xs tabular-nums text-[var(--muted)]" title={entry.detail}>
                {entry.score.toFixed(2)}
              </span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

export function AwardsPage() {
  const game = useCareerStore((state) => state.career);
  const snapshots = useMemo(
    () => Object.values(game?.awards ?? {}).sort((a, b) => b.year - a.year),
    [game?.awards],
  );
  const [selectedSeasonId, setSelectedSeasonId] = useState('');
  const active = snapshots.find((snapshot) => snapshot.seasonId === selectedSeasonId) ?? snapshots[0];

  if (!game || !active) {
    return (
      <div className="space-y-6">
        <PageHeader title="Awards" description="Season awards for players and managers around the world." />
        <EmptyState title="No awards yet" description="Awards appear after you start the next season." />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Awards" description={`Annual honours for the ${formatSeasonLabel(active.year)} season.`} />
      <Card>
        <Select
          label="Season"
          value={active.seasonId}
          onChange={(event) => setSelectedSeasonId(event.target.value)}
        >
          {snapshots.map((snapshot) => (
            <option key={snapshot.seasonId} value={snapshot.seasonId}>
              {formatSeasonLabel(snapshot.year)}
            </option>
          ))}
        </Select>
      </Card>
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {CATEGORIES.map((category) => (
          <AwardCard
            key={category.key}
            game={game}
            title={category.title}
            kind={category.kind}
            entries={active[category.key]}
          />
        ))}
      </div>
    </div>
  );
}
