import { memo, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Trophy from 'lucide-react/icons/trophy';
import X from 'lucide-react/icons/x';
import {
  ClubLogo,
  Flag,
  OvrBadge,
  PlayerAvailabilityBadges,
  PositionBadge,
  hasPlayerAvailabilityIssue,
} from '../../components/domain';
import {
  Badge,
  Button,
  Card,
  Combobox,
  DataTable,
  Input,
  PageHeader,
  Pagination,
  Select,
} from '../../components/ui';
import type { DataTableColumn } from '../../components/ui';
import { formatMoney, getAge } from '../../domain/format';
import { getOverallRating } from '../../domain/ratings';
import { currentSeason } from '../../domain/selectors';
import type { GameState, Player, Position } from '../../domain/types';
import { normalizeText } from '../../lib/normalize';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import { sortedPage } from '../../lib/sortedPage';
import { useCooperativeQuery } from '../../lib/useCooperativeQuery';
import { useCareerStore } from '../../store/careerStore';
import { getClubDisplay, getCountryDisplay } from '../display';
import { getPlayerInternationalTotals, getPlayerNationalHonors, getPlayerNationalTeamIds } from '../queries';
import { getAgeInSeason, getSeasonStartDate } from '../season';

const PAGE_SIZE = 50;
const compareNames = new Intl.Collator().compare;
const EMPTY_RESULT = { rows: [] as Player[], total: 0 };
const POSITIONS: Position[] = ['GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST'];

const POSITION_LABELS: Record<Position, string> = {
  GK: 'GK - Goalkeeper',
  CB: 'CB - Centre-Back',
  LB: 'LB - Left-Back',
  RB: 'RB - Right-Back',
  DM: 'DM - Defensive Midfield',
  CM: 'CM - Central Midfield',
  AM: 'AM - Attacking Midfield',
  LW: 'LW - Left Wing',
  RW: 'RW - Right Wing',
  ST: 'ST - Striker',
};

const POSITION_SEARCH_TEXT: Record<Position, string> = {
  GK: 'gk gk - goalkeeper',
  CB: 'cb cb - centre-back',
  LB: 'lb lb - left-back',
  RB: 'rb rb - right-back',
  DM: 'dm dm - defensive midfield',
  CM: 'cm cm - central midfield',
  AM: 'am am - attacking midfield',
  LW: 'lw lw - left wing',
  RW: 'rw rw - right wing',
  ST: 'st st - striker',
};

type PlayerSort = 'name' | 'overall' | 'value' | 'age';

export function PlayersPage() {
  const game = useCareerStore((state) => state.career);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 250);
  const [competitionId, setCompetitionId] = useState('all');
  const [clubId, setClubId] = useState('all');
  const [nationalTeamId, setNationalTeamId] = useState('all');
  const [position, setPosition] = useState('all');
  const [nationalityId, setNationalityId] = useState('all');
  const [ageMin, setAgeMin] = useState('');
  const [ageMax, setAgeMax] = useState('');
  const [minValue, setMinValue] = useState('');
  const [includeRetired, setIncludeRetired] = useState(false);
  const [sort, setSort] = useState<PlayerSort>('overall');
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
  const nationalTeams = useMemo(
    () => Object.values(game?.nationalTeams ?? {})
      .filter((team) => team.active)
      .sort((a, b) => {
        const nameA = game ? getClubDisplay(game, a.id).name : a.id;
        const nameB = game ? getClubDisplay(game, b.id).name : b.id;
        return nameA.localeCompare(nameB);
      }),
    [game],
  );

  const competitionOptions = useMemo(
    () =>
      competitions.map((competition) => {
        const country = competition.countryId ? game?.countries[competition.countryId] : null;
        return {
          value: competition.id,
          label: competition.name,
          sublabel: country?.name,
          icon: country ? <Flag country={country} width={20} /> : undefined,
          keywords: [competition.shortName, country?.name ?? ''].filter(Boolean),
        };
      }),
    [competitions, game?.countries],
  );

  const clubOptions = useMemo(
    () =>
      clubs.map((club) => {
        const comp = club.competitionId ? game?.competitions[club.competitionId] : null;
        return {
          value: club.id,
          label: club.name,
          sublabel: comp?.name,
          icon: <ClubLogo club={club} size={18} />,
          keywords: [club.shortName, club.city].filter(Boolean),
        };
      }),
    [clubs, game?.competitions],
  );

  const positionOptions = useMemo(
    () =>
      POSITIONS.map((pos) => ({
        value: pos,
        label: POSITION_LABELS[pos],
        icon: <PositionBadge position={pos} />,
        keywords: [pos, POSITION_LABELS[pos]],
      })),
    [],
  );

  const nationalityOptions = useMemo(
    () =>
      countries.map((country) => ({
        value: country.id,
        label: country.name,
        sublabel: country.code,
        icon: <Flag country={country} width={20} />,
        keywords: [country.code, country.name],
      })),
    [countries],
  );

  const nationalTeamOptions = useMemo(
    () =>
      nationalTeams.map((team) => {
        const country = game ? getCountryDisplay(game, team.countryId) : null;
        const display = game ? getClubDisplay(game, team.id) : { name: team.id, shortName: team.id };
        return {
          value: team.id,
          label: display.name,
          sublabel: team.tier === 'u20' ? 'U20' : country?.code,
          icon: country ? <Flag country={country} width={20} /> : undefined,
          keywords: [display.shortName, country?.name ?? '', team.tier].filter(Boolean),
        };
      }),
    [nationalTeams, game],
  );

  const createQuery = useMemo(() => function* () {
    if (!game || !season) return EMPTY_RESULT;
    const candidates = Object.values(game.players);
    if (candidates.length > 1000) yield;
    const query = normalizeText(debouncedSearch.trim());
    const queryTokens = query ? query.split(/\s+/).filter(Boolean) : [];
    const minAge = ageMin.trim() === '' ? null : Number(ageMin);
    const maxAge = ageMax.trim() === '' ? null : Number(ageMax);
    const minimumValue = minValue.trim() === '' ? null : Number(minValue);
    const onDate = getSeasonStartDate(season);
    const clubNames = queryTokens.length ? new Map(Object.values(game.clubs).map(c => [c.id, normalizeText(c.name)])) : null;
    const countryNames = queryTokens.length ? new Map(Object.values(game.countries).map(c => [c.id, normalizeText(c.name)])) : null;
    const competitionNames = queryTokens.length ? new Map(Object.values(game.competitions).map(c => [c.id, normalizeText(c.name)])) : null;
    const teamNames = queryTokens.length ? new Map(Object.keys(game.nationalTeams ?? {}).map(id => [id, normalizeText(getClubDisplay(game, id).name)])) : null;
    const needNtIndex = nationalTeamId !== 'all' || queryTokens.length > 0;
    const ntLookup = needNtIndex ? (id: string) => getPlayerNationalTeamIds(game, id) : null;

    const filtered: Player[] = [];
    let sliceStart = performance.now();
    for (let i = 0; i < candidates.length; i++) {
      if (i % 64 === 0 && performance.now() - sliceStart > 8) { yield; sliceStart = performance.now(); }
      const player = candidates[i];
      if (!includeRetired && player.retired) continue;
      if (clubId !== 'all' && player.clubId !== clubId) continue;
      if (nationalTeamId !== 'all' && !ntLookup!(player.id).includes(nationalTeamId)) {
        continue;
      }
      if (competitionId !== 'all') {
        const club = player.clubId ? game.clubs[player.clubId] : null;
        if (!club || club.competitionId !== competitionId) continue;
      }
      if (position !== 'all' && player.position !== position) continue;
      if (nationalityId !== 'all' && player.nationalityId !== nationalityId) continue;

      if (minAge !== null || maxAge !== null) {
        const age = getAge(player.birthDate, onDate);
        if (minAge !== null && Number.isFinite(minAge) && age < minAge) continue;
        if (maxAge !== null && Number.isFinite(maxAge) && age > maxAge) continue;
      }
      if (minimumValue !== null && Number.isFinite(minimumValue) && player.value < minimumValue) continue;

      if (queryTokens.length > 0) {
        const club = player.clubId ? game.clubs[player.clubId] : null;
        const comp = club?.competitionId ? game.competitions[club.competitionId] : null;
        const ntIds = ntLookup!(player.id);
        let ntNames = '';
        if (ntIds.length === 1) {
          ntNames = teamNames?.get(ntIds[0]) ?? '';
        } else if (ntIds.length > 1) {
          ntNames = ntIds.map((ntId) => teamNames?.get(ntId) ?? '').join(' ');
        }
        const haystack = `${normalizeText(player.displayName)} ${normalizeText(player.fullName)} ${club ? clubNames?.get(club.id) ?? '' : ''} ${countryNames?.get(player.nationalityId) ?? ''} ${ntNames} ${comp ? competitionNames?.get(comp.id) ?? '' : ''} ${POSITION_SEARCH_TEXT[player.position]}`;
        let matched = true;
        for (let t = 0; t < queryTokens.length; t += 1) {
          if (!haystack.includes(queryTokens[t])) { matched = false; break; }
        }
        if (!matched) continue;
      }

      filtered.push(player);
    }

    const sortable: Array<{ player: Player; value: number }> = [];
    for (let i = 0; i < filtered.length; i++) {
      if (i % 64 === 0 && performance.now() - sliceStart > 8) { yield; sliceStart = performance.now(); }
      const player = filtered[i];
      sortable.push({ player,
        value: sort === 'overall' ? getOverallRating(player) : sort === 'age' ? getAge(player.birthDate, onDate) : player.value,
      });
    }
    const rows = sortedPage(sortable, (left, right) => {
      const a = left.player;
      const b = right.player;
      if (sort === 'overall') return right.value - left.value || compareNames(a.displayName, b.displayName);
      if (sort === 'value') return b.value - a.value || compareNames(a.displayName, b.displayName);
      if (sort === 'age') {
        return left.value - right.value
          || compareNames(a.displayName, b.displayName);
      }
      return compareNames(a.displayName, b.displayName) || a.id.localeCompare(b.id);
    }, page, PAGE_SIZE).map(row => row.player);
    return { rows, total: filtered.length };
  }, [
    ageMax, ageMin, clubId, competitionId, debouncedSearch, game, includeRetired,
    minValue, nationalTeamId, nationalityId, position, season, sort, page,
  ]);
  const { result, pending } = useCooperativeQuery(createQuery, EMPTY_RESULT);

  const activeFilters = useMemo(() => {
    const list: Array<{ label: string; onRemove: () => void }> = [];
    if (search.trim()) {
      list.push({ label: `Search: "${search.trim()}"`, onRemove: () => { setSearch(''); setPage(1); } });
    }
    if (competitionId !== 'all') {
      const comp = game?.competitions[competitionId];
      list.push({
        label: `Competition: ${comp?.name ?? competitionId}`,
        onRemove: () => { setCompetitionId('all'); setClubId('all'); setPage(1); },
      });
    }
    if (clubId !== 'all') {
      const c = game?.clubs[clubId];
      list.push({
        label: `Club: ${c?.name ?? clubId}`,
        onRemove: () => { setClubId('all'); setPage(1); },
      });
    }
    if (nationalTeamId !== 'all') {
      const ntDisplay = game ? getClubDisplay(game, nationalTeamId) : null;
      list.push({
        label: `National team: ${ntDisplay?.name ?? nationalTeamId}`,
        onRemove: () => { setNationalTeamId('all'); setPage(1); },
      });
    }
    if (position !== 'all') {
      list.push({
        label: `Position: ${position}`,
        onRemove: () => { setPosition('all'); setPage(1); },
      });
    }
    if (nationalityId !== 'all') {
      const cntry = game?.countries[nationalityId];
      list.push({
        label: `Nationality: ${cntry?.name ?? nationalityId}`,
        onRemove: () => { setNationalityId('all'); setPage(1); },
      });
    }
    if (ageMin.trim()) {
      list.push({ label: `Min age: ${ageMin}`, onRemove: () => { setAgeMin(''); setPage(1); } });
    }
    if (ageMax.trim()) {
      list.push({ label: `Max age: ${ageMax}`, onRemove: () => { setAgeMax(''); setPage(1); } });
    }
    if (minValue.trim()) {
      list.push({ label: `Min value: £${Number(minValue).toLocaleString('en-GB')}`, onRemove: () => { setMinValue(''); setPage(1); } });
    }
    if (includeRetired) {
      list.push({ label: 'Include retired', onRemove: () => { setIncludeRetired(false); setPage(1); } });
    }
    return list;
  }, [search, competitionId, clubId, nationalTeamId, position, nationalityId, ageMin, ageMax, minValue, includeRetired, game]);
  const activeCount = useMemo(() => {
    if (!game) return 0;
    let count = 0;
    for (const id in game.players) {
      if (!game.players[id].retired) count += 1;
    }
    return count;
  }, [game]);

  if (!game || !season) return null;

  const pageCount = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pageRows = result.rows;

  function changePage(nextPage: number) {
    setPage(nextPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function resetFilters() {
    setSearch('');
    setCompetitionId('all');
    setClubId('all');
    setNationalTeamId('all');
    setPosition('all');
    setNationalityId('all');
    setAgeMin('');
    setAgeMax('');
    setMinValue('');
    setIncludeRetired(false);
    setSort('overall');
    setPage(1);
  }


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
            placeholder="Name, club, competition, nation, or pos..."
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
              setClubId('all');
              setPage(1);
            }}
          />
          <Combobox
            label="Club"
            value={clubId}
            allOptionLabel="All clubs"
            placeholder="Search club..."
            options={clubOptions}
            onChange={(val) => {
              setClubId(val);
              setPage(1);
            }}
          />
          <Combobox
            label="Position"
            value={position}
            allOptionLabel="All positions"
            placeholder="Search position..."
            options={positionOptions}
            onChange={(val) => {
              setPosition(val);
              setPage(1);
            }}
          />
          <Combobox
            label="Nationality"
            value={nationalityId}
            allOptionLabel="All nationalities"
            placeholder="Search nationality..."
            options={nationalityOptions}
            onChange={(val) => {
              setNationalityId(val);
              setPage(1);
            }}
          />
          <Combobox
            label="National team"
            value={nationalTeamId}
            allOptionLabel="All national teams"
            placeholder="Search national team..."
            options={nationalTeamOptions}
            onChange={(val) => {
              setNationalTeamId(val);
              setPage(1);
            }}
          />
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
            <option value="overall">Overall (high → low)</option>
            <option value="value">Value</option>
            <option value="age">Age</option>
            <option value="name">Name</option>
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
              onClick={resetFilters}
              className="ml-1 text-xs text-[var(--accent)] hover:underline focus:outline-none cursor-pointer"
            >
              Clear all
            </button>
          </div>
        )}
        <p className="mt-4 text-xs text-[var(--muted)]">
          Showing {pageRows.length} of {result.total} matching players
        </p>
      </Card>

      <div aria-busy={pending}>
      {pending ? <p role="status" className="mb-2 text-sm text-[var(--muted)]">Updating players…</p> : null}
      <PlayerTable game={game} season={season} rows={pageRows} loading={pending && !pageRows.length} />
      </div>

      <Pagination
        label="Players pagination"
        page={safePage}
        pageCount={pageCount}
        onPageChange={changePage}
      />
    </div>
  );
}

const PlayerTable = memo(function PlayerTable({ game, season, rows, loading }: {
  game: GameState;
  season: NonNullable<ReturnType<typeof currentSeason>>;
  rows: Player[];
  loading: boolean;
}) {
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
      header: 'OVR',
      align: 'right',
      render: (player) => <OvrBadge value={getOverallRating(player)} size="sm" />,
    },
    {
      key: 'intl',
      header: 'Intl',
      align: 'right',
      render: (player) => {
        const { internationalCaps: caps, internationalGoals: goals, u20Caps, u20Goals } = getPlayerInternationalTotals(game, player.id);
        const honors = getPlayerNationalHonors(game, player.id);

        if (caps === 0 && u20Caps === 0 && honors.length === 0) {
          return <span className="text-[var(--muted)]">—</span>;
        }

        const statLabel =
          caps > 0 && u20Caps > 0
            ? `${caps} (${goals}) · U20 ${u20Caps} (${u20Goals})`
            : caps > 0
              ? `${caps} (${goals})`
              : u20Caps > 0
                ? `U20 ${u20Caps} (${u20Goals})`
                : '0 (0)';
        const honorLabel = `${honors.length} international ${honors.length === 1 ? 'honor' : 'honors'}`;

        return (
          <span className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap tabular-nums">
            <span className="text-[var(--text)]">{statLabel}</span>
            {honors.length > 0 ? (
              <span
                aria-label={honorLabel}
                title={honors.map((h) => `${h.competitionName} ${h.year}`).join(', ')}
                className="inline-flex items-center gap-0.5 rounded-full border border-amber-500/35 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300"
              >
                <Trophy className="h-3 w-3" aria-hidden="true" />
                {honors.length}
              </span>
            ) : null}
          </span>
        );
      },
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
      render: (player) => {
        if (player.retired) {
          return <Badge tone="neutral">Retired</Badge>;
        }
        if (hasPlayerAvailabilityIssue(player, 'all')) {
          return <PlayerAvailabilityBadges player={player} scope="all" compact />;
        }
        return <Badge tone="success">Active</Badge>;
      },
    },
  ];

  return (
    <DataTable
      caption="Players"
      columns={columns}
      rows={rows}
      getRowKey={(player) => player.id}
      emptyMessage={loading ? 'Loading players…' : 'No players match these filters.'}
    />
  );
});
