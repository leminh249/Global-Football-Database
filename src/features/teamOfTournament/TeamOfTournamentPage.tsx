import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ClubLogo, Flag, PositionBadge, RatingBadge } from '../../components/domain';
import { BackButton, Card, EmptyState, PageHeader, Select } from '../../components/ui';
import { formatSeasonLabel } from '../../domain/format';
import type { GameState, TournamentXI } from '../../domain/types';
import { matchesCategory, type CompetitionCategory } from '../competitions/competitionFilters';
import { useCareerStore } from '../../store/careerStore';

const CATEGORIES: Array<[Exclude<CompetitionCategory, 'all'>, string]> = [
  ['top', 'Top leagues'],
  ['second', 'Second tiers'],
  ['third', 'Third tiers'],
  ['domestic_cups', 'Domestic cups'],
  ['super_cups', 'Super cups'],
  ['continental', 'Continental & club world'],
  ['youth', 'Youth'],
  ['international', 'International'],
];

function seasonYear(game: GameState, seasonId: string): number {
  return game.seasons.find((season) => season.id === seasonId)?.year ?? 0;
}

export function TeamOfTournamentPage() {
  const game = useCareerStore((state) => state.career);
  const snapshots = useMemo(
    () => Object.entries(game?.teamOfTournament ?? {})
      .sort((a, b) => seasonYear(game!, b[0]) - seasonYear(game!, a[0])),
    [game],
  );
  const [searchParams] = useSearchParams();
  const originCompetitionId = searchParams.get('competitionId');
  const [selectedSeasonId, setSelectedSeasonId] = useState(() => {
    const requested = searchParams.get('seasonId');
    return requested && snapshots.some(([id]) => id === requested) ? requested : '';
  });
  const [selectedCompetitionId, setSelectedCompetitionId] = useState(() => {
    const seasonId = selectedSeasonId || snapshots[0]?.[0];
    const xis = snapshots.find(([id]) => id === seasonId)?.[1] ?? {};
    return originCompetitionId && xis[originCompetitionId] ? originCompetitionId : '';
  });
  const activeSnapshots: Record<string, TournamentXI> = snapshots.find(([id]) => id === selectedSeasonId)?.[1] ?? snapshots[0]?.[1] ?? {};
  const backButton = (
    <BackButton
      fallbackTo={originCompetitionId ? `/competitions/${originCompetitionId}` : '/dashboard'}
      fallbackLabel={originCompetitionId
        ? `Back to ${game?.competitions[originCompetitionId]?.name ?? 'competition'}`
        : 'Back to dashboard'}
    />
  );

  if (!game || snapshots.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader title="Team of the Tournament" description="The best XI of every competition, after each season." actions={backButton} />
        <EmptyState title="No team of the tournament yet" description="Snapshots appear after you start the next season." />
      </div>
    );
  }

  const grouped = CATEGORIES
    .map(([category, label]) => ({
      label,
      items: Object.values(activeSnapshots)
        .filter((xi) => {
          const competition = game.competitions[xi.competitionId];
          return competition && matchesCategory(competition, category)
            && !(category === 'international' && competition.type === 'international_u20');
        })
        .sort((a, b) => (game.competitions[a.competitionId]?.name ?? '').localeCompare(game.competitions[b.competitionId]?.name ?? '')),
    }))
    .filter((group) => group.items.length > 0);
  const activeXI = activeSnapshots[selectedCompetitionId] ?? grouped[0]?.items[0];
  const activeSeasonId = snapshots.find(([id]) => id === selectedSeasonId)?.[0] ?? snapshots[0][0];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team of the Tournament"
        description={`Best XIs for the ${formatSeasonLabel(seasonYear(game, activeSeasonId))} season.`}
        actions={backButton}
      />
      <Card>
        <div className="grid gap-4 md:grid-cols-2">
          <Select label="Season" value={activeSeasonId} onChange={(event) => {
            setSelectedSeasonId(event.target.value);
            setSelectedCompetitionId('');
          }}>
            {snapshots.map(([seasonId]) => (
              <option key={seasonId} value={seasonId}>{formatSeasonLabel(seasonYear(game, seasonId))}</option>
            ))}
          </Select>
          <Select label="Competition" value={activeXI?.competitionId ?? ''} onChange={(event) => setSelectedCompetitionId(event.target.value)}>
            {grouped.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.items.map((xi) => (
                  <option key={xi.competitionId} value={xi.competitionId}>
                    {game.competitions[xi.competitionId]?.name ?? xi.competitionId}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
        </div>
      </Card>
      {activeXI && activeXI.players.length > 0 ? (
        <Card title={`${activeXI.formation} · Best XI`}>
          <ol className="space-y-2">
            {activeXI.players.map((entry, index) => {
              const player = game.players[entry.playerId];
              const country = player?.nationalityId ? game.countries[player.nationalityId] : undefined;
              const club = player?.clubId ? game.clubs[player.clubId] : undefined;
              return (
                <li key={`${entry.position}:${index}`} className="flex items-baseline justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2">
                    <PositionBadge position={entry.position} />
                    {country ? <Flag country={country} width={20} /> : null}
                    <Link
                      to={`/players/${entry.playerId}`}
                      className="truncate font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
                    >
                      {player?.displayName ?? entry.playerId}
                    </Link>
                    {club ? (
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs text-[var(--muted)]">
                        <ClubLogo club={club} size={18} />
                        {club.shortName || club.name}
                      </span>
                    ) : (
                      <span className="shrink-0 text-xs text-[var(--muted)]">Free agent</span>
                    )}
                  </span>
                  <span className="inline-flex shrink-0" title={entry.detail}>
                    <RatingBadge rating={entry.score} />
                  </span>
                </li>
              );
            })}
          </ol>
        </Card>
      ) : (
        <EmptyState title="No XI for this competition" description="This competition had no eligible players." />
      )}
    </div>
  );
}
