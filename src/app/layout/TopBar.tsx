import { CalendarClock, CalendarPlus, Globe, Play, Plus, Search } from 'lucide-react';
import { Badge, Button, buttonClasses } from '../../components/ui';
import type { Season } from '../../domain/types';
import { formatSeasonLabel } from '../../domain/format';
import { currentSeason } from '../../domain/selectors';
import { useCareerStore } from '../../store/careerStore';
import { Link, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import type { FormEvent } from 'react';

const OFFSEASON_WEEKS = 8;
const TRANSFER_WINDOW_START = 18;
const TRANSFER_WINDOW_END = 21;

function phaseLabel(season: Season): string {
  if (season.phase === 'offseason') {
    return season.offseasonWeek >= OFFSEASON_WEEKS
      ? 'Off-season complete'
      : `Off-season week ${season.offseasonWeek}/8`;
  }
  return `Week ${season.currentWeek}`;
}

export function TopBar() {
  const career = useCareerStore((state) => state.career);
  const status = useCareerStore((state) => state.status);
  const advanceWeek = useCareerStore((state) => state.advanceWeek);
  const advanceOffseasonWeek = useCareerStore((state) => state.advanceOffseasonWeek);
  const startNextSeason = useCareerStore((state) => state.startNextSeason);
  const exitToCareerHub = useCareerStore((state) => state.exitToCareerHub);
  const currentWorldName = useCareerStore((state) => state.currentWorldName);
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  const season = career ? currentSeason(career) : null;
  const simulating = status === 'simulating';
  const transferWindowOpen = season
    ? season.phase === 'offseason'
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

  let action;
  if (!career || !season) {
    action = (
      <Link to="/data" className={buttonClasses()}>
        <Plus className="h-4 w-4" aria-hidden="true" />
        Create career
      </Link>
    );
  } else if (season.phase === 'offseason') {
    const complete = season.offseasonWeek >= OFFSEASON_WEEKS;
    action = (
      <Button
        onClick={() => void (complete ? startNextSeason() : advanceOffseasonWeek())}
        disabled={status !== 'ready'}
        loading={simulating}
      >
        {!simulating ? (
          complete ? (
            <CalendarPlus className="h-4 w-4" aria-hidden="true" />
          ) : (
            <CalendarClock className="h-4 w-4" aria-hidden="true" />
          )
        ) : null}
        {simulating ? 'Simulating…' : complete ? 'Start next season' : 'Next off-season week'}
      </Button>
    );
  } else {
    action = (
      <Button onClick={() => void advanceWeek()} disabled={status !== 'ready'} loading={simulating}>
        {!simulating ? <Play className="h-4 w-4" aria-hidden="true" /> : null}
        {simulating ? 'Simulating…' : 'Simulate week'}
      </Button>
    );
  }

  return (
    <header
      aria-label="Career status"
      className="z-30 border-b border-[var(--border)] bg-[var(--bg)]/95 px-4 py-3 backdrop-blur sm:px-6 md:sticky md:top-0 lg:px-8"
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
          ) : (
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="text-sm font-semibold text-[var(--text)]">No career loaded</span>
              <span className="text-xs text-[var(--muted)]">Start on the Data page</span>
            </div>
          )}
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

        <div className="col-start-2 row-start-1 flex items-center justify-end gap-2 lg:col-start-3">
          {career ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                exitToCareerHub();
                navigate('/welcome');
              }}
              title={currentWorldName ? `Thế giới: ${currentWorldName} (Bấm để đổi)` : 'Đổi World'}
              className="inline-flex items-center gap-1.5 text-xs"
            >
              <Globe className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
              <span>Đổi World</span>
            </Button>
          ) : null}
          {action}
        </div>
      </div>
    </header>
  );
}
