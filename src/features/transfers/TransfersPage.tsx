import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import X from 'lucide-react/icons/x';
import { ClubLogo, Flag } from '../../components/domain';
import {
  Card, Combobox, DataTable, EmptyState, Input, PageHeader, Pagination, Select, StatCard,
} from '../../components/ui';
import type { DataTableColumn } from '../../components/ui';
import { formatMoney, formatSeasonLabel } from '../../domain/format';
import { currentSeason } from '../../domain/selectors';
import type { GameState, Season, Transfer, TransferType, TransferWindow } from '../../domain/types';
import { normalizeText } from '../../lib/normalize';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import { useCareerStore } from '../../store/careerStore';
import { getClubDisplay, getCountryDisplay } from '../display';
import { getTransferWindowStatus } from '../queries';
import { getFeaturedTransfers, getTransferClubName, getTransferPerson } from './transferDisplay';

const PAGE_SIZE = 100;
const WINDOW_LABELS: Record<TransferWindow, string> = {
  midseason: 'Mid-season',
  offseason: 'Off-season',
};
const TYPE_LABELS: Record<TransferType, string> = {
  player: 'Player',
  staff: 'Staff',
  loan: 'Loan',
};

interface TransferRow {
  transfer: Transfer;
  season: Season;
}

function ClubCell({ game, clubId }: { game: GameState; clubId: Transfer['fromClubId'] }) {
  if (!clubId) return <span className="whitespace-nowrap text-[var(--muted)]">Free agent</span>;
  const club = getClubDisplay(game, clubId);
  return (
    <Link
      to={`/clubs/${clubId}`}
      className="inline-flex items-center gap-2 whitespace-nowrap text-[var(--muted)] transition-colors hover:text-[var(--accent)]"
    >
      <ClubLogo club={club} size={20} />
      <span>{club.name}</span>
    </Link>
  );
}

function TeamCell({
  game, transfer, side,
}: {
  game: GameState;
  transfer: Transfer;
  side: 'from' | 'to';
}) {
  const nationalTeamId = side === 'from'
    ? transfer.fromNationalTeamId
    : transfer.toNationalTeamId;
  if (nationalTeamId) {
    const team = game.nationalTeams?.[nationalTeamId];
    const country = team ? getCountryDisplay(game, team.countryId) : null;
    return (
      <Link
        to={`/national-teams/${nationalTeamId}`}
        className="inline-flex items-center gap-2 whitespace-nowrap text-[var(--muted)] transition-colors hover:text-[var(--accent)]"
      >
        {country ? <Flag country={country} width={20} /> : null}
        <span>{country?.name ?? nationalTeamId}</span>
      </Link>
    );
  }
  return <ClubCell game={game} clubId={side === 'from' ? transfer.fromClubId : transfer.toClubId} />;
}

export function TransfersPage() {
  const game = useCareerStore((state) => state.career);
  const [seasonId, setSeasonId] = useState('all');
  const [windowFilter, setWindowFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [clubId, setClubId] = useState('all');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 200);
  const [page, setPage] = useState(1);

  const seasons = useMemo(
    () => [...(game?.seasons ?? [])].sort((a, b) => b.year - a.year || a.id.localeCompare(b.id)),
    [game?.seasons],
  );
  const sortedTransfersBySeason = useMemo(() => {
    const map = new Map<string, Transfer[]>();
    for (const season of seasons) {
      const sorted = [...season.transfers].sort((a, b) => (
        // Off-season weeks 1–8 follow mid-season weeks 18–21.
        Number(b.window === 'offseason') - Number(a.window === 'offseason')
        || b.week - a.week
        || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
      ));
      map.set(season.id, sorted);
    }
    return map;
  }, [seasons]);
  const clubs = useMemo(
    () => Object.values(game?.clubs ?? {}).sort((a, b) => a.name.localeCompare(b.name)),
    [game?.clubs],
  );

  const clubOptions = useMemo(
    () =>
      clubs.map((c) => {
        const comp = c.competitionId ? game?.competitions[c.competitionId] : null;
        return {
          value: c.id,
          label: c.name,
          sublabel: comp?.name,
          icon: <ClubLogo club={c} size={18} />,
          keywords: [c.shortName, c.city].filter(Boolean),
        };
      }),
    [clubs, game?.competitions],
  );

  const activeFilters = useMemo(() => {
    const list: Array<{ label: string; onRemove: () => void }> = [];
    if (search.trim()) {
      list.push({ label: `Search: "${search.trim()}"`, onRemove: () => { setSearch(''); resetPage(); } });
    }
    if (seasonId !== 'all') {
      const s = seasons.find((c) => c.id === seasonId);
      list.push({
        label: `Season: ${s ? formatSeasonLabel(s.year) : seasonId}`,
        onRemove: () => { setSeasonId('all'); resetPage(); },
      });
    }
    if (windowFilter !== 'all') {
      list.push({
        label: `Window: ${WINDOW_LABELS[windowFilter as TransferWindow]}`,
        onRemove: () => { setWindowFilter('all'); resetPage(); },
      });
    }
    if (typeFilter !== 'all') {
      list.push({
        label: `Type: ${TYPE_LABELS[typeFilter as TransferType]}`,
        onRemove: () => { setTypeFilter('all'); resetPage(); },
      });
    }
    if (clubId !== 'all') {
      const c = game?.clubs[clubId];
      list.push({
        label: `Club: ${c?.name ?? clubId}`,
        onRemove: () => { setClubId('all'); resetPage(); },
      });
    }
    return list;
  }, [search, seasonId, windowFilter, typeFilter, clubId, seasons, game]);
  const rows = useMemo<TransferRow[]>(() => {
    if (!game) return [];
    const query = normalizeText(debouncedSearch);
    const result: TransferRow[] = [];

    for (const season of seasons) {
      if (seasonId !== 'all' && season.id !== seasonId) continue;
      const list = sortedTransfersBySeason.get(season.id) ?? season.transfers;
      for (let i = 0; i < list.length; i += 1) {
        const transfer = list[i];
        if (windowFilter !== 'all' && transfer.window !== windowFilter) continue;
        if (typeFilter !== 'all' && transfer.type !== typeFilter) continue;
        if (clubId !== 'all' && transfer.fromClubId !== clubId && transfer.toClubId !== clubId) {
          continue;
        }
        if (query.length > 0) {
          const person = getTransferPerson(game, transfer);
          const fromClub = getTransferClubName(game, transfer.fromClubId);
          const toClub = getTransferClubName(game, transfer.toClubId);
          let ntNames = '';
          if (transfer.fromNationalTeamId || transfer.toNationalTeamId) {
            const fromNt = transfer.fromNationalTeamId ? game.nationalTeams?.[transfer.fromNationalTeamId] : undefined;
            const toNt = transfer.toNationalTeamId ? game.nationalTeams?.[transfer.toNationalTeamId] : undefined;
            ntNames = `${fromNt ? getCountryDisplay(game, fromNt.countryId).name : ''} ${toNt ? getCountryDisplay(game, toNt.countryId).name : ''}`;
          }
          if (!normalizeText(`${person.name} ${fromClub} ${toClub} ${ntNames}`).includes(query)) {
            continue;
          }
        }
        result.push({ transfer, season });
      }
    }

    return result;
  }, [clubId, debouncedSearch, game, seasonId, seasons, sortedTransfersBySeason, typeFilter, windowFilter]);

  const featuredTransfers = useMemo(
    () => (game ? getFeaturedTransfers(game, rows.map((row) => row.transfer)) : []),
    [game, rows],
  );

  const totals = useMemo(() => {
    if (!game) return { totalFees: 0, playerTransfers: 0, loanCount: 0, transferCount: 0 };
    let totalFees = 0;
    let playerTransfers = 0;
    let loanCount = 0;
    let transferCount = 0;
    for (const candidate of game.seasons) {
      for (const transfer of candidate.transfers) {
        transferCount += 1;
        totalFees += transfer.fee;
        if (transfer.type === 'player') playerTransfers += 1;
        if (transfer.type === 'loan') loanCount += 1;
      }
    }
    return { totalFees, playerTransfers, loanCount, transferCount };
  }, [game]);

  if (!game) return null;

  const season = currentSeason(game);
  const windowStatus = getTransferWindowStatus(season);
  const { totalFees, playerTransfers, loanCount, transferCount } = totals;

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pageRows = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const groups = new Map<string, { season: Season; rows: Transfer[] }>();
  for (const row of pageRows) {
    const group = groups.get(row.season.id);
    if (group) group.rows.push(row.transfer);
    else groups.set(row.season.id, { season: row.season, rows: [row.transfer] });
  }

  function resetPage() {
    setPage(1);
  }

  const columns: Array<DataTableColumn<Transfer>> = [
    {
      key: 'season',
      header: 'Season',
      render: (transfer) => {
        const rowSeason = game.seasons.find((candidate) => candidate.id === transfer.seasonId);
        return rowSeason ? formatSeasonLabel(rowSeason.year) : transfer.seasonId;
      },
    },
    { key: 'week', header: 'Week', align: 'right', render: (transfer) => transfer.week },
    {
      key: 'window',
      header: 'Window',
      render: (transfer) => (
        <span className="whitespace-nowrap">{WINDOW_LABELS[transfer.window]}</span>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      render: (transfer) => TYPE_LABELS[transfer.type],
    },
    {
      key: 'person',
      header: 'Person',
      render: (transfer) => {
        const person = getTransferPerson(game, transfer);
        const country = person.nationalityId ? getCountryDisplay(game, person.nationalityId) : null;
        return person.profile ? (
          <Link
            to={person.profile}
            className="inline-flex items-center gap-2 whitespace-nowrap font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
          >
            {country ? <Flag country={country} width={20} /> : null}
            <span>{person.name}</span>
          </Link>
        ) : (
          <span className="inline-flex items-center gap-2 whitespace-nowrap text-[var(--muted)]">
            {country ? <Flag country={country} width={20} /> : null}
            <span>{person.name}</span>
          </span>
        );
      },
    },
    {
      key: 'from',
      header: 'From',
      render: (transfer) => <TeamCell game={game} transfer={transfer} side="from" />,
    },
    {
      key: 'to',
      header: 'To',
      render: (transfer) => <TeamCell game={game} transfer={transfer} side="to" />,
    },
    {
      key: 'fee',
      header: 'Fee',
      align: 'right',
      render: (transfer) => (transfer.fee > 0 ? formatMoney(transfer.fee) : 'Free'),
    },
    {
      key: 'loanUntil',
      header: 'Loan until',
      align: 'right',
      render: (transfer) => (transfer.loanUntilSeason === undefined
        ? <span className="text-[var(--muted)]">—</span>
        : formatSeasonLabel(transfer.loanUntilSeason)),
    },
    {
      key: 'salary',
      header: 'Salary',
      align: 'right',
      render: (transfer) => formatMoney(transfer.salary),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transfers"
        description="Every player and staff move, simulated automatically across the career."
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Window"
          value={windowStatus.label}
          detail={
            windowStatus.open
              ? 'Clubs can complete moves this week'
              : 'The mid-season window runs from week 18 to 21'
          }
        />
        <StatCard
          label="Transfers"
          value={transferCount.toLocaleString('en-GB')}
          detail={`${playerTransfers.toLocaleString('en-GB')} player moves · ${loanCount.toLocaleString('en-GB')} loans`}
        />
        <StatCard label="Total fees" value={formatMoney(totalFees)} detail="Across all seasons" />
        <StatCard
          label="Current season"
          value={formatSeasonLabel(season.year)}
          detail={`Week ${season.currentWeek}`}
        />
      </div>

      <Card>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          <Input
            label="Search transfers"
            type="search"
            value={search}
            placeholder="Person or club"
            onChange={(event) => {
              setSearch(event.target.value);
              resetPage();
            }}
          />
          <Select
            label="Season"
            value={seasonId}
            onChange={(event) => {
              setSeasonId(event.target.value);
              resetPage();
            }}
          >
            <option value="all">All seasons</option>
            {seasons.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {formatSeasonLabel(candidate.year)}
              </option>
            ))}
          </Select>
          <Select
            label="Window"
            value={windowFilter}
            onChange={(event) => {
              setWindowFilter(event.target.value);
              resetPage();
            }}
          >
            <option value="all">All windows</option>
            <option value="midseason">Mid-season</option>
            <option value="offseason">Off-season</option>
          </Select>
          <Select
            label="Type"
            value={typeFilter}
            onChange={(event) => {
              setTypeFilter(event.target.value);
              resetPage();
            }}
          >
            <option value="all">All types</option>
            <option value="player">Players</option>
            <option value="staff">Staff</option>
            <option value="loan">Loans</option>
          </Select>
          <Combobox
            label="Club"
            value={clubId}
            allOptionLabel="All clubs"
            placeholder="Search club..."
            options={clubOptions}
            onChange={(val) => {
              setClubId(val);
              resetPage();
            }}
          />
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
                setSeasonId('all');
                setWindowFilter('all');
                setTypeFilter('all');
                setClubId('all');
                resetPage();
              }}
              className="ml-1 text-xs text-[var(--accent)] hover:underline focus:outline-none cursor-pointer"
            >
              Clear all
            </button>
          </div>
        )}
      </Card>

      {featuredTransfers.length > 0 ? (
        <Card title="Featured transfers">
          <DataTable
            caption="Featured transfers list"
            columns={columns}
            rows={featuredTransfers}
            getRowKey={(transfer) => transfer.id}
          />
        </Card>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState
          title="No transfers match these filters."
          description="Try another season, window, type, club, or search term."
        />
      ) : (
        <>
          <p className="text-xs text-[var(--muted)]">
            Showing {pageRows.length} of {rows.length} transfers
          </p>
          <div className="space-y-5">
            {[...groups.values()].map((group) => (
              <section key={group.season.id} className="space-y-2">
                {seasonId === 'all' ? (
                  <h2 className="px-1 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
                    {formatSeasonLabel(group.season.year)}
                  </h2>
                ) : null}
                <DataTable
                  caption={`Transfers for ${formatSeasonLabel(group.season.year)}`}
                  columns={columns}
                  rows={group.rows}
                  getRowKey={(transfer) => transfer.id}
                />
              </section>
            ))}
          </div>
          {pageCount > 1 ? (
            <Pagination
              page={safePage}
              pageCount={pageCount}
              onPageChange={setPage}
              label="Transfer pages"
            />
          ) : null}
        </>
      )}
    </div>
  );
}
