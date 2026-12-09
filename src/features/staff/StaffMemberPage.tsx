import Trophy from 'lucide-react/icons/trophy';
import { Link, useParams } from 'react-router-dom';
import {
  BackButton,
  Badge,
  Card,
  DataTable,
  EmptyState,
  PageHeader,
  ProgressBar,
  StatCard,
  buttonClasses,
} from '../../components/ui';
import type { DataTableColumn } from '../../components/ui';
import { ClubLogo, Flag } from '../../components/domain';
import { cn, formatMoney, formatSeasonLabel } from '../../domain/format';
import { currentSeason, getActiveNationalTeamId, getClubHistorySeasonId } from '../../domain/selectors';
import type { GameState, StaffAttributes, TeamId } from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import { getClubDisplay, getCountryDisplay, getHonorPlacementMeta } from '../display';
import { getStaffNationalHonors } from '../queries';
import { getAgeInSeason } from '../season';

const ATTRIBUTE_ROWS: Array<{ key: keyof StaffAttributes; label: string }> = [
  { key: 'tactics', label: 'Tactics' },
  { key: 'motivation', label: 'Motivation' },
  { key: 'youth', label: 'Youth' },
  { key: 'negotiation', label: 'Negotiation' },
];

function roleLabel(role: 'head_coach' | 'assistant'): string {
  return role === 'head_coach' ? 'Head coach' : 'Assistant';
}

function seasonYear(game: GameState, seasonId: string): number | null {
  const season = game.seasons.find((candidate) => candidate.id === seasonId);
  if (season) return season.year;
  const match = /^season:(\d{4})-\d{2,4}$/.exec(seasonId);
  return match ? Number(match[1]) : null;
}

function seasonLabel(game: GameState, seasonId: string): string {
  const year = seasonYear(game, seasonId);
  return year ? formatSeasonLabel(year) : seasonId;
}

interface StaffHistoryRow {
  seasonId: string;
  teamId: TeamId;
  kind: 'club' | 'national_team';
  role: 'head_coach' | 'assistant';
  isCurrent?: boolean;
}

export function StaffMemberPage() {
  const { staffId } = useParams<{ staffId: string }>();
  const game = useCareerStore((state) => state.career);
  const member = game && staffId ? game.staff[staffId] ?? null : null;

  if (!game) return null;

  if (!member) {
    return (
      <EmptyState
        title="Staff member not found."
        description="This staff member is not part of the loaded career."
        action={<Link to="/staff" className={buttonClasses()}>Back to staff</Link>}
      />
    );
  }

  const season = currentSeason(game);
  const country = getCountryDisplay(game, member.nationalityId);
  const activeClubId = !member.retired ? member.clubId : null;
  const activeNationalTeamId = getActiveNationalTeamId(game, member);
  const club = activeClubId ? getClubDisplay(game, activeClubId) : null;
  const nationalTeam = activeNationalTeamId ? game.nationalTeams?.[activeNationalTeamId] ?? null : null;
  const nationalTeamDisplay = activeNationalTeamId ? getClubDisplay(game, activeNationalTeamId) : null;
  const nationalHonors = getStaffNationalHonors(game, member.id);

  const clubSeasonId = getClubHistorySeasonId(season);
  const rawHistory: StaffHistoryRow[] = [
    ...member.clubHistory.map((row): StaffHistoryRow => ({
      seasonId: row.seasonId,
      teamId: row.clubId,
      kind: 'club',
      role: row.role,
      isCurrent: row.seasonId === clubSeasonId && row.clubId === activeClubId && row.role === member.role,
    })),
    ...(member.nationalTeamHistory ?? []).map((row): StaffHistoryRow => ({
      seasonId: row.seasonId,
      teamId: row.nationalTeamId,
      kind: 'national_team',
      role: row.role,
      isCurrent: row.seasonId === clubSeasonId && row.nationalTeamId === activeNationalTeamId && row.role === member.role,
    })),
  ];

  if (activeClubId && !rawHistory.some(row => row.kind === 'club' && row.seasonId === clubSeasonId && row.teamId === activeClubId && row.role === member.role)) {
    rawHistory.push({ seasonId: clubSeasonId, teamId: activeClubId, kind: 'club', role: member.role, isCurrent: true });
  }

  if (
    activeNationalTeamId
    && !rawHistory.some((row) => row.kind === 'national_team' && row.seasonId === clubSeasonId && row.teamId === activeNationalTeamId && row.role === member.role)
  ) {
    rawHistory.push({
      seasonId: clubSeasonId,
      teamId: activeNationalTeamId,
      kind: 'national_team',
      role: member.role,
      isCurrent: true,
    });
  }

  const history = rawHistory.sort((a, b) => {
    const aYear = seasonYear(game, a.seasonId) ?? 0;
    const bYear = seasonYear(game, b.seasonId) ?? 0;
    return bYear - aYear
      || b.seasonId.localeCompare(a.seasonId)
      || (a.kind === b.kind ? 0 : a.kind === 'national_team' ? -1 : 1)
      || a.teamId.localeCompare(b.teamId);
  });

  const historyColumns: Array<DataTableColumn<StaffHistoryRow>> = [
    {
      key: 'season',
      header: 'Season',
      render: (row) => (
        <span className="inline-flex items-center gap-1.5">
          <span>{seasonLabel(game, row.seasonId)}</span>
          {row.isCurrent ? <Badge tone="info">Current</Badge> : null}
        </span>
      ),
    },
    {
      key: 'team',
      header: 'Team',
      render: (row) => {
        if (row.kind === 'national_team') {
          const nt = game.nationalTeams?.[row.teamId];
          const ntDisplay = getClubDisplay(game, row.teamId);
          const ntCountry = nt ? getCountryDisplay(game, nt.countryId) : null;
          return (
            <Link
              to={`/national-teams/${row.teamId}`}
              className="inline-flex items-center gap-2 text-[var(--text)] transition-colors hover:text-[var(--accent)]"
            >
              {ntCountry ? <Flag country={ntCountry} width={20} /> : null}
              <span className="whitespace-nowrap">{ntDisplay.name}</span>
              <Badge tone="neutral">National team</Badge>
            </Link>
          );
        }
        const rowClub = getClubDisplay(game, row.teamId);
        return (
          <Link
            to={`/clubs/${row.teamId}`}
            className="inline-flex items-center gap-2 text-[var(--text)] transition-colors hover:text-[var(--accent)]"
          >
            <ClubLogo club={rowClub} size={20} />
            <span className="whitespace-nowrap">{rowClub.name}</span>
          </Link>
        );
      },
    },
    { key: 'role', header: 'Role', render: (row) => roleLabel(row.role) },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <div className="mt-1 flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)]">
          <Flag country={country} width={40} />
        </div>
        <PageHeader
          className="min-w-0 flex-1"
          eyebrow={roleLabel(member.role)}
          title={member.displayName}
          description={
            <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>age {getAgeInSeason(member.birthDate, season)}</span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span className="inline-flex items-center gap-1.5">
                <Flag country={country} width={20} />
                {country.name}
              </span>
              {member.retired ? <Badge tone="neutral">Retired</Badge> : null}
              {!member.retired && !activeClubId && !activeNationalTeamId ? <Badge tone="warning">Free agent</Badge> : null}
              {club && activeClubId ? (
                <>
                  <span aria-hidden="true" className="hidden sm:inline">·</span>
                  <Link
                    to={`/clubs/${activeClubId}`}
                    className="inline-flex items-center gap-1.5 font-medium text-[var(--accent)] transition-colors hover:text-[var(--accent-strong)]"
                  >
                    <ClubLogo club={club} size={18} />
                    {club.name}
                  </Link>
                </>
              ) : null}
              {nationalTeam && nationalTeamDisplay ? (
                <>
                  <span aria-hidden="true" className="hidden sm:inline">·</span>
                  <Link
                    to={`/national-teams/${nationalTeam.id}`}
                    className="inline-flex items-center gap-1.5 font-medium text-[var(--accent)] transition-colors hover:text-[var(--accent-strong)]"
                  >
                    <Flag country={getCountryDisplay(game, nationalTeam.countryId)} width={20} />
                    {nationalTeamDisplay.name}
                  </Link>
                </>
              ) : null}
            </span>
          }
          actions={
            <BackButton fallbackTo="/staff" fallbackLabel="Back to staff" />
          }
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Role" value={roleLabel(member.role)} detail="Current position" />
        <StatCard label="Salary" value={formatMoney(member.salary)} detail="Weekly wage" />
        <StatCard label="Contract" value={member.contractUntilSeason} detail="Until end of season" />
        <StatCard label="Preferred formation" value={member.preferredFormation} detail={`${member.style} style`} />
      </div>

      <Card title="Attributes">
        <div className="grid gap-4 sm:grid-cols-2">
          {ATTRIBUTE_ROWS.map(({ key, label }) => (
            <div key={key}>
              <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
                <span className="font-medium text-[var(--text)]">{label}</span>
                <span className="tabular-nums text-[var(--muted)]">{member.attributes[key]}</span>
              </div>
              <ProgressBar
                label={`${label}: ${member.attributes[key]}`}
                value={member.attributes[key]}
                max={100}
              />
            </div>
          ))}
        </div>
      </Card>

      {nationalHonors.length > 0 ? (
        <Card title="International honors">
          <ul className="divide-y divide-[var(--border)]/60">
            {nationalHonors.map((honor, idx) => {
              const meta = getHonorPlacementMeta(honor.placement);
              const nt = game.nationalTeams?.[honor.nationalTeamId];
              const ntDisplay = getClubDisplay(game, honor.nationalTeamId);
              const ntCountry = nt ? getCountryDisplay(game, nt.countryId) : null;
              return (
                <li
                  key={`${honor.nationalTeamId}-${honor.competitionId}-${honor.year}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm first:pt-0 last:pb-0"
                >
                  <span className="inline-flex flex-wrap items-center gap-2 text-[var(--text)]">
                    <Trophy className={cn('h-4 w-4 shrink-0', meta.iconClass)} aria-hidden="true" />
                    <span className="font-medium">{honor.competitionName}</span>
                    <span className="text-xs tabular-nums text-[var(--muted)]">({honor.year})</span>
                    <Link
                      to={`/national-teams/${honor.nationalTeamId}`}
                      className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)] transition-colors hover:text-[var(--accent)]"
                    >
                      {ntCountry ? <Flag country={ntCountry} width={20} /> : null}
                      <span>{ntDisplay.name}</span>
                    </Link>
                  </span>
                  <span
                    className={cn(
                      'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold',
                      meta.pillClass,
                    )}
                  >
                    {meta.label}
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      <Card title="History">
        <DataTable
          caption={`${member.displayName} staff history`}
          columns={historyColumns}
          rows={history}
          getRowKey={(row) => `${row.seasonId}-${row.kind}-${row.teamId}-${row.role}`}
          emptyMessage="No staff history recorded."
        />
      </Card>
    </div>
  );
}
