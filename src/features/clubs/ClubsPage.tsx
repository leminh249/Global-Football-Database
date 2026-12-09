import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import X from 'lucide-react/icons/x';
import { ClubLogo, Flag } from '../../components/domain';
import {
  Card,
  Combobox,
  DataTable,
  Input,
  PageHeader,
  Pagination,
  Select,
} from '../../components/ui';
import type { DataTableColumn } from '../../components/ui';
import { getClubStrength } from '../../domain/clubs';
import { formatSeasonLabel } from '../../domain/format';
import { normalizeText } from '../../lib/normalize';
import type { Club, ClubId, ClubStrength, Country, CountryId } from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import { getSeasonStartDate } from '../season';
import { ClubStrengthBadge } from './ClubStrengthBadge';

const PAGE_SIZE = 50;

interface ClubRow {
  club: Club;
  squadSize: number;
  searchText: string;
}

type ClubSort = 'strength' | 'reputation' | 'name' | 'squad';

const STRENGTH_RANK: Record<ClubStrength, number> = {
  strong: 3,
  average: 2,
  weak: 1,
};

function sortClubs(
  rows: ClubRow[],
  sort: ClubSort,
  countries: Record<CountryId, Country>,
): ClubRow[] {
  return [...rows].sort((a, b) => {
    if (sort === 'strength') {
      const strengthDiff = STRENGTH_RANK[getClubStrength(b.club)] - STRENGTH_RANK[getClubStrength(a.club)];
      if (strengthDiff !== 0) return strengthDiff;
      const repDiff = b.club.reputation - a.club.reputation;
      if (repDiff !== 0) return repDiff;
      const countryDiff = (countries[b.club.countryId]?.strength ?? 0) - (countries[a.club.countryId]?.strength ?? 0);
      if (countryDiff !== 0) return countryDiff;
      return a.club.name.localeCompare(b.club.name);
    }
    if (sort === 'reputation') return b.club.reputation - a.club.reputation || a.club.name.localeCompare(b.club.name);
    if (sort === 'squad') return b.squadSize - a.squadSize || a.club.name.localeCompare(b.club.name);
    return a.club.name.localeCompare(b.club.name);
  });
}

export function ClubsPage() {
  const game = useCareerStore((state) => state.career);
  const [search, setSearch] = useState('');
  const [competitionId, setCompetitionId] = useState('all');
  const [sort, setSort] = useState<ClubSort>('strength');
  const [page, setPage] = useState(1);

  const competitions = useMemo(
    () => Object.values(game?.competitions ?? {})
      .filter((competition) => competition.type === 'league')
      .sort((a, b) => a.name.localeCompare(b.name)),
    [game?.competitions],
  );

  const competitionOptions = useMemo(
    () =>
      competitions.map((comp) => {
        const country = comp.countryId ? game?.countries[comp.countryId] : null;
        return {
          value: comp.id,
          label: comp.name,
          sublabel: country?.name,
          icon: country ? <Flag country={country} width={20} /> : undefined,
          keywords: [comp.shortName, country?.name ?? ''].filter(Boolean),
        };
      }),
    [competitions, game?.countries],
  );

  const rows = useMemo<ClubRow[]>(() => {
    if (!game) return [];
    const squadCounts = new Map<ClubId, number>();
    for (const player of Object.values(game.players)) {
      if (player.retired || !player.clubId) continue;
      squadCounts.set(player.clubId, (squadCounts.get(player.clubId) ?? 0) + 1);
    }
    return Object.values(game.clubs).map((club) => {
      const comp = club.competitionId ? game.competitions[club.competitionId] : null;
      const country = comp?.countryId ? game.countries[comp.countryId] : null;
      return {
        club,
        squadSize: squadCounts.get(club.id) ?? 0,
        searchText: `${normalizeText(club.name)} ${normalizeText(club.shortName)} ${normalizeText(club.city)} ${comp ? normalizeText(comp.name) : ''} ${country ? normalizeText(country.name) : ''}`,
      };
    });
  }, [game]);

  const filtered = useMemo(() => {
    if (!game) return [];
    const query = normalizeText(search.trim());
    const queryTokens = query ? query.split(/\s+/).filter(Boolean) : [];
    const matching = rows.filter(({ club, searchText }) => {
      if (competitionId !== 'all' && club.competitionId !== competitionId) return false;
      if (queryTokens.length === 0) return true;
      return queryTokens.every((token) => searchText.includes(token));
    });
    return sortClubs(matching, sort, game.countries);
  }, [game, rows, search, competitionId, sort]);

  const activeFilters = useMemo(() => {
    const list: Array<{ label: string; onRemove: () => void }> = [];
    if (search.trim()) {
      list.push({ label: `Search: "${search.trim()}"`, onRemove: () => { setSearch(''); setPage(1); } });
    }
    if (competitionId !== 'all') {
      const comp = game?.competitions[competitionId];
      list.push({
        label: `Competition: ${comp?.name ?? competitionId}`,
        onRemove: () => { setCompetitionId('all'); setPage(1); },
      });
    }
    return list;
  }, [search, competitionId, game]);

  if (!game) return null;

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const season = game.seasons.find((candidate) => candidate.id === game.currentSeasonId);
  const seasonStart = season ? getSeasonStartDate(season) : game.createdAt.slice(0, 10);

  const columns: Array<DataTableColumn<ClubRow>> = [
    {
      key: 'club',
      header: 'Club',
      render: ({ club }) => (
        <Link
          to={`/clubs/${club.id}`}
          className="inline-flex items-center gap-2 font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
        >
          <ClubLogo club={club} size={24} />
          <span className="whitespace-nowrap">{club.name}</span>
        </Link>
      ),
    },
    {
      key: 'league',
      header: 'League',
      render: ({ club }) => {
        const competition = game.competitions[club.competitionId];
        return competition ? (
          <Link
            to={`/competitions/${competition.id}`}
            className="whitespace-nowrap text-[var(--muted)] transition-colors hover:text-[var(--accent)]"
          >
            {competition.shortName || competition.name}
          </Link>
        ) : (
          <span className="text-[var(--muted)]">Unknown</span>
        );
      },
    },
    { key: 'city', header: 'City', render: ({ club }) => <span className="whitespace-nowrap">{club.city}</span> },
    {
      key: 'stadium',
      header: 'Stadium',
      render: ({ club }) => <span className="whitespace-nowrap text-[var(--muted)]">{club.stadium}</span>,
    },
    {
      key: 'strength',
      header: 'Strength',
      render: ({ club }) => <ClubStrengthBadge club={club} />,
    },
    {
      key: 'reputation',
      header: 'Reputation',
      align: 'right',
      render: ({ club }) => club.reputation,
    },
    {
      key: 'squad',
      header: 'Squad',
      align: 'right',
      render: ({ squadSize }) => squadSize,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clubs"
        description={`${rows.length} clubs across ${competitions.length} domestic leagues. Season ${season ? formatSeasonLabel(season.year) : seasonStart.slice(0, 4)}.`}
      />

      <Card>
        <div className="grid gap-4 md:grid-cols-3">
          <Input
            label="Search clubs"
            type="search"
            value={search}
            placeholder="Name, league, nation, or city"
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
          <Combobox
            label="Competition"
            value={competitionId}
            allOptionLabel="All competitions"
            placeholder="Search competition..."
            options={competitionOptions}
            onChange={(val) => {
              setCompetitionId(val);
              setPage(1);
            }}
          />
          <Select
            label="Sort by"
            value={sort}
            onChange={(event) => {
              setSort(event.target.value as ClubSort);
              setPage(1);
            }}
          >
            <option value="strength">Strength (strong → weak)</option>
            <option value="reputation">Reputation</option>
            <option value="name">Name</option>
            <option value="squad">Squad size</option>
          </Select>
        </div>

        {activeFilters.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
            <span className="text-xs font-medium text-[var(--muted)]">Active filters:</span>
            {activeFilters.map((filter, i) => (
              <span
                key={i}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 text-xs text-[var(--text)]"
              >
                <span>{filter.label}</span>
                <button
                  type="button"
                  onClick={filter.onRemove}
                  aria-label={`Remove filter: ${filter.label}`}
                  className="rounded p-0.5 text-[var(--muted)] hover:text-[var(--danger)] transition-colors focus:outline-none"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCompetitionId('all');
                setPage(1);
              }}
              className="ml-1 text-xs text-[var(--accent)] hover:underline focus:outline-none cursor-pointer"
            >
              Clear all
            </button>
          </div>
        )}
        <p className="mt-4 text-xs text-[var(--muted)]">
          Showing {pageRows.length} of {filtered.length} clubs
        </p>
      </Card>

      <DataTable
        caption="Clubs"
        columns={columns}
        rows={pageRows}
        getRowKey={({ club }) => club.id}
        emptyMessage="No clubs match these filters."
      />

      <Pagination
        label="Clubs pagination"
        page={safePage}
        pageCount={pageCount}
        onPageChange={setPage}
      />
    </div>
  );
}
