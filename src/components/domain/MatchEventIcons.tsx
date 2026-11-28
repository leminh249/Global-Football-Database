import type { HTMLAttributes, SVGProps } from 'react';

export type MatchEventIconProps = SVGProps<SVGSVGElement>;

export function AssistIcon({ className, children, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      aria-hidden="true"
      {...props}
      className={`inline-flex items-center justify-center rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-amber-300 underline decoration-amber-400/70 underline-offset-2 ${className ?? ''}`}
    >
      A{children}
    </span>
  );
}

/** Classic football / soccer ball icon for open-play goals. */
export function SoccerBallIcon(props: MatchEventIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <circle
        cx="12"
        cy="12"
        r="9.25"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <polygon
        points="12,7.6 16,10.5 14.5,15.1 9.5,15.1 8,10.5"
        fill="currentColor"
      />
      <path
        d="M12 7.6V2.9M16 10.5l4.6-1.5M14.5 15.1l3.1 4.2M9.5 15.1l-3.1 4.2M8 10.5L3.4 9"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Red football with reverse-deflection ring for own goals. */
export function OwnGoalIcon(props: MatchEventIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <circle
        cx="12"
        cy="12"
        r="9.25"
        fill="currentColor"
        fillOpacity="0.22"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeDasharray="3.2 2"
      />
      <polygon
        points="12,7.8 15.8,10.5 14.4,14.9 9.6,14.9 8.2,10.5"
        fill="currentColor"
      />
      <path
        d="M12 7.8V3.3M15.8 10.5l4.2-1.3M14.4 14.9l2.8 3.9M9.6 14.9l-2.8 3.9M8.2 10.5L4 9.2"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Goalpost frame with football inside and penalty spot below — scored penalty. */
export function PenaltyGoalIcon(props: MatchEventIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path
        d="M3.25 16.25V5.5a1 1 0 0 1 1-1h15.5a1 1 0 0 1 1 1v10.75"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M3.75 9.5h16.5M8.5 4.75v11M15.5 4.75v11"
        stroke="currentColor"
        strokeOpacity="0.22"
        strokeWidth="1"
      />
      <circle
        cx="12"
        cy="11.25"
        r="4.1"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="currentColor"
        strokeWidth="1.65"
      />
      <polygon
        points="12,9.2 13.8,10.5 13.1,12.7 10.9,12.7 10.2,10.5"
        fill="currentColor"
      />
      <circle cx="12" cy="19.75" r="1.45" fill="currentColor" />
      <path
        d="M7.5 19.75h1.75M14.75 19.75h1.75"
        stroke="currentColor"
        strokeOpacity="0.45"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Goalpost frame with bold miss cross and penalty spot below — missed penalty. */
export function PenaltyMissIcon(props: MatchEventIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path
        d="M3.25 16.25V5.5a1 1 0 0 1 1-1h15.5a1 1 0 0 1 1 1v10.75"
        stroke="currentColor"
        strokeOpacity="0.55"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M9 8.25l6 6M15 8.25l-6 6"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="12" cy="19.75" r="1.45" fill="currentColor" fillOpacity="0.8" />
      <path
        d="M7.5 19.75h1.75M14.75 19.75h1.75"
        stroke="currentColor"
        strokeOpacity="0.35"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Tilted referee yellow card. */
export function YellowCardIcon(props: MatchEventIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <g transform="rotate(-8 12 12)">
        <rect
          x="6.25"
          y="3.25"
          width="11.5"
          height="17.5"
          rx="2"
          fill="#fbbf24"
          stroke="#fde68a"
          strokeOpacity="0.55"
          strokeWidth="1"
        />
      </g>
    </svg>
  );
}

/** Tilted referee red card. */
export function RedCardIcon(props: MatchEventIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <g transform="rotate(-8 12 12)">
        <rect
          x="6.25"
          y="3.25"
          width="11.5"
          height="17.5"
          rx="2"
          fill="#ef4444"
          stroke="#fca5a5"
          strokeOpacity="0.45"
          strokeWidth="1"
        />
      </g>
    </svg>
  );
}

/** Overlapping yellow + red referee cards for a second bookable offence. */
export function SecondYellowCardIcon(props: MatchEventIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <g transform="rotate(-12 9 12)">
        <rect
          x="3.75"
          y="4.25"
          width="9.5"
          height="15"
          rx="1.8"
          fill="#fbbf24"
        />
      </g>
      <g transform="rotate(8 15 12)">
        <rect
          x="10.75"
          y="4.25"
          width="9.5"
          height="15"
          rx="1.8"
          fill="#ef4444"
          stroke="var(--surface, #0f1b16)"
          strokeWidth="1.6"
        />
      </g>
    </svg>
  );
}

/** Football medical cross badge for player injuries. */
export function InjuryCrossIcon(props: MatchEventIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <circle
        cx="12"
        cy="12"
        r="9.25"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="currentColor"
        strokeWidth="1.65"
      />
      <path
        d="M12 7.25v9.5M7.25 12h9.5"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Two-tone football substitution arrows: green up (on), red down (off). */
export function SubstitutionIcon(props: MatchEventIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path
        d="M8 19V5M4.75 8.25 8 5l3.25 3.25"
        stroke="#34d399"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M16 5v14M12.75 15.75 16 19l3.25-3.25"
        stroke="#fb7185"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Authentic broadcast VAR pitchside monitor icon with crisp vector VAR lettering. */
export function VarMonitorIcon(props: MatchEventIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <rect
        x="2"
        y="3.5"
        width="20"
        height="13.5"
        rx="2.2"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path
        d="M9.5 17v3.25M14.5 17v3.25M7 20.5h10"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      {/* Crisp vector V A R inside monitor */}
      <path
        d="M5.2 7.8 6.85 12.7 8.5 7.8M10.2 12.7 11.85 7.8 13.5 12.7M10.75 11.2h2.2M15.4 12.7V7.8h1.85a1.35 1.35 0 0 1 0 2.7H15.4m1.55 0 1.45 2.2"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Football referee whistle icon for match notes. */
export function WhistleIcon(props: MatchEventIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path
        d="M3.5 10.5h9.5l2.5-2.5h4.25a1.25 1.25 0 0 1 1.25 1.25v2.25a5.5 5.5 0 1 1-9.6-3.5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="9.5" cy="14.25" r="2" fill="currentColor" fillOpacity="0.45" />
    </svg>
  );
}
