import type { SeasonAwards } from '../../domain/types';

type AwardKind = Exclude<keyof SeasonAwards, 'seasonId' | 'year'>;

function Football() {
  return (
    <g>
      <circle cx="24" cy="22" r="12" fill="currentColor" fillOpacity="0.12" />
      <path d="m24 17 5 4-2 6h-6l-2-6Z" fill="currentColor" fillOpacity="0.5" />
      <path d="m24 10 0 7m-11 1 6 3m-3 10 5-4m11 4-5-4m8-9-6 3" />
    </g>
  );
}

function Boot() {
  return (
    <g>
      <path d="M10 13h10l3 9 7 4 9 2c3 1 4 3 3 6H8V23Z" fill="currentColor" fillOpacity="0.18" />
      <path d="m21 19-5 3m7 1-5 3m8 0-4 3M8 34v4h5v-4m7 0v4h5v-4m9 0v4h5v-4" />
    </g>
  );
}

export function AwardEmblem({ kind }: { kind: AwardKind }) {
  const laurel = kind === 'legends' || kind === 'legendTopScorer';
  return (
    <svg
      viewBox="0 0 48 48" width="40" height="40" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true" focusable="false" className="shrink-0 text-[var(--warning)]"
    >
      {laurel && (
        <g>
          <path d="M20 43C7 40 3 29 7 17m21 26c13-3 17-14 13-26" />
          <path d="m8 30-5-4m9 12-6-1M7 23l4-4m-1 16 4-5m26 0 5-4m-9 12 6-1m-1-14-4-4m1 16-4-5" />
        </g>
      )}
      {(kind === 'ballonDor' || kind === 'youngPlayer' || kind === 'legends') && <Football />}
      {(kind === 'goldenBoot' || kind === 'legendTopScorer') && (
        <g transform={laurel ? 'translate(7 4) scale(.72)' : undefined}><Boot /></g>
      )}
      {kind === 'ballonDor' && <path d="m20 34-2 5h12l-2-5m-13 9h18v-4H15Z" fill="currentColor" fillOpacity="0.18" />}
      {kind === 'youngPlayer' && <path d="m36 5 2 4 5 1-4 3 1 5-4-3-4 3 1-5-4-3 5-1Z" fill="currentColor" />}
      {kind === 'bestGoalkeeper' && (
        <g>
          <path d="M15 35 9 23c-2-4 2-6 4-3l3 4V12c0-4 5-4 5 0V8c0-4 5-4 5 0v4c0-4 5-4 5 0v4c0-4 5-4 5 0v12l-5 7Z" fill="currentColor" fillOpacity="0.18" />
          <path d="M21 12v10m5-10v10m5-6v7m-15 5 5 3m-6 4v7h16v-7Z" />
        </g>
      )}
      {kind === 'managerOfYear' && (
        <g>
          <rect x="10" y="8" width="28" height="34" rx="3" fill="currentColor" fillOpacity="0.12" />
          <path d="M19 5h10v7H19Zm-2 15 4 4m0-4-4 4m13 6 4 4m0-4-4 4m-15 1 7-7h7m-3-3 3 3-3 3" />
          <circle cx="31" cy="20" r="2" /><circle cx="17" cy="35" r="2" />
        </g>
      )}
    </svg>
  );
}
