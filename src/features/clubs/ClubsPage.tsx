import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClubLogo } from '../../components/domain';
import {
  Card,
  DataTable,
  Input,
  PageHeader,
  Pagination,
  Select,
} from '../../components/ui';
import type { DataTableColumn } from '../../components/ui';
import { formatSeasonLabel } from '../../domain/format';
import { normalizeText } from '../../lib/normalize';
import type { Club, ClubId } from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import { getSeasonStartDate } from '../season';

const PAGE_SIZE = 50;

interface ClubRow {
  club: Club;
  squadSize: number;
}

type ClubSort = 'name' | 'reputation' | 'squad';

function sortClubs(rows: ClubRow[], sort: ClubSort): ClubRow[] {
  return [...rows].sort((a, b) => {
    if (sort === 'reputation') return b.club.reputation - a.club.reputation || a.club.name.localeCompare(b.club.name);
    if (sort === 'squad') return b.squadSize - a.squadSize || a.club.name.localeCompare(b.club.name);
    return a.club.name.localeCompare(b.club.name);
  });
}

export function ClubsPage() {
  const game = useCareerStore((state) => state.career);
  const [search, setSearch] = useState('');
  const [competitionId, setCompetitionId] = useState('all');
  const [sort, setSort] = useState<ClubSort>('name');
  const [page, setPage] = useState(1);

  const competitions = useMemo(
    () => Object.values(game?.competitions ?? {})
      .filter((competition) => competition.type === 'league')
      .sort((a, b) => a.name.localeCompare(b.name)),
    [game?.competitions],
  );

  const rows = useMemo<ClubRow[]>(() => {
    if (!game) return [];
    const squadCounts = new Map<ClubId, number>();
    for (const player of Object.values(game.players)) {
      if (player.retired || !player.clubId) continue;
      squadCounts.set(player.clubId, (squadCounts.get(player.clubId) ?? 0) + 1);
    }
    return Object.values(game.clubs).map((club) => ({
      club,
      squadSize: squadCounts.get(club.id) ?? 0,
    }));
  }, [game]);

  if (!game) return null;

  const query = normalizeText(search.trim());
  const filtered = sortClubs(
    rows.filter(({ club }) => (
      (competitionId === 'all' || club.competitionId === competitionId)
      && (
        query.length === 0
        || normalizeText(club.name).includes(query)
        || normalizeText(club.shortName).includes(query)
        || normalizeText(club.city).includes(query)
      )
    )),
    sort,
  );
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
            placeholder="Name, short name, or city"
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
          <Select
            label="Competition"
            value={competitionId}
            onChange={(event) => {
              setCompetitionId(event.target.value);
              setPage(1);
            }}
          >
            <option value="all">All competitions</option>
            {competitions.map((competition) => (
              <option key={competition.id} value={competition.id}>
                {competition.name}
              </option>
            ))}
          </Select>
          <Select
            label="Sort by"
            value={sort}
            onChange={(event) => {
              setSort(event.target.value as ClubSort);
              setPage(1);
            }}
          >
            <option value="name">Name</option>
            <option value="reputation">Reputation</option>
            <option value="squad">Squad size</option>
          </Select>
        </div>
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
