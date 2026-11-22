import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import {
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
import { formatMoney, formatSeasonLabel } from '../../domain/format';
import { currentSeason } from '../../domain/selectors';
import type { GameState, StaffAttributes, StaffClubHistory } from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import { getClubDisplay, getCountryDisplay } from '../display';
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
  const club = member.clubId ? getClubDisplay(game, member.clubId) : null;
  const nationalTeam = member.nationalTeamId ? game.nationalTeams?.[member.nationalTeamId] ?? null : null;
  const nationalTeamDisplay = member.nationalTeamId ? getClubDisplay(game, member.nationalTeamId) : null;
  const history: Array<StaffClubHistory & { isCurrent?: boolean }> = [...member.clubHistory]
    .sort((a, b) => {
      const aYear = seasonYear(game, a.seasonId) ?? 0;
      const bYear = seasonYear(game, b.seasonId) ?? 0;
      return bYear - aYear || b.seasonId.localeCompare(a.seasonId);
    })
    .map((row) => ({
      ...row,
      isCurrent: row.seasonId === season.id && row.clubId === member.clubId,
    }));

  const historyColumns: Array<DataTableColumn<StaffClubHistory & { isCurrent?: boolean }>> = [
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
      key: 'club',
      header: 'Club',
      render: (row) => {
        const rowClub = getClubDisplay(game, row.clubId);
        return (
          <Link
            to={`/clubs/${row.clubId}`}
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
              {!member.retired && !member.clubId && !member.nationalTeamId ? <Badge tone="warning">Free agent</Badge> : null}
              {club && member.clubId ? (
                <>
                  <span aria-hidden="true" className="hidden sm:inline">·</span>
                  <Link
                    to={`/clubs/${member.clubId}`}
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
            <Link to="/staff" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to staff
            </Link>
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

      <Card title="History">
        <DataTable
          caption={`${member.displayName} staff history`}
          columns={historyColumns}
          rows={history}
          getRowKey={(row) => `${row.seasonId}-${row.clubId}-${row.role}`}
          emptyMessage="No staff history recorded."
        />
      </Card>
    </div>
  );
}
