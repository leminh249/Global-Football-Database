import { ProjectLogo } from '../../components/domain';
import { useCareerStore } from '../../store/careerStore';

const TABLE_ROWS = [
  { nameWidth: 'w-36', metaWidth: 'w-14', valueWidth: 'w-10' },
  { nameWidth: 'w-44', metaWidth: 'w-12', valueWidth: 'w-10' },
  { nameWidth: 'w-32', metaWidth: 'w-16', valueWidth: 'w-10' },
  { nameWidth: 'w-40', metaWidth: 'w-12', valueWidth: 'w-10' },
  { nameWidth: 'w-28', metaWidth: 'w-14', valueWidth: 'w-10' },
] as const;

const SIDE_ROWS = [
  { primaryWidth: 'w-28', secondaryWidth: 'w-20' },
  { primaryWidth: 'w-36', secondaryWidth: 'w-16' },
  { primaryWidth: 'w-24', secondaryWidth: 'w-24' },
  { primaryWidth: 'w-32', secondaryWidth: 'w-18' },
] as const;

export function LoadingCareer() {
  const currentWorldName = useCareerStore((state) => state.currentWorldName);
  const heading = currentWorldName ? `Loading ${currentWorldName}…` : 'Loading career…';

  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      className="space-y-6"
    >
      {/* Status banner matching SimulationBar footprint to avoid layout shift */}
      <section className="relative overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 sm:px-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <ProjectLogo size={32} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[var(--text)]">
                {heading}
              </p>
              <p className="text-xs text-[var(--muted)]">
                Restoring clubs, competitions, squads, and match records from local storage.
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 self-start rounded-full border border-[var(--border)] bg-[var(--bg)]/70 px-3 py-1 text-xs text-[var(--muted)] sm:self-center">
            <span
              className="h-2 w-2 rounded-full bg-[var(--accent)] animate-pulse"
              aria-hidden="true"
            />
            <span>Syncing world state</span>
          </div>
        </div>

        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-0.5 overflow-hidden bg-[var(--surface-2)]"
        >
          <div className="loading-indeterminate h-full w-1/2 rounded-full bg-[var(--accent)]" />
        </div>
      </section>

      {/* Page header skeleton */}
      <div
        aria-hidden="true"
        className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"
      >
        <div className="space-y-2">
          <div className="skeleton-shimmer h-7 w-48 rounded-lg" />
          <div className="skeleton-shimmer h-4 w-72 max-w-full rounded-md opacity-80" />
        </div>
        <div className="flex items-center gap-2">
          <div className="skeleton-shimmer h-9 w-28 rounded-lg" />
          <div className="skeleton-shimmer h-9 w-24 rounded-lg opacity-80" />
        </div>
      </div>

      {/* Summary metric row skeleton */}
      <div
        aria-hidden="true"
        className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
      >
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="rounded-xl border border-[var(--border)]/70 bg-[var(--surface)]/75 p-4"
          >
            <div className="skeleton-shimmer h-3 w-20 rounded" />
            <div className="skeleton-shimmer mt-3 h-7 w-24 rounded-md" />
            <div className="skeleton-shimmer mt-2.5 h-3 w-28 rounded opacity-70" />
          </div>
        ))}
      </div>

      {/* Main data workspace skeleton */}
      <div
        aria-hidden="true"
        className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]"
      >
        {/* Primary table skeleton */}
        <div className="overflow-hidden rounded-xl border border-[var(--border)]/70 bg-[var(--surface)]/75">
          <div className="flex items-center justify-between border-b border-[var(--border)]/70 px-4 py-3.5 sm:px-5">
            <div className="skeleton-shimmer h-4 w-36 rounded" />
            <div className="skeleton-shimmer h-4 w-16 rounded opacity-75" />
          </div>

          <div className="divide-y divide-[var(--border)]/50">
            {TABLE_ROWS.map((row, index) => (
              <div
                key={index}
                className="flex items-center justify-between gap-4 px-4 py-3.5 sm:px-5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="skeleton-shimmer h-7 w-7 shrink-0 rounded-lg" />
                  <div className="space-y-1.5">
                    <div className={`skeleton-shimmer h-3.5 ${row.nameWidth} max-w-full rounded`} />
                    <div className={`skeleton-shimmer h-2.5 ${row.metaWidth} rounded opacity-70`} />
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-4">
                  <div className="skeleton-shimmer hidden h-3 w-12 rounded opacity-75 sm:block" />
                  <div className={`skeleton-shimmer h-4 ${row.valueWidth} rounded`} />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Secondary feed/schedule skeleton */}
        <div className="overflow-hidden rounded-xl border border-[var(--border)]/70 bg-[var(--surface)]/75">
          <div className="flex items-center justify-between border-b border-[var(--border)]/70 px-4 py-3.5 sm:px-5">
            <div className="skeleton-shimmer h-4 w-32 rounded" />
            <div className="skeleton-shimmer h-4 w-12 rounded opacity-75" />
          </div>

          <div className="divide-y divide-[var(--border)]/50">
            {SIDE_ROWS.map((row, index) => (
              <div
                key={index}
                className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5"
              >
                <div className="space-y-1.5">
                  <div className={`skeleton-shimmer h-3.5 ${row.primaryWidth} rounded`} />
                  <div className={`skeleton-shimmer h-2.5 ${row.secondaryWidth} rounded opacity-70`} />
                </div>
                <div className="skeleton-shimmer h-6 w-14 shrink-0 rounded-md" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
