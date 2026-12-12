import Clock from 'lucide-react/icons/clock';
import Dices from 'lucide-react/icons/dices';
import FolderDown from 'lucide-react/icons/folder-down';
import Loader2 from 'lucide-react/icons/loader-2';
import Plus from 'lucide-react/icons/plus';
import Trash2 from 'lucide-react/icons/trash-2';
import X from 'lucide-react/icons/x';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Input } from '../../components/ui';
import { formatDate, formatSeasonLabel } from '../../domain/format';
import { APP_VERSION } from '../../lib/version';
import { useCareerStore } from '../../store/careerStore';

const ImportWorldModal = lazy(() =>
  import('./ImportWorldModal').then((m) => ({ default: m.ImportWorldModal })),
);

function generateRandomSeed(): string {
  const adjectives = ['golden', 'premier', 'stellar', 'tactical', 'apex', 'legendary', 'classic', 'elite'];
  const nouns = ['cup', 'league', 'dynasty', 'arena', 'glory', 'champion', 'kickoff', 'season'];
  const adj = adjectives[Math.floor(Math.random() * adjectives.length)];
  const noun = nouns[Math.floor(Math.random() * nouns.length)];
  const num = Math.floor(Math.random() * 900) + 100;
  return `${adj}-${noun}-${num}`;
}

export function WelcomePage() {
  const navigate = useNavigate();
  const career = useCareerStore((state) => state.career);
  const status = useCareerStore((state) => state.status);
  const currentWorldName = useCareerStore((state) => state.currentWorldName);
  const currentWorldId = useCareerStore((state) => state.currentWorldId);
  const savedWorlds = useCareerStore((state) => state.savedWorlds);
  const hasCustomTemplate = useCareerStore((state) => state.hasCustomTemplate);
  const initWelcome = useCareerStore((state) => state.initWelcome);
  const createNamedCareer = useCareerStore((state) => state.createNamedCareer);
  const loadNamedCareer = useCareerStore((state) => state.loadNamedCareer);
  const deleteSavedCareer = useCareerStore((state) => state.deleteSavedCareer);

  const [showNewGameModal, setShowNewGameModal] = useState(false);
  const [showLoadModal, setShowLoadModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [worldName, setWorldName] = useState('New World 1');
  const [seed, setSeed] = useState(() => generateRandomSeed());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadingWorldId, setLoadingWorldId] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    void initWelcome();
  }, [initWelcome]);

  const ongoingWorldId = currentWorldId || savedWorlds[0]?.id || null;
  const ongoingWorldName =
    currentWorldName
    || (ongoingWorldId ? savedWorlds.find((w) => w.id === ongoingWorldId)?.name : null)
    || savedWorlds[0]?.name
    || '';
  const hasActiveCareer = Boolean(career || ongoingWorldId);

  const handleOpenNewGame = () => {
    setWorldName(`New World ${savedWorlds.length + 1}`);
    setSeed(generateRandomSeed());
    setCreateError(null);
    setShowNewGameModal(true);
  };

  const handleCreateCareer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!seed.trim()) return;
    setIsSubmitting(true);
    setCreateError(null);
    try {
      const ok = await createNamedCareer(worldName.trim() || 'New World', seed.trim());
      if (!ok) {
        setCreateError(useCareerStore.getState().error || 'Could not create world.');
        return;
      }
      setShowNewGameModal(false);
      navigate('/dashboard');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleContinue = async () => {
    setIsSubmitting(true);
    try {
      if (career) {
        navigate('/dashboard');
        return;
      }
      if (ongoingWorldId) {
        const ok = await loadNamedCareer(ongoingWorldId);
        if (ok) {
          navigate('/dashboard');
        }
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenEditor = () => {
    navigate('/editor');
  };

  const handleLoadWorld = async (id: string) => {
    setLoadingWorldId(id);
    setIsSubmitting(true);
    try {
      const ok = await loadNamedCareer(id);
      if (ok) {
        setShowLoadModal(false);
        navigate('/dashboard');
      }
    } finally {
      setLoadingWorldId(null);
      setIsSubmitting(false);
    }
  };

  const handleDeleteWorld = async (id: string) => {
    if (deletingId) return;
    if (window.confirm('Are you sure you want to delete this world?')) {
      setDeletingId(id);
      try {
        await deleteSavedCareer(id);
      } finally {
        setDeletingId(null);
      }
    }
  };

  return (
    <div className="welcome-page welcome-stadium relative flex min-h-screen select-none flex-col items-center overflow-hidden px-5 py-10 text-[var(--text)]">
      <div className="welcome-panel relative z-10 flex w-full max-w-sm flex-1 flex-col justify-center">
        <header className="welcome-brand text-center">
          <img
            src="/assets/brand/logo-crest-rounded.png"
            alt="Global Football Database logo"
            className="mx-auto h-20 w-20 object-contain"
          />
          <h1 className="mt-5 text-[1.65rem] font-normal tracking-tight">
            Global Football Database
          </h1>
        </header>

        <main className="welcome-actions mt-8 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={handleContinue}
            disabled={!hasActiveCareer || status === 'simulating' || isSubmitting}
            aria-busy={isSubmitting || undefined}
            className="flex items-center gap-3 rounded-md bg-[var(--accent-strong)] px-4 py-3 text-left text-sm text-[var(--bg)] transition-opacity hover:opacity-90 disabled:pointer-events-none disabled:opacity-40"
          >
            {isSubmitting
              ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
              : <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />}
            {isSubmitting ? 'Loading…' : 'Continue'}
          </button>

          <button
            type="button"
            onClick={handleOpenNewGame}
            disabled={status === 'simulating' || isSubmitting}
            className="flex items-center gap-3 rounded-md bg-[var(--accent-strong)] px-4 py-3 text-left text-sm text-[var(--bg)] transition-opacity hover:opacity-90 disabled:pointer-events-none disabled:opacity-40"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            New Game
          </button>

          <button
            type="button"
            onClick={() => setShowLoadModal(true)}
            disabled={status === 'simulating' || isSubmitting}
            className="flex items-center gap-3 rounded-md bg-[var(--accent-strong)] px-4 py-3 text-left text-sm text-[var(--bg)] transition-opacity hover:opacity-90 disabled:pointer-events-none disabled:opacity-40"
          >
            <FolderDown className="h-4 w-4 shrink-0" aria-hidden="true" />
            Load Game
          </button>
        </main>

        <p className="welcome-current mt-4 text-center text-xs text-[var(--muted)]">
          {hasActiveCareer ? (
            <>Current world <span className="text-[var(--text)]">{ongoingWorldName}</span></>
          ) : 'No saved data'}
        </p>

        <div className="welcome-links mt-7 flex flex-wrap justify-center gap-x-4 gap-y-2 border-t border-[var(--border)] pt-5 text-xs">
          <button
            type="button"
            onClick={handleOpenEditor}
            disabled={status === 'simulating' || isSubmitting}
            className="whitespace-nowrap text-left hover:text-[var(--accent)] disabled:pointer-events-none disabled:opacity-40"
          >
            World Editor <span className="text-[var(--muted)]">· {hasCustomTemplate ? 'Customized for new worlds' : 'for new worlds'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowImportModal(true)}
            disabled={status === 'simulating' || isSubmitting}
            className="whitespace-nowrap text-left hover:text-[var(--accent)] disabled:pointer-events-none disabled:opacity-40"
          >
            Import World <span className="text-[var(--muted)]">· .json.gz or .json backup</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/data#cloud-sync')}
            className="whitespace-nowrap text-left hover:text-[var(--accent)]"
          >
            Cloud sync <span className="text-[var(--muted)]">· optional account</span>
          </button>
        </div>

        <footer className="welcome-foot mt-7 text-center text-[11px] text-[var(--muted)]">
          Local-first single-player career · v{APP_VERSION}
        </footer>
      </div>

      {/* Modal: Import world */}
      {showImportModal && (
        <Suspense fallback={null}>
          <ImportWorldModal onClose={() => setShowImportModal(false)} />
        </Suspense>
      )}

      {/* Modal: New Game */}
      {showNewGameModal && (
        <div className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="modal-panel w-full max-w-md rounded-2xl border border-emerald-500/30 bg-[#092214] p-6 text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-emerald-500/20 pb-3">
              <h2 className="text-lg font-bold text-emerald-100">Create new world</h2>
              <button
                type="button"
                onClick={() => setShowNewGameModal(false)}
                className="rounded-lg p-1 text-emerald-300 hover:bg-emerald-800/40"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateCareer} className="mt-4 space-y-4">
              <div>
                <Input
                  label="World name"
                  value={worldName}
                  placeholder="Example: Premier League Glory, World 1..."
                  onChange={(e) => setWorldName(e.target.value)}
                  required
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="seed-input" className="block text-sm font-medium text-emerald-200">
                    World seed
                  </label>
                  <button
                    type="button"
                    onClick={() => setSeed(generateRandomSeed())}
                    className="inline-flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300"
                  >
                    <Dices className="h-3.5 w-3.5" />
                    Randomize
                  </button>
                </div>
                <input
                  id="seed-input"
                  type="text"
                  value={seed}
                  onChange={(e) => setSeed(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-emerald-500/30 bg-emerald-950/70 px-3 text-sm text-emerald-100 placeholder-emerald-600 focus:border-emerald-400 focus:outline-none"
                  required
                />
                <p className="mt-1 text-[11px] text-emerald-300/60">
                  {hasCustomTemplate
                    ? 'This world will start with your edited Global World Editor database.'
                    : 'The seed determines player, staff, and financial generation for this world.'}
                </p>
              </div>

              {createError ? (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200 space-y-2"
                >
                  <p>{createError}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewGameModal(false);
                      navigate('/editor');
                    }}
                    className="font-semibold text-emerald-300 underline hover:text-emerald-200"
                  >
                    Open World Editor
                  </button>
                </div>
              ) : null}

              <div className="mt-6 flex justify-end gap-3 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setShowNewGameModal(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmitting || status === 'simulating'}
                  loading={isSubmitting}
                >
                  {isSubmitting ? 'Creating world...' : 'Start career'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Load Game */}
      {showLoadModal && (
        <div className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="modal-panel flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl border border-emerald-500/30 bg-[#092214] p-6 text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-emerald-500/20 pb-3">
              <h2 className="text-lg font-bold text-emerald-100">Saved worlds</h2>
              <button
                type="button"
                onClick={() => setShowLoadModal(false)}
                className="rounded-lg p-1 text-emerald-300 hover:bg-emerald-800/40"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 flex-1 overflow-y-auto pr-1">
              {savedWorlds.length === 0 ? (
                <div className="py-12 text-center text-sm text-emerald-300/60">
                  No saved worlds yet. Choose &quot;New Game&quot; to get started!
                </div>
              ) : (
                <ul className="space-y-3">
                  {savedWorlds.map((world) => (
                    <li
                      key={world.id}
                      className="flex flex-col gap-2 rounded-xl border border-emerald-500/20 bg-emerald-950/40 p-4 transition-colors hover:border-emerald-400/40 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-base font-bold text-emerald-100">{world.name}</p>
                        <p className="mt-0.5 text-xs text-emerald-300/80">
                          Week {world.currentWeek} &bull; Season {formatSeasonLabel(world.seasonYear)} &bull; {world.clubCount} clubs
                        </p>
                        <p className="mt-0.5 text-[11px] text-emerald-400/50">
                          Last saved: {formatDate(world.updatedAt.slice(0, 10))} &bull; Seed: {world.seed}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2 pt-2 sm:pt-0">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => handleLoadWorld(world.id)}
                          disabled={isSubmitting || deletingId !== null}
                          loading={loadingWorldId === world.id}
                        >
                          Load
                        </Button>
                        <button
                          type="button"
                          onClick={() => handleDeleteWorld(world.id)}
                          disabled={deletingId !== null}
                          title="Delete world"
                          aria-label={`Delete ${world.name}`}
                          className="rounded-lg p-2 text-rose-400 hover:bg-rose-950/50 hover:text-rose-300 disabled:opacity-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="mt-5 flex justify-end border-t border-emerald-500/20 pt-3">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setShowLoadModal(false)}
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
