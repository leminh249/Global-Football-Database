import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Flag } from '../../components/domain';
import { Card, DataTable, Input, PageHeader, Select } from '../../components/ui';
import type { DataTableColumn } from '../../components/ui';
import { currentSeason } from '../../domain/selectors';
import type { Referee } from '../../domain/types';
import { normalizeText } from '../../lib/normalize';
import { useCareerStore } from '../../store/careerStore';
import { getCountryDisplay } from '../display';
import { getAgeInSeason } from '../season';

type RefereeSort = 'name' | 'matches' | 'cards';

function cardsPerMatch(referee: Referee): number {
  if (referee.matches === 0) return 0;
  return Math.round(((referee.yellowCards + referee.redCards) / referee.matches) * 100) / 100;
}

export function RefereesPage() {
  const game = useCareerStore((state) => state.career);
  const [search, setSearch] = useState('');
  const [nationalityId, setNationalityId] = useState('all');
  const [sort, setSort] = useState<RefereeSort>('name');

  const season = useMemo(() => (game ? currentSeason(game) : null), [game]);
  const countries = useMemo(
    () => Object.values(game?.countries ?? {}).sort((a, b) => a.name.localeCompare(b.name)),
    [game?.countries],
  );

  const rows = useMemo<Referee[]>(() => {
    if (!game) return [];
    const query = normalizeText(search.trim());

    return Object.values(game.referees)
      .filter((referee) => {
        if (nationalityId !== 'all' && referee.nationalityId !== nationalityId) return false;
        if (query.length > 0) {
          const haystack = `${normalizeText(referee.displayName)} ${normalizeText(referee.fullName)}`;
          if (!haystack.includes(query)) return false;
        }
        return true;
      })
      .sort((a, b) => {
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
            placeholder="Known or full name"
            onChange={(event) => setSearch(event.target.value)}
          />
          <Select
            label="Nationality"
            value={nationalityId}
            onChange={(event) => setNationalityId(event.target.value)}
          >
            <option value="all">All nationalities</option>
            {countries.map((country) => (
              <option key={country.id} value={country.id}>{country.name}</option>
            ))}
          </Select>
          <Select
            label="Sort by"
            value={sort}
            onChange={(event) => setSort(event.target.value as RefereeSort)}
          >
            <option value="name">Name</option>
            <option value="matches">Matches</option>
            <option value="cards">Cards per match</option>
          </Select>
        </div>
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
