import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Trophy from 'lucide-react/icons/trophy';
import X from 'lucide-react/icons/x';
import { ClubLogo, Flag, OvrBadge } from '../../components/domain';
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
import { formatMoney } from '../../domain/format';
import { getStaffOverallRating } from '../../domain/ratings';
import { currentSeason, getActiveNationalTeamId } from '../../domain/selectors';
import type { Staff } from '../../domain/types';
import { normalizeText } from '../../lib/normalize';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import { useCareerStore } from '../../store/careerStore';
import { getClubDisplay, getCountryDisplay } from '../display';
import { getStaffNationalHonors, getStaffNationalTeamIds } from '../queries';
import { getAgeInSeason } from '../season';

const PAGE_SIZE = 50;
const compareStaffNames = new Intl.Collator().compare;

function roleLabel(role: 'head_coach' | 'assistant'): string {
  return role === 'head_coach' ? 'Head coach' : 'Assistant';
}

export function StaffPage() {
  const game = useCareerStore((state) => state.career);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 200);
  const [clubId, setClubId] = useState('all');
  const [nationalTeamId, setNationalTeamId] = useState('all');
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
      list.push({ label: `Search: "${search.trim()}"`, onRemove: () => { setSearch(''); setPage(1); } });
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
    if (role !== 'all') {
      list.push({
        label: `Role: ${role === 'head_coach' ? 'Head coach' : 'Assistant'}`,
        onRemove: () => { setRole('all'); setPage(1); },
      });
    }
    if (nationalityId !== 'all') {
      const cntry = game?.countries[nationalityId];
      list.push({
        label: `Nationality: ${cntry?.name ?? nationalityId}`,
        onRemove: () => { setNationalityId('all'); setPage(1); },
      });
    }
    return list;
  }, [search, clubId, nationalTeamId, role, nationalityId, game]);

  const activeStaffSorted = useMemo<Staff[]>(() => {
    if (!game) return [];
    const active: Array<{ member: Staff; rating: number }> = [];
    for (const id in game.staff) {
      const member = game.staff[id];
      if (!member.retired) {
        active.push({ member, rating: getStaffOverallRating(member) });
      }
    }
    active.sort(
      (a, b) =>
        b.rating - a.rating
        || compareStaffNames(a.member.displayName, b.member.displayName)
        || (a.member.id < b.member.id ? -1 : a.member.id > b.member.id ? 1 : 0),
    );
    return active.map((item) => item.member);
  }, [game]);

  const rows = useMemo<Staff[]>(() => {
    if (!game) return [];
    const query = normalizeText(debouncedSearch.trim());
    const queryTokens = query ? query.split(/\s+/).filter(Boolean) : [];

    if (
      clubId === 'all'
      && nationalTeamId === 'all'
      && role === 'all'
      && nationalityId === 'all'
      && queryTokens.length === 0
    ) {
      return activeStaffSorted;
    }

    return activeStaffSorted.filter((member) => {
      if (clubId !== 'all' && member.clubId !== clubId) return false;
      if (nationalTeamId !== 'all' && !getStaffNationalTeamIds(game, member.id).includes(nationalTeamId)) {
        return false;
      }
      if (role !== 'all' && member.role !== role) return false;
      if (nationalityId !== 'all' && member.nationalityId !== nationalityId) return false;
      if (queryTokens.length > 0) {
        const club = member.clubId ? game.clubs[member.clubId] : null;
        const country = member.nationalityId ? game.countries[member.nationalityId] : null;
        const ntNames = getStaffNationalTeamIds(game, member.id)
          .map((ntId) => normalizeText(getClubDisplay(game, ntId).name))
          .join(' ');
        const haystack = `${normalizeText(member.displayName)} ${normalizeText(member.fullName)} ${club ? normalizeText(club.name) : ''} ${ntNames} ${country ? normalizeText(country.name) : ''} ${roleLabel(member.role).toLowerCase()}`;
        if (!queryTokens.every((token) => haystack.includes(token))) return false;
      }
      return true;
    });
  }, [activeStaffSorted, clubId, debouncedSearch, game, nationalTeamId, nationalityId, role]);

  if (!game || !season) return null;

  const totalActive = activeStaffSorted.length;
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
      header: 'Team',
      render: (member) => {
        const activeNtId = getActiveNationalTeamId(game, member);
        if (activeNtId) {
          const nt = game.nationalTeams?.[activeNtId];
          const ntDisplay = getClubDisplay(game, activeNtId);
          const ntCountry = nt ? getCountryDisplay(game, nt.countryId) : null;
          return (
            <Link
              to={`/national-teams/${activeNtId}`}
              className="inline-flex items-center gap-2 whitespace-nowrap text-[var(--muted)] transition-colors hover:text-[var(--accent)]"
            >
              {ntCountry ? <Flag country={ntCountry} width={20} /> : null}
              <span>{ntDisplay.name}</span>
            </Link>
          );
        }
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
      key: 'honors',
      header: 'Honors',
      align: 'right',
      render: (member) => {
        const honors = getStaffNationalHonors(game, member.id);
        if (honors.length === 0) return <span className="text-[var(--muted)]">—</span>;
        const honorLabel = `${honors.length} international ${honors.length === 1 ? 'honor' : 'honors'}`;
        return (
          <span
            aria-label={honorLabel}
            title={honors.map((h) => `${h.competitionName} ${h.year}`).join(', ')}
            className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-xs font-semibold tabular-nums text-amber-300"
          >
            <Trophy className="h-3 w-3" aria-hidden="true" />
            {honors.length}
          </span>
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
      key: 'overall',
      header: 'OVR',
      align: 'right',
      render: (member) => <OvrBadge value={getStaffOverallRating(member)} size="sm" />,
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
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          <Input
            label="Search staff"
            type="search"
            value={search}
            placeholder="Name, club, national team, or role"
            onChange={(event) => {
              setSearch(event.target.value);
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
                setClubId('all');
                setNationalTeamId('all');
                setRole('all');
                setNationalityId('all');
                setPage(1);
              }}
              className="ml-1 text-xs text-[var(--accent)] hover:underline focus:outline-none cursor-pointer"
            >
              Clear all
            </button>
          </div>
        )}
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
