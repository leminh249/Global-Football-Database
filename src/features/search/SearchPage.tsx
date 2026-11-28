import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ClubLogo, CompetitionLogo, Flag } from '../../components/domain';
import { Card, EmptyState, PageHeader } from '../../components/ui';
import { formatSeasonLabel } from '../../domain/format';
import type { GameState } from '../../domain/types';
import { normalizeText } from '../../lib/normalize';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import { useCooperativeQuery } from '../../lib/useCooperativeQuery';
import { sortedPage } from '../../lib/sortedPage';
import { useCareerStore } from '../../store/careerStore';
import { getClubDisplay, getCountryDisplay } from '../display';

const GROUP_LIMIT = 20;
const compareNames = new Intl.Collator().compare;
const EMPTY_GROUPS: SearchGroup[] = [];

type ResultKind = 'club' | 'player' | 'staff' | 'referee' | 'competition';

interface SearchResult {
  id: string;
  label: string;
  to: string;
  kind: ResultKind;
  meta: string | null;
  countryId?: string;
}

interface SearchGroup {
  key: string;
  title: string;
  total: number;
  results: SearchResult[];
}

function includesQuery(values: string[], query: string): boolean {
  return values.some((value) => normalizeText(value).includes(query));
}

function* collectMatches<T>(items: T[], matches: (item: T) => boolean): Generator<void, T[]> {
  if (items.length > 1000) yield;
  const found: T[] = [];
  let start = performance.now();
  for (let i = 0; i < items.length; i++) {
    if (i % 64 === 0 && performance.now() - start > 8) { yield; start = performance.now(); }
    if (matches(items[i])) found.push(items[i]);
  }
  return found;
}

function* buildGroups(game: GameState, query: string): Generator<void, SearchGroup[]> {
  if (!query) return [];
  const clubs = Object.values(game.clubs)
    .filter((club) => includesQuery([club.name, club.shortName, club.city, club.stadium], query))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map<SearchResult>((club) => {
      const competition = game.competitions[club.competitionId];
      return {
        id: club.id,
        label: club.name,
        to: `/clubs/${club.id}`,
        kind: 'club',
        meta: [club.city, competition?.shortName || competition?.name].filter(Boolean).join(' · '),
      };
    });

  const matchingPlayers = yield* collectMatches(Object.values(game.players), player => !player.retired && includesQuery([player.displayName, player.fullName], query));
  const players = sortedPage(matchingPlayers, (a, b) => compareNames(a.displayName, b.displayName), 1, GROUP_LIMIT)
    .map<SearchResult>((player) => ({
      id: player.id,
      label: player.displayName,
      to: `/players/${player.id}`,
      kind: 'player',
      meta: player.clubId ? getClubDisplay(game, player.clubId).name : 'Free agent',
      countryId: player.nationalityId,
    }));

  const matchingStaff = yield* collectMatches(Object.values(game.staff), member => !member.retired && includesQuery([member.displayName, member.fullName], query));
  const staff = sortedPage(matchingStaff, (a, b) => compareNames(a.displayName, b.displayName), 1, GROUP_LIMIT)
    .map<SearchResult>((member) => ({
      id: member.id,
      label: member.displayName,
      to: `/staff/${member.id}`,
      kind: 'staff',
      meta: `${member.role === 'head_coach' ? 'Head coach' : 'Assistant coach'} · ${
        member.clubId ? getClubDisplay(game, member.clubId).name : 'Free agent'
      }`,
      countryId: member.nationalityId,
    }));

  const referees = Object.values(game.referees)
    .filter((referee) => includesQuery([referee.displayName, referee.fullName], query))
    .sort((a, b) => a.displayName.localeCompare(b.displayName))
    .map<SearchResult>((referee) => ({
      id: referee.id,
      label: referee.displayName,
      to: `/referees/${referee.id}`,
      kind: 'referee',
      meta: 'Referee',
      countryId: referee.nationalityId,
    }));

  const competitions = Object.values(game.competitions)
    .filter((competition) => includesQuery([competition.name, competition.shortName], query))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map<SearchResult>((competition) => ({
      id: competition.id,
      label: competition.name,
      to: `/competitions/${competition.id}`,
      kind: 'competition',
      meta:
        competition.type === 'continental'
          ? 'Continental'
          : `Tier ${competition.tier ?? '—'} · ${
            competition.countryId ? getCountryDisplay(game, competition.countryId).name : 'International'
          }`,
    }));

  return [
    { key: 'clubs', title: 'Clubs', total: clubs.length, results: clubs.slice(0, GROUP_LIMIT) },
    { key: 'players', title: 'Players', total: matchingPlayers.length, results: players },
    { key: 'staff', title: 'Staff', total: matchingStaff.length, results: staff },
    { key: 'referees', title: 'Referees', total: referees.length, results: referees.slice(0, GROUP_LIMIT) },
    {
      key: 'competitions',
      title: 'Competitions',
      total: competitions.length,
      results: competitions.slice(0, GROUP_LIMIT),
    },
  ].filter((group) => group.total > 0);
}

function ResultIcon({ game, result }: { game: GameState; result: SearchResult }) {
  if (result.kind === 'club') {
    return <ClubLogo club={getClubDisplay(game, result.id)} size={24} />;
  }
  if (result.kind === 'competition') {
    const competition = game.competitions[result.id];
    return competition ? <CompetitionLogo competition={competition} size={24} /> : null;
  }
  if (result.countryId) {
    return <Flag country={getCountryDisplay(game, result.countryId)} width={20} />;
  }
  return null;
}

export function SearchPage() {
  const game = useCareerStore((state) => state.career);
  const [params] = useSearchParams();
  const rawQuery = (params.get('q') ?? '').trim();
  const query = normalizeText(useDebouncedValue(rawQuery, 200));
  const createQuery = useMemo(() => function* () { return game ? yield* buildGroups(game, query) : EMPTY_GROUPS; }, [game, query]);
  const { result: groups, pending } = useCooperativeQuery(createQuery, EMPTY_GROUPS);

  if (!game) return null;

  const season = game.seasons.find((candidate) => candidate.id === game.currentSeasonId);
  const totalResults = groups.reduce((total, group) => total + group.total, 0);

  return (
    <div className="space-y-6" aria-busy={pending}>
      <PageHeader
        title="Search"
        description={
          rawQuery
            ? `Results for “${rawQuery}” across the ${formatSeasonLabel(season?.year ?? new Date().getFullYear())} database.`
            : 'Search clubs, players, staff, referees, and competitions.'
        }
      />

      {!rawQuery ? (
        <EmptyState
          title="Search the database"
          description="Try a player name such as “Nico”, a club such as “Arsenal”, or a competition such as “Serie A”."
        />
      ) : pending ? (
        <p role="status" className="text-sm text-[var(--muted)]">Searching database…</p>
      ) : groups.length === 0 ? (
        <EmptyState
          title={`No results for “${rawQuery}”.`}
          description="Try a different spelling, a shorter name, or search by club or competition."
        />
      ) : (
        <>
          <p className="text-xs text-[var(--muted)]">
            {totalResults.toLocaleString('en-GB')} {totalResults === 1 ? 'result' : 'results'} across{' '}
            {groups.length} {groups.length === 1 ? 'group' : 'groups'}
          </p>
          <div className="space-y-5">
            {groups.map((group) => (
              <Card
                key={group.key}
                title={group.title}
                actions={
                  group.total > group.results.length ? (
                    <span className="text-xs text-[var(--muted)]">
                      Showing {group.results.length} of {group.total}
                    </span>
                  ) : (
                    <span className="text-xs text-[var(--muted)]">{group.total}</span>
                  )
                }
              >
                <ul className="divide-y divide-[var(--border)]/60">
                  {group.results.map((result) => (
                    <li key={result.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                      <ResultIcon game={game} result={result} />
                      <div className="min-w-0 flex-1">
                        <Link
                          to={result.to}
                          className="truncate text-sm font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
                        >
                          {result.label}
                        </Link>
                        {result.meta ? (
                          <p className="truncate text-xs text-[var(--muted)]">{result.meta}</p>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
