import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClubLogo, Flag } from '../../components/domain';
import {
  Card,
  DataTable,
  Input,
  PageHeader,
  Pagination,
  Select,
} from '../../components/ui';
import type { DataTableColumn } from '../../components/ui';
import { formatMoney } from '../../domain/format';
import { currentSeason } from '../../domain/selectors';
import type { Staff } from '../../domain/types';
import { normalizeText } from '../../lib/normalize';
import { useCareerStore } from '../../store/careerStore';
import { getClubDisplay, getCountryDisplay } from '../display';
import { getAgeInSeason } from '../season';

const PAGE_SIZE = 50;

function roleLabel(role: 'head_coach' | 'assistant'): string {
  return role === 'head_coach' ? 'Head coach' : 'Assistant';
}

export function StaffPage() {
  const game = useCareerStore((state) => state.career);
  const [search, setSearch] = useState('');
  const [clubId, setClubId] = useState('all');
  const [role, setRole] = useState('all');
  const [nationalityId, setNationalityId] = useState('all');
  const [page, setPage] = useState(1);

  const season = useMemo(() => (game ? currentSeason(game) : null), [game]);
  const clubs = useMemo(
    () => Object.values(game?.clubs ?? {}).sort((a, b) => a.name.localeCompare(b.name)),
    [game?.clubs],
  );
  const countries = useMemo(
    () => Object.values(game?.countries ?? {}).sort((a, b) => a.name.localeCompare(b.name)),
    [game?.countries],
  );

  const rows = useMemo<Staff[]>(() => {
    if (!game) return [];
    const query = normalizeText(search.trim());

    return Object.values(game.staff)
      .filter((member) => {
        if (member.retired) return false;
        if (clubId !== 'all' && member.clubId !== clubId) return false;
        if (role !== 'all' && member.role !== role) return false;
        if (nationalityId !== 'all' && member.nationalityId !== nationalityId) return false;
        if (query.length > 0) {
          const haystack = `${normalizeText(member.displayName)} ${normalizeText(member.fullName)}`;
          if (!haystack.includes(query)) return false;
        }
        return true;
      })
      .sort((a, b) => a.displayName.localeCompare(b.displayName) || a.id.localeCompare(b.id));
  }, [clubId, game, nationalityId, role, search]);

  if (!game || !season) return null;

  const totalActive = Object.values(game.staff).filter((member) => !member.retired).length;
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pageRows = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const columns: Array<DataTableColumn<Staff>> = [
    {
      key: 'name',
      header: 'Name',
      render: (member) => {
        const country = getCountryDisplay(game, member.nationalityId);
        return (
          <Link
            to={`/staff/${member.id}`}
            className="inline-flex items-center gap-2 font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
          >
            <Flag country={country} width={20} />
            <span className="whitespace-nowrap">{member.displayName}</span>
          </Link>
        );
      },
    },
    {
      key: 'role',
      header: 'Role',
      render: (member) => (
        <span className="whitespace-nowrap">{roleLabel(member.role)}</span>
      ),
    },
    {
      key: 'club',
      header: 'Club',
      render: (member) => {
        if (!member.clubId) return <span className="text-[var(--muted)]">Free agent</span>;
        const club = getClubDisplay(game, member.clubId);
        return (
          <Link
            to={`/clubs/${member.clubId}`}
            className="inline-flex items-center gap-2 whitespace-nowrap text-[var(--muted)] transition-colors hover:text-[var(--accent)]"
          >
            <ClubLogo club={club} size={20} />
            <span>{club.name}</span>
          </Link>
        );
      },
    },
    {
      key: 'nationality',
      header: 'Nationality',
      render: (member) => {
        const country = getCountryDisplay(game, member.nationalityId);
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
      render: (member) => getAgeInSeason(member.birthDate, season),
    },
    {
      key: 'contract',
      header: 'Contract',
      align: 'right',
      render: (member) => member.contractUntilSeason,
    },
    {
      key: 'salary',
      header: 'Salary',
      align: 'right',
      render: (member) => formatMoney(member.salary),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff"
        description={`${totalActive} active coaches. Every club has a fictional head coach and assistant.`}
      />

      <Card>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Input
            label="Search staff"
            type="search"
            value={search}
            placeholder="Known or full name"
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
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
            label="Role"
            value={role}
            onChange={(event) => {
              setRole(event.target.value);
              setPage(1);
            }}
          >
            <option value="all">All roles</option>
            <option value="head_coach">Head coach</option>
            <option value="assistant">Assistant</option>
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
        </div>
        <p className="mt-4 text-xs text-[var(--muted)]">
          Showing {pageRows.length} of {rows.length} matching staff
        </p>
      </Card>

      <DataTable
        caption="Staff"
        columns={columns}
        rows={pageRows}
        getRowKey={(member) => member.id}
        emptyMessage="No staff match these filters."
      />

      <Pagination
        label="Staff pagination"
        page={safePage}
        pageCount={pageCount}
        onPageChange={setPage}
      />
    </div>
  );
}
