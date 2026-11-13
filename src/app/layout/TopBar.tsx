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
  const simulationProgress = useCareerStore((state) => state.simulationProgress);
  const simulateWeeks = useCareerStore((state) => state.simulateWeeks);
  const startNextSeason = useCareerStore((state) => state.startNextSeason);
  const exitToCareerHub = useCareerStore((state) => state.exitToCareerHub);
  const currentWorldName = useCareerStore((state) => state.currentWorldName);
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [weeksInput, setWeeksInput] = useState(1);
  const [includeOffseason, setIncludeOffseason] = useState(false);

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
    if (complete) {
      action = (
        <Button
          onClick={() => void startNextSeason()}
          disabled={status !== 'ready'}
          loading={simulating}
        >
          {!simulating ? <CalendarPlus className="h-4 w-4" aria-hidden="true" /> : null}
          {simulating ? 'Simulating…' : 'Start next season'}
        </Button>
      );
    } else {
      const remainingOffseason = Math.max(1, OFFSEASON_WEEKS - season.offseasonWeek);
      const activeWeeks = Math.min(weeksInput, remainingOffseason);
      action = (
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <label htmlFor="simulate-weeks-input" className="text-xs font-medium text-[var(--muted)]">
              Weeks:
            </label>
            <input
              id="simulate-weeks-input"
              aria-label="Weeks"
              type="number"
              min={1}
              max={remainingOffseason}
              value={activeWeeks}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10);
                setWeeksInput(isNaN(val) ? 1 : Math.max(1, Math.min(remainingOffseason, val)));
              }}
              disabled={simulating}
              className="w-14 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-center text-xs text-[var(--text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            />
          </div>
          <div className="hidden items-center gap-1 sm:flex">
            <button
              type="button"
              onClick={() => setWeeksInput(1)}
              disabled={simulating}
              className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--muted)] transition-colors hover:bg-[var(--surface-3)] hover:text-[var(--text)]"
            >
              +1
            </button>
            <button
              type="button"
              onClick={() => setWeeksInput(remainingOffseason)}
              disabled={simulating}
              className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--muted)] transition-colors hover:bg-[var(--surface-3)] hover:text-[var(--text)]"
            >
              Rest of off-season
            </button>
          </div>
          <Button
            onClick={() => void simulateWeeks(activeWeeks, true)}
            disabled={status !== 'ready'}
            loading={simulating}
          >
            {!simulating ? <CalendarClock className="h-4 w-4" aria-hidden="true" /> : null}
            {simulating
              ? (simulationProgress?.label ?? 'Simulating…')
              : activeWeeks === 1
                ? 'Simulate week'
                : `Simulate ${activeWeeks} weeks`}
          </Button>
        </div>
      );
    }
  } else {
    const remainingRegular = Math.max(1, 34 - season.currentWeek + 1);
    const fullSeason = remainingRegular + OFFSEASON_WEEKS;
    const activeWeeks = Math.min(weeksInput, 42);

    action = (
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5">
          <label htmlFor="simulate-weeks-input" className="text-xs font-medium text-[var(--muted)]">
            Weeks:
          </label>
          <input
            id="simulate-weeks-input"
            aria-label="Weeks"
            type="number"
            min={1}
            max={42}
            value={activeWeeks}
            onChange={(e) => {
              const val = parseInt(e.target.value, 10);
              const nextVal = isNaN(val) ? 1 : Math.max(1, Math.min(42, val));
              setWeeksInput(nextVal);
              if (nextVal > remainingRegular) {
                setIncludeOffseason(true);
              }
            }}
            disabled={simulating}
            className="w-14 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-center text-xs text-[var(--text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          />
        </div>

        <div className="hidden items-center gap-1 sm:flex">
          <button
            type="button"
            onClick={() => {
              setWeeksInput(1);
              setIncludeOffseason(false);
            }}
            disabled={simulating}
            className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--muted)] transition-colors hover:bg-[var(--surface-3)] hover:text-[var(--text)]"
          >
            +1
          </button>
          <button
            type="button"
            onClick={() => {
              setWeeksInput(remainingRegular);
              setIncludeOffseason(false);
            }}
            disabled={simulating}
            className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--muted)] transition-colors hover:bg-[var(--surface-3)] hover:text-[var(--text)]"
          >
            Through week 34
          </button>
          <button
            type="button"
            onClick={() => {
              setWeeksInput(fullSeason);
              setIncludeOffseason(true);
            }}
            disabled={simulating}
            className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--muted)] transition-colors hover:bg-[var(--surface-3)] hover:text-[var(--text)]"
          >
            Full season
          </button>
        </div>

        <label className="flex cursor-pointer select-none items-center gap-1 text-[11px] text-[var(--muted)]">
          <input
            id="include-offseason-checkbox"
            aria-label="Include off-season"
            type="checkbox"
            checked={includeOffseason}
            onChange={(e) => setIncludeOffseason(e.target.checked)}
            disabled={simulating}
            className="h-3.5 w-3.5 rounded border-[var(--border)] text-[var(--accent)] focus:ring-[var(--accent)]"
          />
          <span>Include off-season</span>
        </label>

        <Button
          onClick={() => void simulateWeeks(activeWeeks, includeOffseason)}
          disabled={status !== 'ready'}
          loading={simulating}
        >
          {!simulating ? <Play className="h-4 w-4" aria-hidden="true" /> : null}
          {simulating
            ? (simulationProgress?.label ?? 'Simulating…')
            : activeWeeks === 1
              ? 'Simulate week'
              : `Simulate ${activeWeeks} weeks`}
        </Button>
      </div>
    );
  }

  return (
    <header
      aria-label="Career status"
      className="relative z-30 border-b border-[var(--border)] bg-[var(--bg)]/95 px-4 py-3 backdrop-blur sm:px-6 md:sticky md:top-0 lg:px-8"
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
                navigate('/');
              }}
              disabled={simulating}
              title={currentWorldName ? `World: ${currentWorldName} (Click to switch)` : 'Switch world'}
              className="inline-flex items-center gap-1.5 text-xs"
            >
              <Globe className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
              <span>Switch world</span>
            </Button>
          ) : null}
          {action}
        </div>
      </div>
      {simulating && simulationProgress ? (
        <div className="absolute inset-x-0 bottom-0 h-1 overflow-hidden bg-[var(--surface-2)]">
          <div
            role="progressbar"
            aria-valuenow={simulationProgress.current}
            aria-valuemin={0}
            aria-valuemax={simulationProgress.total}
            aria-label="Simulation progress"
            className="h-full bg-[var(--accent)] transition-all duration-150"
            style={{
              width: `${Math.min(100, Math.round((simulationProgress.current / Math.max(1, simulationProgress.total)) * 100))}%`,
            }}
          />
        </div>
      ) : null}
    </header>
  );
}
