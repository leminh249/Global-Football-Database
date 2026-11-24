import { ArrowRight, Clock, Cloud, Dices, FolderDown, Plus, Trash2, Upload, Wrench, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ProjectLogo } from '../../components/domain';
import { Button, Input } from '../../components/ui';
import { formatDate, formatSeasonLabel } from '../../domain/format';
import { useCareerStore } from '../../store/careerStore';
import { ImportWorldModal } from './ImportWorldModal';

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
    if (career) {
      navigate('/dashboard');
      return;
    }
    if (ongoingWorldId) {
      setIsSubmitting(true);
      try {
        const ok = await loadNamedCareer(ongoingWorldId);
        if (ok) {
          navigate('/dashboard');
        }
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  const handleOpenEditor = () => {
    navigate('/editor');
  };

  const handleLoadWorld = async (id: string) => {
    setIsSubmitting(true);
    try {
      const ok = await loadNamedCareer(id);
      if (ok) {
        setShowLoadModal(false);
        navigate('/dashboard');
      }
    } finally {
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
    <div className="relative min-h-screen overflow-x-hidden bg-gradient-to-b from-[#031309] via-[#062413] to-[#0a3a1e] text-white select-none flex flex-col items-center justify-between p-6">
      {/* Soccer pitch markings background overlay */}
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center opacity-15" aria-hidden="true">
        {/* Center circle */}
        <div className="h-[28rem] w-[28rem] rounded-full border-2 border-white/60" />
        {/* Halfway line */}
        <div className="absolute top-1/2 w-full border-t-2 border-white/60" />
        {/* Center spot */}
        <div className="absolute h-4 w-4 rounded-full bg-white/80" />
      </div>

      {/* Header section with branded Icon & Title */}
      <header className="relative z-10 mt-8 flex flex-col items-center text-center">
        <div className="relative">
          <ProjectLogo
            size={96}
            variant="crest"
            className="rounded-3xl shadow-2xl shadow-emerald-950/90 ring-4 ring-emerald-500/30"
          />
          <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-emerald-900/90 px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-400/40 shadow">
            Manager
          </div>
        </div>
        <h1 className="mt-5 text-3xl font-extrabold tracking-tight sm:text-4xl text-emerald-50 drop-shadow-md">
          Global Football Database
        </h1>
        <p className="mt-1 text-sm font-medium text-emerald-200/80">
          Football simulation &amp; world management
        </p>
      </header>

      {/* Main Action Menu Buttons */}
      <main className="relative z-10 my-auto flex w-full max-w-sm flex-col gap-3.5">
        <button
          type="button"
          onClick={handleOpenNewGame}
          disabled={status === 'simulating' || isSubmitting}
          className="group flex items-center justify-between rounded-xl border border-emerald-400/30 bg-gradient-to-r from-emerald-600 to-emerald-700 px-5 py-4 text-left shadow-lg shadow-emerald-950/60 transition-all hover:scale-[1.02] hover:border-emerald-300 hover:from-emerald-500 hover:to-emerald-600 active:scale-[0.98] disabled:opacity-50"
        >
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-800/60 text-emerald-200 group-hover:bg-emerald-700/60">
              <Plus className="h-5 w-5" />
            </div>
            <div>
              <p className="text-base font-bold text-white">+ New Game</p>
              <p className="text-xs text-emerald-200/80">
                {hasCustomTemplate ? 'Uses your edited global database' : 'Create a new career world'}
              </p>
            </div>
          </div>
          <ArrowRight className="h-5 w-5 text-emerald-200 opacity-60 transition-opacity group-hover:opacity-100" />
        </button>

        <button
          type="button"
          onClick={handleContinue}
          disabled={!hasActiveCareer || status === 'simulating' || isSubmitting}
          className="group flex items-center justify-between rounded-xl border border-emerald-500/20 bg-gradient-to-r from-emerald-700/80 to-emerald-800/80 px-5 py-4 text-left shadow-lg shadow-emerald-950/50 transition-all hover:scale-[1.02] hover:border-emerald-400/40 hover:from-emerald-600/90 hover:to-emerald-700/90 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40"
        >
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-900/60 text-emerald-200">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <p className="text-base font-bold text-white">Continue</p>
              <p className="text-xs text-emerald-200/80 truncate max-w-[13rem]">
                {hasActiveCareer ? (ongoingWorldName || 'Current world') : 'No saved data'}
              </p>
            </div>
          </div>
          <ArrowRight className="h-5 w-5 text-emerald-200 opacity-60 transition-opacity group-hover:opacity-100" />
        </button>

        <button
          type="button"
          onClick={handleOpenEditor}
          disabled={status === 'simulating' || isSubmitting}
          className="group flex items-center justify-between rounded-xl border border-emerald-500/20 bg-gradient-to-r from-emerald-700/70 to-emerald-800/70 px-5 py-4 text-left shadow-lg shadow-emerald-950/50 transition-all hover:scale-[1.02] hover:border-emerald-400/40 hover:from-emerald-600/80 hover:to-emerald-700/80 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40"
        >
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-900/60 text-emerald-200">
              <Wrench className="h-5 w-5" />
            </div>
            <div>
              <p className="text-base font-bold text-white">World Editor</p>
              <p className="text-xs text-emerald-200/80 truncate max-w-[14rem]">
                {hasCustomTemplate
                  ? 'Customized for new worlds'
                  : 'Customize leagues & clubs for new worlds'}
              </p>
            </div>
          </div>
          <ArrowRight className="h-5 w-5 text-emerald-200 opacity-60 transition-opacity group-hover:opacity-100" />
        </button>

        <button
          type="button"
          onClick={() => setShowLoadModal(true)}
          disabled={status === 'simulating' || isSubmitting}
          className="group flex items-center justify-between rounded-xl border border-emerald-500/20 bg-gradient-to-r from-emerald-800/90 to-emerald-900/90 px-5 py-4 text-left shadow-lg shadow-emerald-950/50 transition-all hover:scale-[1.02] hover:border-emerald-400/40 hover:from-emerald-700/90 hover:to-emerald-800/90 active:scale-[0.98] disabled:opacity-50"
        >
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-950/60 text-emerald-200">
              <FolderDown className="h-5 w-5" />
            </div>
            <div>
              <p className="text-base font-bold text-white">Load Game</p>
              <p className="text-xs text-emerald-200/80">
                {savedWorlds.length > 0
                  ? `${savedWorlds.length} saved ${savedWorlds.length === 1 ? 'world' : 'worlds'}`
                  : 'Select or manage worlds'}
              </p>
            </div>
          </div>
          <ArrowRight className="h-5 w-5 text-emerald-200 opacity-60 transition-opacity group-hover:opacity-100" />
        </button>

        <button
          type="button"
          onClick={() => setShowImportModal(true)}
          disabled={status === 'simulating' || isSubmitting}
          className="group flex items-center justify-between rounded-xl border border-emerald-500/20 bg-gradient-to-r from-emerald-900/80 to-emerald-950/80 px-5 py-4 text-left shadow-lg shadow-emerald-950/50 transition-all hover:scale-[1.02] hover:border-emerald-400/40 hover:from-emerald-800/90 hover:to-emerald-900/90 active:scale-[0.98] disabled:opacity-50"
        >
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-950/60 text-emerald-200">
              <Upload className="h-5 w-5" />
            </div>
            <div>
              <p className="text-base font-bold text-white">Import World</p>
              <p className="text-xs text-emerald-200/80">
                Open a world from a JSON backup
              </p>
            </div>
          </div>
          <ArrowRight className="h-5 w-5 text-emerald-200 opacity-60 transition-opacity group-hover:opacity-100" />
        </button>

        <button
          type="button"
          onClick={() => navigate('/data#cloud-sync')}
          className="group flex items-center justify-between rounded-xl border border-emerald-500/20 bg-emerald-900/70 px-5 py-4 text-left shadow-lg shadow-emerald-950/50 transition-all hover:scale-[1.02] hover:border-emerald-400/40 active:scale-[0.98]"
        >
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-950/60 text-emerald-200">
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <p className="text-base font-bold text-white">Cloud sync</p>
              <p className="text-xs text-emerald-200/80">Optional account and cloud worlds</p>
            </div>
          </div>
          <ArrowRight className="h-5 w-5 text-emerald-200 opacity-60 transition-opacity group-hover:opacity-100" />
        </button>
      </main>

      {/* Footer info */}
      <footer className="relative z-10 mb-4 flex flex-col items-center gap-1.5 text-center text-xs text-emerald-300/60">
        <p>Global Football Database &bull; Single-player offline career</p>
        <p className="text-[11px] text-emerald-400/40">Version 2.0</p>
      </footer>

      {/* Modal: Import world */}
      {showImportModal && (
        <ImportWorldModal onClose={() => setShowImportModal(false)} />
      )}

      {/* Modal: New Game */}
      {showNewGameModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-emerald-500/30 bg-[#092214] p-6 text-white shadow-2xl">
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl border border-emerald-500/30 bg-[#092214] p-6 text-white shadow-2xl">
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
                  No saved worlds yet. Choose &quot;+ New Game&quot; to get started!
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
