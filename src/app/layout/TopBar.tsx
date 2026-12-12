import Globe from 'lucide-react/icons/globe';
import Plus from 'lucide-react/icons/plus';
import Search from 'lucide-react/icons/search';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Badge, Button, buttonClasses } from '../../components/ui';
import { formatSeasonLabel } from '../../domain/format';
import { currentSeason } from '../../domain/selectors';
import type { Season } from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';

const OFFSEASON_WEEKS = 8;
const MIDSEASON_WEEKS = 4;
const TRANSFER_WINDOW_START = 18;
const TRANSFER_WINDOW_END = 21;

function phaseLabel(season: Season): string {
  if (season.phase === 'offseason') {
    return season.offseasonWeek >= OFFSEASON_WEEKS
      ? 'Off-season complete'
      : `Off-season week ${season.offseasonWeek}/8`;
  }
  if (season.phase === 'midseason') {
    return `Mid-season week ${season.midseasonWeek}/${MIDSEASON_WEEKS}`;
  }
  return `Week ${season.currentWeek}`;
}

export function TopBar() {
  const career = useCareerStore((state) => state.career);
  const status = useCareerStore((state) => state.status);
  const exitToCareerHub = useCareerStore((state) => state.exitToCareerHub);
  const currentWorldName = useCareerStore((state) => state.currentWorldName);
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [switching, setSwitching] = useState(false);

  const season = career ? currentSeason(career) : null;
  const simulating = status === 'simulating';
  const transferWindowOpen = season
    ? season.phase === 'offseason'
      || season.phase === 'midseason'
      || (season.phase === 'regular'
        && season.currentWeek >= TRANSFER_WINDOW_START
        && season.currentWeek <= TRANSFER_WINDOW_END)
    : false;

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    navigate(`/search?q=${encodeURIComponent(trimmed)}`);
  };

  return (
    <header
      aria-label="Career status"
      className="app-topbar relative z-30 border-b border-[var(--border)] bg-[var(--bg)]/95 px-4 py-3 backdrop-blur sm:px-6 md:sticky md:top-0 lg:px-8"
    >
      <div className="mx-auto grid grid-cols-[minmax(0,1fr)_auto] gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)_auto] lg:items-center lg:gap-6">
        <div aria-live="polite" className="col-start-1 row-start-1 min-w-0">
          {season ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base font-semibold tracking-tight text-[var(--text)]">
                {formatSeasonLabel(season.year)}
              </span>
              <span className="text-sm text-[var(--muted)]">{phaseLabel(season)}</span>
              {transferWindowOpen ? <Badge tone="info">Transfer window</Badge> : null}
            </div>
          ) : status === 'loading' ? (
            <div className="flex items-center gap-2.5" aria-busy="true">
              <span className="skeleton-shimmer h-4 w-24 rounded" aria-hidden="true" />
              <span className="skeleton-shimmer h-3.5 w-16 rounded opacity-75" aria-hidden="true" />
              <span className="sr-only">Loading career status</span>
            </div>
          ) : null}
        </div>

        <form
          role="search"
          onSubmit={handleSearch}
          className="relative col-span-2 col-start-1 row-start-2 lg:col-span-1 lg:col-start-2 lg:row-start-1"
        >
          <label htmlFor="global-search" className="sr-only">
            Search players, clubs, staff
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
            aria-hidden="true"
          />
          <input
            id="global-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search players, clubs, staff…"
            className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] pl-9 pr-3 text-sm text-[var(--text)] placeholder:text-[var(--muted)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]"
          />
        </form>

        <div className="topbar-actions col-start-2 row-start-1 flex items-center justify-end gap-2 lg:col-start-3">
          {career || switching ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={async () => {
                setSwitching(true);
                await exitToCareerHub();
                navigate('/');
              }}
              disabled={simulating || switching}
              loading={switching}
              aria-label={switching ? 'Switching…' : 'Switch world'}
              title={currentWorldName ? `World: ${currentWorldName} (Click to switch)` : 'Switch world'}
              className="inline-flex items-center gap-1.5 text-xs"
            >
              <Globe className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
              <span className="topbar-switch-label">{switching ? 'Switching…' : 'Switch world'}</span>
            </Button>
          ) : status === 'loading' ? (
            <div
              className="skeleton-shimmer h-9 w-28 rounded-lg"
              aria-hidden="true"
            />
          ) : (
            <Link to="/" className={buttonClasses({ size: 'sm' })}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create career
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
