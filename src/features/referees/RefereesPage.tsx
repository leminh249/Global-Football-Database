import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import X from 'lucide-react/icons/x';
import { Flag, OvrBadge } from '../../components/domain';
import { Card, Combobox, DataTable, Input, PageHeader, Select } from '../../components/ui';
import type { DataTableColumn } from '../../components/ui';
import { getRefereeOverallRating } from '../../domain/ratings';
import { currentSeason } from '../../domain/selectors';
import type { Referee } from '../../domain/types';
import { normalizeText } from '../../lib/normalize';
import { useCareerStore } from '../../store/careerStore';
import { getCountryDisplay } from '../display';
import { getAgeInSeason } from '../season';

type RefereeSort = 'overall' | 'name' | 'matches' | 'cards';

function cardsPerMatch(referee: Referee): number {
  if (referee.matches === 0) return 0;
  return Math.round(((referee.yellowCards + referee.redCards) / referee.matches) * 100) / 100;
}

export function RefereesPage() {
  const game = useCareerStore((state) => state.career);
  const [search, setSearch] = useState('');
  const [nationalityId, setNationalityId] = useState('all');
  const [sort, setSort] = useState<RefereeSort>('overall');

  const season = useMemo(() => (game ? currentSeason(game) : null), [game]);
  const countries = useMemo(
    () => Object.values(game?.countries ?? {}).sort((a, b) => a.name.localeCompare(b.name)),
    [game?.countries],
  );

  const nationalityOptions = useMemo(
    () =>
      countries.map((cntry) => ({
        value: cntry.id,
        label: cntry.name,
        sublabel: cntry.code,
        icon: <Flag country={cntry} width={20} />,
        keywords: [cntry.code, cntry.name],
      })),
    [countries],
  );

  const activeFilters = useMemo(() => {
    const list: Array<{ label: string; onRemove: () => void }> = [];
    if (search.trim()) {
      list.push({ label: `Search: "${search.trim()}"`, onRemove: () => setSearch('') });
    }
    if (nationalityId !== 'all') {
      const cntry = game?.countries[nationalityId];
      list.push({
        label: `Nationality: ${cntry?.name ?? nationalityId}`,
        onRemove: () => setNationalityId('all'),
      });
    }
    return list;
  }, [search, nationalityId, game]);

  const rows = useMemo<Referee[]>(() => {
    if (!game) return [];
    const query = normalizeText(search.trim());
    const queryTokens = query ? query.split(/\s+/).filter(Boolean) : [];

    return Object.values(game.referees)
      .filter((referee) => {
        if (nationalityId !== 'all' && referee.nationalityId !== nationalityId) return false;
        if (queryTokens.length > 0) {
          const country = referee.nationalityId ? game.countries[referee.nationalityId] : null;
          const haystack = `${normalizeText(referee.displayName)} ${normalizeText(referee.fullName)} ${country ? normalizeText(country.name) : ''}`;
          if (!queryTokens.every((token) => haystack.includes(token))) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sort === 'overall') {
          return getRefereeOverallRating(b) - getRefereeOverallRating(a)
            || a.displayName.localeCompare(b.displayName);
        }
        if (sort === 'matches') return b.matches - a.matches || a.displayName.localeCompare(b.displayName);
        if (sort === 'cards') return cardsPerMatch(b) - cardsPerMatch(a) || a.displayName.localeCompare(b.displayName);
        return a.displayName.localeCompare(b.displayName) || a.id.localeCompare(b.id);
      });
  }, [game, nationalityId, search, sort]);

  if (!game || !season) return null;

  const total = Object.values(game.referees).length;
  const columns: Array<DataTableColumn<Referee>> = [
    {
      key: 'name',
      header: 'Referee',
      render: (referee) => {
        const country = getCountryDisplay(game, referee.nationalityId);
        return (
          <Link
            to={`/referees/${referee.id}`}
            className="inline-flex items-center gap-2 font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
          >
            <Flag country={country} width={20} />
            <span className="whitespace-nowrap">{referee.displayName}</span>
          </Link>
        );
      },
    },
    {
      key: 'nationality',
      header: 'Nationality',
      render: (referee) => {
        const country = getCountryDisplay(game, referee.nationalityId);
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
      render: (referee) => <OvrBadge value={getRefereeOverallRating(referee)} size="sm" />,
    },
    {
      key: 'age',
      header: 'Age',
      align: 'right',
      render: (referee) => getAgeInSeason(referee.birthDate, season),
    },
    { key: 'matches', header: 'Matches', align: 'right', render: (referee) => referee.matches },
    { key: 'yellow', header: 'Yellow', align: 'right', render: (referee) => referee.yellowCards },
    { key: 'red', header: 'Red', align: 'right', render: (referee) => referee.redCards },
    { key: 'penalties', header: 'Penalties', align: 'right', render: (referee) => referee.penalties },
    {
      key: 'cards',
      header: 'Cards/match',
      align: 'right',
      render: (referee) => cardsPerMatch(referee).toFixed(2),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Referees"
        description={`${total} officials. Every referee is fictional.`}
      />

      <Card>
        <div className="grid gap-4 md:grid-cols-3">
          <Input
            label="Search referees"
            type="search"
            value={search}
            placeholder="Name or nationality"
            onChange={(event) => setSearch(event.target.value)}
          />
          <Combobox
            label="Nationality"
            value={nationalityId}
            allOptionLabel="All nationalities"
            placeholder="Search nationality..."
            options={nationalityOptions}
            onChange={(val) => setNationalityId(val)}
          />
          <Select
            label="Sort by"
            value={sort}
            onChange={(event) => setSort(event.target.value as RefereeSort)}
          >
            <option value="overall">Overall (high → low)</option>
            <option value="matches">Matches</option>
            <option value="cards">Cards per match</option>
            <option value="name">Name</option>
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
                setNationalityId('all');
              }}
              className="ml-1 text-xs text-[var(--accent)] hover:underline focus:outline-none cursor-pointer"
            >
              Clear all
            </button>
          </div>
        )}
        <p className="mt-4 text-xs text-[var(--muted)]">
          Showing {rows.length} matching referees
        </p>
      </Card>

      <DataTable
        caption="Referees"
        columns={columns}
        rows={rows}
        getRowKey={(referee) => referee.id}
        emptyMessage="No referees match these filters."
      />
    </div>
  );
}
