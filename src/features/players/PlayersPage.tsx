import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClubLogo, Flag, PositionBadge } from '../../components/domain';
import {
  Badge,
  Button,
  Card,
  DataTable,
  Input,
  PageHeader,
  Pagination,
  Select,
} from '../../components/ui';
import type { DataTableColumn } from '../../components/ui';
import { formatMoney } from '../../domain/format';
import { getOverallRating } from '../../domain/ratings';
import { currentSeason } from '../../domain/selectors';
import type { Player, Position } from '../../domain/types';
import { normalizeText } from '../../lib/normalize';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import { useCareerStore } from '../../store/careerStore';
import { getClubDisplay, getCountryDisplay } from '../display';
import { getAgeInSeason } from '../season';

const PAGE_SIZE = 50;
const POSITIONS: Position[] = ['GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST'];

type PlayerSort = 'name' | 'overall' | 'value' | 'age';

export function PlayersPage() {
  const game = useCareerStore((state) => state.career);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 250);
  const [competitionId, setCompetitionId] = useState('all');
  const [clubId, setClubId] = useState('all');
  const [position, setPosition] = useState('all');
  const [nationalityId, setNationalityId] = useState('all');
  const [ageMin, setAgeMin] = useState('');
  const [ageMax, setAgeMax] = useState('');
  const [minValue, setMinValue] = useState('');
  const [includeRetired, setIncludeRetired] = useState(false);
  const [sort, setSort] = useState<PlayerSort>('name');
  const [page, setPage] = useState(1);

  const season = useMemo(() => (game ? currentSeason(game) : null), [game]);
  const competitions = useMemo(
    () => Object.values(game?.competitions ?? {})
      .filter((competition) => competition.type === 'league')
      .sort((a, b) => a.name.localeCompare(b.name)),
    [game?.competitions],
  );
  const clubs = useMemo(
    () => Object.values(game?.clubs ?? {})
      .filter((club) => competitionId === 'all' || club.competitionId === competitionId)
      .sort((a, b) => a.name.localeCompare(b.name)),
    [game?.clubs, competitionId],
  );
  const countries = useMemo(
    () => Object.values(game?.countries ?? {}).sort((a, b) => a.name.localeCompare(b.name)),
    [game?.countries],
  );

  const rows = useMemo<Player[]>(() => {
    if (!game || !season) return [];
    const query = normalizeText(debouncedSearch.trim());
    const minAge = ageMin.trim() === '' ? null : Number(ageMin);
    const maxAge = ageMax.trim() === '' ? null : Number(ageMax);
    const minimumValue = minValue.trim() === '' ? null : Number(minValue);

    const filtered = Object.values(game.players).filter((player) => {
      if (!includeRetired && player.retired) return false;
      if (clubId !== 'all' && player.clubId !== clubId) return false;
      if (competitionId !== 'all') {
        const club = player.clubId ? game.clubs[player.clubId] : null;
        if (!club || club.competitionId !== competitionId) return false;
      }
      if (position !== 'all' && player.position !== position) return false;
      if (nationalityId !== 'all' && player.nationalityId !== nationalityId) return false;

      const age = getAgeInSeason(player.birthDate, season);
      if (minAge !== null && Number.isFinite(minAge) && age < minAge) return false;
      if (maxAge !== null && Number.isFinite(maxAge) && age > maxAge) return false;
      if (minimumValue !== null && Number.isFinite(minimumValue) && player.value < minimumValue) return false;

      if (query.length > 0) {
        const haystack = `${normalizeText(player.displayName)} ${normalizeText(player.fullName)}`;
        if (!haystack.includes(query)) return false;
      }

      return true;
    });

    return filtered.sort((a, b) => {
      if (sort === 'overall') return getOverallRating(b) - getOverallRating(a) || a.displayName.localeCompare(b.displayName);
      if (sort === 'value') return b.value - a.value || a.displayName.localeCompare(b.displayName);
      if (sort === 'age') {
        return getAgeInSeason(a.birthDate, season) - getAgeInSeason(b.birthDate, season)
          || a.displayName.localeCompare(b.displayName);
      }
      return a.displayName.localeCompare(b.displayName) || a.id.localeCompare(b.id);
    });
  }, [
    ageMax, ageMin, clubId, competitionId, debouncedSearch, game, includeRetired,
    minValue, nationalityId, position, season, sort,
  ]);

  if (!game || !season) return null;

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pageRows = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const activeCount = Object.values(game.players).filter((player) => !player.retired).length;

  function changePage(nextPage: number) {
    setPage(nextPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function resetFilters() {
    setSearch('');
    setCompetitionId('all');
    setClubId('all');
    setPosition('all');
    setNationalityId('all');
    setAgeMin('');
    setAgeMax('');
    setMinValue('');
    setIncludeRetired(false);
    setSort('name');
    setPage(1);
  }

  const columns: Array<DataTableColumn<Player>> = [
    {
      key: 'player',
      header: 'Player',
      render: (player) => {
        const country = getCountryDisplay(game, player.nationalityId);
        return (
          <Link
            to={`/players/${player.id}`}
            className="inline-flex items-center gap-2 font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
          >
            <Flag country={country} width={20} />
            <span className="whitespace-nowrap">{player.displayName}</span>
          </Link>
        );
      },
    },
    {
      key: 'club',
      header: 'Club',
      render: (player) => {
        if (!player.clubId) return <span className="text-[var(--muted)]">Free agent</span>;
        const club = getClubDisplay(game, player.clubId);
        return (
          <Link
            to={`/clubs/${player.clubId}`}
            className="inline-flex items-center gap-2 text-[var(--muted)] transition-colors hover:text-[var(--accent)]"
          >
            <ClubLogo club={club} size={20} />
            <span className="whitespace-nowrap">{club.name}</span>
          </Link>
        );
      },
    },
    {
      key: 'position',
      header: 'Pos',
      render: (player) => <PositionBadge position={player.position} />,
    },
    {
      key: 'age',
      header: 'Age',
      align: 'right',
      render: (player) => getAgeInSeason(player.birthDate, season),
    },
    {
      key: 'nationality',
      header: 'Nat',
      render: (player) => {
        const country = getCountryDisplay(game, player.nationalityId);
        return (
          <span className="inline-flex items-center gap-2 whitespace-nowrap text-[var(--muted)]">
            <Flag country={country} width={20} />
            {country.name}
          </span>
        );
      },
    },
    {
      key: 'overall',
      header: 'Overall',
      align: 'right',
      render: (player) => <span className="font-semibold text-[var(--text)]">{getOverallRating(player)}</span>,
    },
    {
      key: 'value',
      header: 'Value',
      align: 'right',
      render: (player) => formatMoney(player.value),
    },
    {
      key: 'contract',
      header: 'Contract',
      align: 'right',
      render: (player) => player.contractUntilSeason,
    },
    {
      key: 'status',
      header: 'Status',
      render: (player) => (
        <Badge tone={player.retired ? 'neutral' : 'success'}>
          {player.retired ? 'Retired' : 'Active'}
        </Badge>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Players"
        description={`${activeCount.toLocaleString('en-GB')} players. Search by known or full name, then narrow by club, position, nationality, age, or value.`}
      />

      <Card>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Input
            label="Search players"
            type="search"
            value={search}
            placeholder="Known or full name"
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
              setClubId('all');
              setPage(1);
            }}
          >
            <option value="all">All competitions</option>
            {competitions.map((competition) => (
              <option key={competition.id} value={competition.id}>{competition.name}</option>
            ))}
          </Select>
          <Select
            label="Club"
            value={clubId}
            onChange={(event) => {
              setClubId(event.target.value);
              setPage(1);
            }}
          >
            <option value="all">All clubs</option>
            {clubs.map((club) => (
              <option key={club.id} value={club.id}>{club.name}</option>
            ))}
          </Select>
          <Select
            label="Position"
            value={position}
            onChange={(event) => {
              setPosition(event.target.value);
              setPage(1);
            }}
          >
            <option value="all">All positions</option>
            {POSITIONS.map((value) => (
              <option key={value} value={value}>{value}</option>
            ))}
          </Select>
          <Select
            label="Nationality"
            value={nationalityId}
            onChange={(event) => {
              setNationalityId(event.target.value);
              setPage(1);
            }}
          >
            <option value="all">All nationalities</option>
            {countries.map((country) => (
              <option key={country.id} value={country.id}>{country.name}</option>
            ))}
          </Select>
          <Input
            label="Minimum age"
            type="number"
            min={14}
            max={50}
            value={ageMin}
            onChange={(event) => {
              setAgeMin(event.target.value);
              setPage(1);
            }}
          />
          <Input
            label="Maximum age"
            type="number"
            min={14}
            max={50}
            value={ageMax}
            onChange={(event) => {
              setAgeMax(event.target.value);
              setPage(1);
            }}
          />
          <Input
            label="Minimum value"
            type="number"
            min={0}
            step={100_000}
            value={minValue}
            placeholder="£"
            onChange={(event) => {
              setMinValue(event.target.value);
              setPage(1);
            }}
          />
          <Select
            label="Sort by"
            value={sort}
            onChange={(event) => {
              setSort(event.target.value as PlayerSort);
              setPage(1);
            }}
          >
            <option value="name">Name</option>
            <option value="overall">Overall</option>
            <option value="value">Value</option>
            <option value="age">Age</option>
          </Select>
          <div className="flex items-end gap-3">
            <label className="flex h-10 items-center gap-2 text-sm text-[var(--text)]">
              <input
                type="checkbox"
                checked={includeRetired}
                onChange={(event) => {
                  setIncludeRetired(event.target.checked);
                  setPage(1);
                }}
                className="h-4 w-4 rounded border-[var(--border)] bg-[var(--surface-2)] accent-[var(--accent)]"
              />
              Include retired
            </label>
          </div>
          <div className="flex items-end">
            <Button type="button" variant="secondary" onClick={resetFilters}>
              Reset filters
            </Button>
          </div>
        </div>
        <p className="mt-4 text-xs text-[var(--muted)]">
          Showing {pageRows.length} of {rows.length} matching players
        </p>
      </Card>

      <DataTable
        caption="Players"
        columns={columns}
        rows={pageRows}
        getRowKey={(player) => player.id}
        emptyMessage="No players match these filters."
      />

      <Pagination
        label="Players pagination"
        page={safePage}
        pageCount={pageCount}
        onPageChange={changePage}
      />
    </div>
  );
}
