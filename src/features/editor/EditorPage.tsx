import AlertTriangle from 'lucide-react/icons/alert-triangle';
import CheckCircle2 from 'lucide-react/icons/check-circle-2';
import Info from 'lucide-react/icons/info';
import Pencil from 'lucide-react/icons/pencil';
import Plus from 'lucide-react/icons/plus';
import RotateCcw from 'lucide-react/icons/rotate-ccw';
import Trash2 from 'lucide-react/icons/trash-2';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ErrorBanner } from '../../app/layout/ErrorBanner';
import { ClubLogo, CompetitionLogo, Flag } from '../../components/domain';
import {
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Tabs,
  buttonClasses,
} from '../../components/ui';
import type { BadgeTone, DataTableColumn } from '../../components/ui';
import { getClubStrength } from '../../domain/clubs';
import type { Club, ClubStrength, Competition } from '../../domain/types';
import { normalizeText } from '../../lib/normalize';
import {
  createTemplateClub,
  createTemplateLeague,
  deleteTemplateClub,
  deleteTemplateLeague,
  getTemplateReadiness,
  updateTemplateClub,
  updateTemplateLeague,
} from '../../sim/worldTemplate';
import { useCareerStore } from '../../store/careerStore';
import { ClubModal } from './ClubModal';
import type { ClubFormValues } from './ClubModal';
import { DeleteModal } from './DeleteModal';
import type { DeleteTarget } from './DeleteModal';
import { LeagueModal } from './LeagueModal';
import type { LeagueFormValues } from './LeagueModal';

const CLUBS_PAGE_SIZE = 20;

const STRENGTH_TONE: Record<ClubStrength, BadgeTone> = {
  strong: 'success',
  average: 'info',
  weak: 'neutral',
};

const STRENGTH_LABEL: Record<ClubStrength, string> = {
  strong: 'Strong',
  average: 'Average',
  weak: 'Weak',
};

export function EditorPage() {
  const worldTemplate = useCareerStore((state) => state.worldTemplate);
  const hasCustomTemplate = useCareerStore((state) => state.hasCustomTemplate);
  const loadGlobalTemplate = useCareerStore((state) => state.loadGlobalTemplate);
  const applyTemplateEdit = useCareerStore((state) => state.applyTemplateEdit);
  const resetGlobalTemplate = useCareerStore((state) => state.resetGlobalTemplate);

  const [activeTab, setActiveTab] = useState<'leagues' | 'clubs'>('leagues');
  const [search, setSearch] = useState('');
  const [clubPage, setClubPage] = useState(1);
  const [saving, setSaving] = useState(false);

  const [leagueModalOpen, setLeagueModalOpen] = useState(false);
  const [editingLeague, setEditingLeague] = useState<Competition | null>(null);
  const [clubModalOpen, setClubModalOpen] = useState(false);
  const [editingClub, setEditingClub] = useState<Club | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [resetModalOpen, setResetModalOpen] = useState(false);

  useEffect(() => {
    if (!worldTemplate) {
      void loadGlobalTemplate();
    }
  }, [worldTemplate, loadGlobalTemplate]);

  const actionsDisabled = saving;

  const clubCountsByLeague = useMemo(() => {
    const counts = new Map<string, number>();
    if (!worldTemplate) return counts;
    for (const club of Object.values(worldTemplate.clubs)) {
      counts.set(club.competitionId, (counts.get(club.competitionId) ?? 0) + 1);
    }
    return counts;
  }, [worldTemplate]);

  const leagues = useMemo(() => {
    if (!worldTemplate) return [];
    return Object.values(worldTemplate.competitions)
      .filter((c) => c.type === 'league')
      .sort((a, b) => {
        const countryA = a.countryId ? worldTemplate.countries[a.countryId]?.name ?? '' : '';
        const countryB = b.countryId ? worldTemplate.countries[b.countryId]?.name ?? '' : '';
        return (
          countryA.localeCompare(countryB) ||
          (a.tier ?? 99) - (b.tier ?? 99) ||
          a.name.localeCompare(b.name)
        );
      });
  }, [worldTemplate]);

  const clubs = useMemo(() => {
    if (!worldTemplate) return [];
    return Object.values(worldTemplate.clubs).sort((a, b) => a.name.localeCompare(b.name));
  }, [worldTemplate]);

  const normalizedSearch = normalizeText(search.trim());

  const filteredLeagues = useMemo(() => {
    if (!worldTemplate) return [];
    if (!normalizedSearch) return leagues;
    return leagues.filter((league) => {
      const countryName = league.countryId ? worldTemplate.countries[league.countryId]?.name ?? '' : '';
      return (
        normalizeText(league.name).includes(normalizedSearch) ||
        normalizeText(countryName).includes(normalizedSearch)
      );
    });
  }, [worldTemplate, leagues, normalizedSearch]);

  const filteredClubs = useMemo(() => {
    if (!worldTemplate) return [];
    if (!normalizedSearch) return clubs;
    return clubs.filter((club) => {
      const countryName = worldTemplate.countries[club.countryId]?.name ?? '';
      return (
        normalizeText(club.name).includes(normalizedSearch) ||
        normalizeText(countryName).includes(normalizedSearch)
      );
    });
  }, [worldTemplate, clubs, normalizedSearch]);

  const clubPageCount = Math.max(1, Math.ceil(filteredClubs.length / CLUBS_PAGE_SIZE));
  const safeClubPage = Math.min(clubPageCount, Math.max(1, clubPage));
  const pagedClubs = useMemo(() => {
    const start = (safeClubPage - 1) * CLUBS_PAGE_SIZE;
    return filteredClubs.slice(start, start + CLUBS_PAGE_SIZE);
  }, [filteredClubs, safeClubPage]);

  const readinessIssues = useMemo(
    () => (worldTemplate ? getTemplateReadiness(worldTemplate) : []),
    [worldTemplate],
  );

  if (!worldTemplate) {
    return (
      <div className="min-h-screen bg-[var(--bg)] px-4 py-8 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl space-y-4 py-20" aria-busy="true" aria-live="polite">
          <p className="text-sm text-[var(--muted)]">Loading global world database…</p>
          <div className="h-2 w-full animate-pulse rounded-full bg-[var(--surface-2)]" />
          <div className="h-2 w-4/5 animate-pulse rounded-full bg-[var(--surface-2)]" />
        </div>
      </div>
    );
  }

  const handleSaveLeague = async (values: LeagueFormValues) => {
    setSaving(true);
    try {
      const ok = await applyTemplateEdit((draft) => {
        if (editingLeague) {
          updateTemplateLeague(draft, editingLeague.id, {
            name: values.name,
            logo: values.logo,
            tier: values.tier,
            teamCount: values.teamCount,
          });
        } else {
          createTemplateLeague(draft, values);
        }
      });
      if (!ok) {
        throw new Error(useCareerStore.getState().error || 'Failed to save changes');
      }
      setLeagueModalOpen(false);
      setEditingLeague(null);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveClub = async (values: ClubFormValues) => {
    setSaving(true);
    try {
      const ok = await applyTemplateEdit((draft) => {
        if (editingClub) {
          updateTemplateClub(draft, editingClub.id, values);
        } else {
          createTemplateClub(draft, values);
        }
      });
      if (!ok) {
        throw new Error(useCareerStore.getState().error || 'Failed to save changes');
      }
      setClubModalOpen(false);
      setEditingClub(null);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const ok = await applyTemplateEdit((draft) => {
        if (deleteTarget.kind === 'league') {
          deleteTemplateLeague(draft, deleteTarget.league.id);
        } else {
          deleteTemplateClub(draft, deleteTarget.club.id);
        }
      });
      if (ok) {
        setDeleteTarget(null);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmReset = async () => {
    setSaving(true);
    try {
      const ok = await resetGlobalTemplate();
      if (ok) {
        setResetModalOpen(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const leagueColumns: Array<DataTableColumn<Competition>> = [
    {
      key: 'league',
      header: 'League',
      render: (league) => (
        <div className="flex items-center gap-3">
          <CompetitionLogo competition={league} size={28} />
          <div className="min-w-0">
            <p className="truncate font-medium text-[var(--text)]">{league.name}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'country',
      header: 'Country',
      render: (league) => {
        const country = league.countryId ? worldTemplate.countries[league.countryId] : null;
        if (!country) return <span className="text-[var(--muted)]">—</span>;
        return (
          <div className="flex items-center gap-2">
            <Flag country={country} width={20} />
            <span className="text-[var(--text)]">{country.name}</span>
          </div>
        );
      },
    },
    {
      key: 'tier',
      header: 'Division',
      render: (league) => (
        <Badge tone="neutral">{league.tier ? `Tier ${league.tier}` : '—'}</Badge>
      ),
    },
    {
      key: 'clubs',
      header: 'Clubs',
      align: 'right',
      render: (league) => {
        const actual = clubCountsByLeague.get(league.id) ?? 0;
        const target = league.teamCount;
        if (target === 0 && actual === 0) {
          return <Badge tone="warning">Dormant (0)</Badge>;
        }
        if (actual !== target) {
          return <Badge tone="danger">{`${actual} / ${target}`}</Badge>;
        }
        return <span className="tabular-nums text-[var(--text)]">{`${actual} / ${target}`}</span>;
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (league) => (
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={actionsDisabled}
            onClick={() => {
              setEditingLeague(league);
              setLeagueModalOpen(true);
            }}
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            Edit
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={actionsDisabled}
            onClick={() =>
              setDeleteTarget({
                kind: 'league',
                league,
                currentClubCount: clubCountsByLeague.get(league.id) ?? 0,
              })
            }
          >
            <Trash2 className="h-3.5 w-3.5 text-[var(--danger)]" aria-hidden="true" />
            Delete
          </Button>
        </div>
      ),
    },
  ];

  const clubColumns: Array<DataTableColumn<Club>> = [
    {
      key: 'club',
      header: 'Club',
      render: (club) => (
        <div className="flex items-center gap-3">
          <ClubLogo club={club} size={28} />
          <div className="min-w-0">
            <p className="truncate font-medium text-[var(--text)]">{club.name}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'country',
      header: 'Country',
      render: (club) => {
        const country = worldTemplate.countries[club.countryId];
        if (!country) return <span className="text-[var(--muted)]">—</span>;
        return (
          <div className="flex items-center gap-2">
            <Flag country={country} width={20} />
            <span className="text-[var(--text)]">{country.name}</span>
          </div>
        );
      },
    },
    {
      key: 'league',
      header: 'League',
      render: (club) => (
        <span className="text-[var(--text)]">
          {worldTemplate.competitions[club.competitionId]?.name ?? club.competitionId}
        </span>
      ),
    },
    {
      key: 'strength',
      header: 'Strength',
      render: (club) => {
        const s = getClubStrength(club);
        return <Badge tone={STRENGTH_TONE[s]}>{STRENGTH_LABEL[s]}</Badge>;
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (club) => (
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={actionsDisabled}
            onClick={() => {
              setEditingClub(club);
              setClubModalOpen(true);
            }}
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            Edit
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={actionsDisabled}
            onClick={() => setDeleteTarget({ kind: 'club', club })}
          >
            <Trash2 className="h-3.5 w-3.5 text-[var(--danger)]" aria-hidden="true" />
            Delete
          </Button>
        </div>
      ),
    },
  ];

  const leaguesPanel = (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-[var(--muted)]">
          {filteredLeagues.length} {filteredLeagues.length === 1 ? 'league' : 'leagues'}
        </p>
        <Button
          type="button"
          size="sm"
          disabled={actionsDisabled}
          onClick={() => {
            setEditingLeague(null);
            setLeagueModalOpen(true);
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add league
        </Button>
      </div>

      {leagues.length === 0 ? (
        <EmptyState
          title="No leagues yet"
          description="Add a domestic league to start building the global database."
          action={
            <Button
              type="button"
              disabled={actionsDisabled}
              onClick={() => {
                setEditingLeague(null);
                setLeagueModalOpen(true);
              }}
            >
              Add league
            </Button>
          }
        />
      ) : filteredLeagues.length === 0 ? (
        <EmptyState
          title="No matching leagues"
          description={`No leagues matched "${search}".`}
        />
      ) : (
        <DataTable
          caption="Editable global domestic leagues"
          columns={leagueColumns}
          rows={filteredLeagues}
          getRowKey={(league) => league.id}
        />
      )}
    </div>
  );

  const clubsPanel = (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-[var(--muted)]">
          {filteredClubs.length} {filteredClubs.length === 1 ? 'club' : 'clubs'}
        </p>
        <Button
          type="button"
          size="sm"
          disabled={actionsDisabled || leagues.length === 0}
          onClick={() => {
            setEditingClub(null);
            setClubModalOpen(true);
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add club
        </Button>
      </div>

      {clubs.length === 0 ? (
        <EmptyState
          title="No clubs yet"
          description="Add a club to an existing league to populate the global database."
          action={
            leagues.length > 0 ? (
              <Button
                type="button"
                disabled={actionsDisabled}
                onClick={() => {
                  setEditingClub(null);
                  setClubModalOpen(true);
                }}
              >
                Add club
              </Button>
            ) : undefined
          }
        />
      ) : filteredClubs.length === 0 ? (
        <EmptyState
          title="No matching clubs"
          description={`No clubs matched "${search}".`}
        />
      ) : (
        <>
          <DataTable
            caption="Editable global clubs"
            columns={clubColumns}
            rows={pagedClubs}
            getRowKey={(club) => club.id}
          />
          {clubPageCount > 1 ? (
            <Pagination
              page={safeClubPage}
              pageCount={clubPageCount}
              onPageChange={setClubPage}
              label="Clubs pagination"
            />
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--bg)] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <main className="mx-auto w-full max-w-7xl space-y-6">
        <ErrorBanner />

        <PageHeader
          eyebrow={hasCustomTemplate ? 'Global database · Customized' : 'Global database · Default'}
          title="World Editor"
          description="Edit leagues, clubs, strengths, and custom logos shared across all new worlds."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={!hasCustomTemplate || actionsDisabled}
                onClick={() => setResetModalOpen(true)}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset to default
              </Button>
              <Link to="/" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
                Back to welcome
              </Link>
            </div>
          }
        />

        <div className="flex items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--muted)]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
          <p>
            <strong className="font-medium text-[var(--text)]">Applies to all new worlds:</strong>{' '}
            Every change saved here is used immediately from Season 1 when you start a New Game.
            Existing saved worlds keep their own data and history unchanged.
          </p>
        </div>

        <Card title="New-world readiness">
          {readinessIssues.length === 0 ? (
            <div className="flex items-center gap-2 text-sm text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>All leagues and clubs are ready for new worlds.</span>
            </div>
          ) : (
            <ul className="space-y-2 text-sm">
              {readinessIssues.map((issue, idx) => {
                const league = issue.competitionId ? worldTemplate.competitions[issue.competitionId] : undefined;
                const club = issue.clubId ? worldTemplate.clubs[issue.clubId] : undefined;
                return (
                  <li
                    key={`${issue.severity}-${issue.competitionId ?? ''}-${issue.clubId ?? ''}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2"
                  >
                    <div className="flex items-center gap-2">
                      <AlertTriangle
                        className={
                          issue.severity === 'error'
                            ? 'h-4 w-4 shrink-0 text-[var(--danger)]'
                            : 'h-4 w-4 shrink-0 text-amber-400'
                        }
                        aria-hidden="true"
                      />
                      <Badge tone={issue.severity === 'error' ? 'danger' : 'warning'}>
                        {issue.severity === 'error' ? 'Error' : 'Warning'}
                      </Badge>
                      <span className="text-[var(--text)]">{issue.message}</span>
                    </div>
                    {league ? (
                      <button
                        type="button"
                        className="text-xs font-medium text-[var(--accent)] hover:underline"
                        onClick={() => {
                          setActiveTab('leagues');
                          setSearch(league.name);
                        }}
                      >
                        View league
                      </button>
                    ) : club ? (
                      <button
                        type="button"
                        className="text-xs font-medium text-[var(--accent)] hover:underline"
                        onClick={() => {
                          setActiveTab('clubs');
                          setSearch(club.name);
                          setClubPage(1);
                        }}
                      >
                        View club
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card>
          <div className="mb-4">
            <Input
              label="Search"
              type="search"
              value={search}
              placeholder="Filter by league, club, or country..."
              onChange={(e) => {
                setSearch(e.target.value);
                setClubPage(1);
              }}
            />
          </div>

          <Tabs
            value={activeTab}
            onChange={(val) => setActiveTab(val as 'leagues' | 'clubs')}
            ariaLabel="World Editor sections"
            items={[
              { value: 'leagues', label: 'Leagues', panel: leaguesPanel },
              { value: 'clubs', label: 'Clubs', panel: clubsPanel },
            ]}
          />
        </Card>

        <LeagueModal
          open={leagueModalOpen}
          template={worldTemplate}
          league={editingLeague}
          currentClubCount={editingLeague ? clubCountsByLeague.get(editingLeague.id) ?? 0 : 0}
          busy={actionsDisabled}
          onClose={() => {
            setLeagueModalOpen(false);
            setEditingLeague(null);
          }}
          onSave={handleSaveLeague}
        />

        <ClubModal
          open={clubModalOpen}
          template={worldTemplate}
          club={editingClub}
          busy={actionsDisabled}
          onClose={() => {
            setClubModalOpen(false);
            setEditingClub(null);
          }}
          onSave={handleSaveClub}
        />

        <DeleteModal
          open={deleteTarget !== null}
          target={deleteTarget}
          busy={actionsDisabled}
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDelete}
        />

        <Modal
          open={resetModalOpen}
          onClose={() => {
            if (!saving) setResetModalOpen(false);
          }}
          title="Reset global database to default?"
          description="This discards all custom leagues, clubs, logos, and edits in the World Editor."
          footer={
            <>
              <Button
                type="button"
                variant="secondary"
                disabled={saving}
                onClick={() => setResetModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                loading={saving}
                disabled={saving}
                onClick={() => void handleConfirmReset()}
              >
                Reset database
              </Button>
            </>
          }
        >
          <p className="text-sm text-[var(--muted)]">
            Future new worlds will use the built-in default database again. Existing saved worlds will not be affected.
          </p>
        </Modal>
      </main>
    </div>
  );
}
