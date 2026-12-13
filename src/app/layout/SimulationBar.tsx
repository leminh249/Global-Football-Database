import CalendarClock from 'lucide-react/icons/calendar-clock';
import CalendarPlus from 'lucide-react/icons/calendar-plus';
import Minus from 'lucide-react/icons/minus';
import Play from 'lucide-react/icons/play';
import Plus from 'lucide-react/icons/plus';
import { useState } from 'react';
import { Button } from '../../components/ui';
import { cn } from '../../domain/format';
import { currentSeason } from '../../domain/selectors';
import { useCareerStore } from '../../store/careerStore';

const OFFSEASON_WEEKS = 8;
const MIDSEASON_WEEKS = 4;

export function SimulationBar() {
  const career = useCareerStore((state) => state.career);
  const status = useCareerStore((state) => state.status);
  const simulationProgress = useCareerStore((state) => state.simulationProgress);
  const simulateWeeks = useCareerStore((state) => state.simulateWeeks);
  const startNextSeason = useCareerStore((state) => state.startNextSeason);

  const [weeksInput, setWeeksInput] = useState(1);
  const [includeOffseason, setIncludeOffseason] = useState(false);

  const season = career ? currentSeason(career) : null;
  if (!career || !season) return null;

  const simulating = status === 'simulating';
  const progressPct = simulationProgress
    ? Math.min(100, Math.round((simulationProgress.current / Math.max(1, simulationProgress.total)) * 100))
    : 0;

  if (season.phase === 'offseason' && season.offseasonWeek >= OFFSEASON_WEEKS) {
    return (
      <section
        aria-label="Matchweek simulation controls"
        className="sim-bar relative mb-6 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 sm:px-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-[var(--text)]">Off-season complete</p>
            <p className="text-xs text-[var(--muted)]">
              All 8 off-season weeks finished. Generate fixtures and kick off the new campaign.
            </p>
          </div>
          <Button
            onClick={() => void startNextSeason()}
            disabled={status !== 'ready'}
            loading={simulating}
            className="w-full sm:w-auto"
          >
            {!simulating ? <CalendarPlus className="h-4 w-4" aria-hidden="true" /> : null}
            {simulating ? 'Simulating…' : 'Start next season'}
          </Button>
        </div>
      </section>
    );
  }

  const isOffseason = season.phase === 'offseason';
  const isMidseason = season.phase === 'midseason';
  const remainingOffseason = Math.max(1, OFFSEASON_WEEKS - season.offseasonWeek);
  const remainingMidseason = Math.max(1, MIDSEASON_WEEKS - season.midseasonWeek);
  const remainingRegular = Math.max(1, 34 - season.currentWeek + 1);
  const fullSeason = remainingRegular + OFFSEASON_WEEKS;
  const maxWeeks = isOffseason ? remainingOffseason : isMidseason ? remainingMidseason : 42;
  const activeWeeks = Math.min(Math.max(1, weeksInput), maxWeeks);
  const weeksToMidseason = Math.max(1, 17 - season.currentWeek + 1);
  // The Full season and Through week 34 presets run straight through the
  // mid-season window; every other batch stops at week 17 for the player
  // to work the window explicitly.
  const crossMidseason = !isOffseason && !isMidseason && (
    (includeOffseason && activeWeeks === fullSeason)
    || (!includeOffseason && activeWeeks === remainingRegular)
  );

  const updateWeeks = (next: number) => {
    const clamped = Math.max(1, Math.min(maxWeeks, next));
    setWeeksInput(clamped);
    if (!isOffseason && clamped > remainingRegular) {
      setIncludeOffseason(true);
    }
  };

  const presetButtonClass = (active: boolean) =>
    cn(
      'inline-flex h-8 items-center rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-50',
      active
        ? 'border-[var(--accent)]/40 bg-[var(--accent)]/15 text-[var(--accent)]'
        : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)] hover:border-[var(--accent)]/30 hover:text-[var(--text)]',
    );

  return (
    <section
      aria-label="Matchweek simulation controls"
      className="sim-bar relative mb-6 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 sm:px-5"
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
        {/* Primary row on mobile & right-aligned controls on desktop */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="simulate-weeks-input"
              className="text-xs font-medium text-[var(--muted)]"
            >
              Weeks
            </label>
            <div className="inline-flex items-center overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg)]">
              <button
                type="button"
                aria-label="Decrease weeks"
                onClick={() => updateWeeks(activeWeeks - 1)}
                disabled={simulating || activeWeeks <= 1}
                className="inline-flex h-10 w-9 items-center justify-center text-[var(--muted)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text)] disabled:opacity-40 sm:h-9 sm:w-8"
              >
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <input
                id="simulate-weeks-input"
                aria-label="Weeks"
                type="number"
                min={1}
                max={maxWeeks}
                value={activeWeeks}
                onChange={(event) => {
                  const val = parseInt(event.target.value, 10);
                  updateWeeks(Number.isNaN(val) ? 1 : val);
                }}
                disabled={simulating}
                className="h-10 w-12 border-x border-[var(--border)] bg-transparent text-center text-sm font-semibold tabular-nums text-[var(--text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)] sm:h-9"
              />
              <button
                type="button"
                aria-label="Increase weeks"
                onClick={() => updateWeeks(activeWeeks + 1)}
                disabled={simulating || activeWeeks >= maxWeeks}
                className="inline-flex h-10 w-9 items-center justify-center text-[var(--muted)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text)] disabled:opacity-40 sm:h-9 sm:w-8"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {isOffseason ? (
              <>
                <button
                  type="button"
                  onClick={() => setWeeksInput(1)}
                  disabled={simulating}
                  className={presetButtonClass(activeWeeks === 1)}
                >
                  +1
                </button>
                <button
                  type="button"
                  onClick={() => setWeeksInput(remainingOffseason)}
                  disabled={simulating}
                  className={presetButtonClass(activeWeeks === remainingOffseason && remainingOffseason > 1)}
                >
                  Rest of off-season
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setWeeksInput(1);
                    setIncludeOffseason(false);
                  }}
                  disabled={simulating}
                  className={presetButtonClass(activeWeeks === 1 && !includeOffseason)}
                >
                  +1
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWeeksInput(Math.min(4, maxWeeks));
                    setIncludeOffseason(4 > remainingRegular);
                  }}
                  disabled={simulating}
                  className={presetButtonClass(activeWeeks === 4)}
                >
                  +4
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWeeksInput(remainingRegular);
                    setIncludeOffseason(false);
                  }}
                  disabled={simulating}
                  className={presetButtonClass(activeWeeks === remainingRegular && !includeOffseason && remainingRegular !== 1)}
                >
                  Through week 34
                </button>
                {!isMidseason && season.currentWeek <= 17 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setWeeksInput(weeksToMidseason);
                      setIncludeOffseason(false);
                    }}
                    disabled={simulating}
                    className={presetButtonClass(activeWeeks === weeksToMidseason && !includeOffseason && weeksToMidseason > 1)}
                  >
                    To mid-season
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    setWeeksInput(fullSeason);
                    setIncludeOffseason(true);
                  }}
                  disabled={simulating}
                  className={presetButtonClass(activeWeeks === fullSeason && includeOffseason)}
                >
                  Full season
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
          {!isOffseason && !isMidseason ? (
            <label className="flex cursor-pointer select-none items-center gap-2 text-xs text-[var(--muted)]">
              <input
                id="include-offseason-checkbox"
                aria-label="Include off-season"
                type="checkbox"
                checked={includeOffseason}
                onChange={(event) => setIncludeOffseason(event.target.checked)}
                disabled={simulating}
                className="h-4 w-4 rounded border-[var(--border)] bg-[var(--surface-2)] accent-[var(--accent)]"
              />
              <span>Include off-season</span>
            </label>
          ) : null}

          <Button
            onClick={() => void simulateWeeks(activeWeeks, isOffseason ? true : isMidseason ? false : includeOffseason, crossMidseason)}
            disabled={status !== 'ready'}
            loading={simulating}
            className="h-10 w-full sm:h-9 sm:w-auto sm:min-w-[10.5rem]"
          >
            {!simulating ? (
              isOffseason
                ? <CalendarClock className="h-4 w-4" aria-hidden="true" />
                : <Play className="h-4 w-4" aria-hidden="true" />
            ) : null}
            {simulating
              ? (simulationProgress?.label ?? 'Simulating…')
              : isMidseason
                ? activeWeeks === 1
                  ? 'Simulate transfer week'
                  : `Simulate ${activeWeeks} transfer weeks`
                : activeWeeks === 1
                  ? 'Simulate week'
                  : `Simulate ${activeWeeks} weeks`}
          </Button>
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
            style={{ width: `${progressPct}%` }}
          />
        </div>
      ) : null}
    </section>
  );
}
