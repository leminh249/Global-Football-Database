import { ArrowRight, Globe2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge, Card } from '../../components/ui';
import type { Competition, CompetitionId, Confederation, GameState, Season, WcqStage } from '../../domain/types';
import {
  CONTINENTAL_CUP_QUOTA,
  getConfederationDirectSlots,
  getContinentalQualifiersForSummer,
  getFedContinentalTournament,
  getFeedingNationsLeagueYear,
  getWorldCupHostIds,
  isCompressedWcqCycle,
  isInauguralU20WcQualifierSeason,
  NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION,
  U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION,
  U20_WORLD_CUP_SLOTS,
  U20Q_COMPETITION_BY_CONFEDERATION,
  WCQ_COMPETITION_BY_CONFEDERATION,
  WORLD_CUP_SLOTS,
} from '../../sim/international';
import { getClubDisplay } from '../display';

const CONFEDERATIONS: readonly Confederation[] = [
  'UEFA',
  'CONMEBOL',
  'CONCACAF',
  'CAF',
  'AFC',
  'OFC',
];

const CONTINENTAL_COMPETITION_BY_CONF: Record<Confederation, CompetitionId> = {
  UEFA: 'competition:uefa-euro',
  AFC: 'competition:afc-asian-cup',
  CAF: 'competition:caf-afcon',
  CONCACAF: 'competition:concacaf-gold-cup',
  CONMEBOL: 'competition:conmebol-copa-america',
  OFC: 'competition:ofc-nations-cup',
};

const CONFEDERATION_BY_CONTINENTAL_COMP: Partial<Record<CompetitionId, Confederation>> = {
  'competition:uefa-euro': 'UEFA',
  'competition:afc-asian-cup': 'AFC',
  'competition:caf-afcon': 'CAF',
  'competition:concacaf-gold-cup': 'CONCACAF',
  'competition:conmebol-copa-america': 'CONMEBOL',
  'competition:ofc-nations-cup': 'OFC',
};

const CONFEDERATION_BY_WCQ_COMP: Partial<Record<CompetitionId, Confederation>> = {
  'competition:wcq-uefa': 'UEFA',
  'competition:wcq-afc': 'AFC',
  'competition:wcq-caf': 'CAF',
  'competition:wcq-concacaf': 'CONCACAF',
  'competition:wcq-conmebol': 'CONMEBOL',
  'competition:wcq-ofc': 'OFC',
};

const CONFEDERATION_BY_NL_COMP: Partial<Record<CompetitionId, Confederation>> = Object.fromEntries(
  Object.entries(NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION).map(([conf, id]) => [id, conf as Confederation]),
);

const CONFEDERATION_BY_U20Q_COMP: Partial<Record<CompetitionId, Confederation>> = Object.fromEntries(
  Object.entries(U20Q_COMPETITION_BY_CONFEDERATION).map(([conf, id]) => [id, conf as Confederation]),
);

const CONFEDERATION_BY_U20_CONTINENTAL_COMP: Partial<Record<CompetitionId, Confederation>> = Object.fromEntries(
  Object.entries(U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION).map(([conf, id]) => [id, conf as Confederation]),
);

const U20_CONTINENTAL_META: Record<Confederation, { label: string; targetTeams: number }> = {
  UEFA: { label: 'UEFA U-19 Championship', targetTeams: 16 },
  CAF: { label: 'CAF U-20 AFCON', targetTeams: 16 },
  AFC: { label: 'AFC U-20 Asian Cup', targetTeams: 16 },
  CONCACAF: { label: 'CONCACAF U-20 Championship', targetTeams: 12 },
  CONMEBOL: { label: 'CONMEBOL U-20 Championship', targetTeams: 8 },
  OFC: { label: 'OFC U-19 Championship', targetTeams: 8 },
};

export function hasQualificationPathway(competitionId: CompetitionId): boolean {
  return (
    competitionId === 'competition:fifa-world-cup'
    || competitionId === 'competition:fifa-u20-world-cup'
    || competitionId === 'competition:wcq-intercontinental-playoff'
    || Boolean(CONFEDERATION_BY_WCQ_COMP[competitionId])
    || Boolean(CONFEDERATION_BY_CONTINENTAL_COMP[competitionId])
    || Boolean(CONFEDERATION_BY_NL_COMP[competitionId])
    || Boolean(CONFEDERATION_BY_U20Q_COMP[competitionId])
    || Boolean(CONFEDERATION_BY_U20_CONTINENTAL_COMP[competitionId])
  );
}

interface PathwayStep {
  title: string;
  subtitle: string;
  detail: string;
  status: 'complete' | 'active' | 'upcoming';
  linkTo?: string;
  linkLabel?: string;
}

function stageBadge(stage: WcqStage | undefined): { label: string; tone: 'success' | 'warning' | 'info' } {
  if (stage === 'complete') return { label: 'Complete', tone: 'success' };
  if (stage === 'playoff') return { label: 'Play-off', tone: 'warning' };
  if (stage === 'round3') return { label: 'Round 3', tone: 'info' };
  if (stage === 'round2') return { label: 'Round 2', tone: 'info' };
  if (stage === 'preliminary') return { label: 'Preliminary', tone: 'info' };
  return { label: 'Round 1', tone: 'info' };
}

function stepBadge(status: PathwayStep['status']): { label: string; tone: 'success' | 'warning' | 'neutral' } {
  if (status === 'complete') return { label: 'Completed', tone: 'success' };
  if (status === 'active') return { label: 'In progress', tone: 'warning' };
  return { label: 'Upcoming', tone: 'neutral' };
}

function getHostConfederationCounts(game: GameState): Map<Confederation, number> {
  const counts = new Map<Confederation, number>();
  for (const hostId of getWorldCupHostIds(game)) {
    const nt = game.nationalTeams?.[hostId];
    if (!nt?.active) continue;
    const conf = game.countries[nt.countryId]?.confederation;
    if (conf) counts.set(conf, (counts.get(conf) ?? 0) + 1);
  }
  return counts;
}

function buildConfederationSteps(
  game: GameState,
  conf: Confederation,
  directSlots: number,
  playoffSlots: number,
  stage: WcqStage,
  isCompressed: boolean,
): PathwayStep[] {
  const compId = WCQ_COMPETITION_BY_CONFEDERATION[conf];
  const cycle = game.internationalCycle;
  const r1Groups = cycle?.qualifierRound1Groups?.[compId] ?? cycle?.qualifierGroups?.[compId] ?? {};
  const r1GroupCount = Object.keys(r1Groups).length;
  const r2Groups = cycle?.qualifierRound2Groups?.[compId] ?? {};
  const r2GroupCount = Object.keys(r2Groups).length;
  const r2TeamCount = Object.values(r2Groups).flat().length;

  const prelimStatus: PathwayStep['status'] =
    stage === 'preliminary' ? 'active' : 'complete';
  const r1Status: PathwayStep['status'] =
    stage === 'preliminary' ? 'upcoming' : stage === 'round1' ? 'active' : 'complete';
  const r2Status: PathwayStep['status'] =
    stage === 'preliminary' || stage === 'round1' ? 'upcoming' : stage === 'round2' ? 'active' : 'complete';
  const r3Status: PathwayStep['status'] =
    stage === 'preliminary' || stage === 'round1' || stage === 'round2'
      ? 'upcoming'
      : stage === 'round3'
        ? 'active'
        : 'complete';
  const playoffStatus: PathwayStep['status'] =
    stage === 'playoff' ? 'active' : stage === 'complete' ? 'complete' : 'upcoming';

  if (conf === 'CONMEBOL') {
    const steps: PathwayStep[] = [
      {
        title: isCompressed ? 'Single League Table (6 Matchdays)' : 'Single League Table (18 Matchdays)',
        subtitle: isCompressed ? '10 nations · Single round-robin (6 rounds)' : '10 nations · Home & away',
        detail: `Top ${directSlots} non-host nation${directSlots === 1 ? '' : 's'} qualify directly for the FIFA World Cup. Next highest team enters the Intercontinental Play-offs.`,
        status: r1Status,
      },
      {
        title: 'Intercontinental Play-offs',
        subtitle: '4 confederation representatives · 2 World Cup spots',
        detail: 'Single-match neutral-venue ties in March of the World Cup year.',
        status: stage === 'complete' ? 'active' : 'upcoming',
        linkTo: '/competitions/competition:wcq-intercontinental-playoff',
        linkLabel: 'View play-offs',
      },
      {
        title: 'FIFA World Cup Finals',
        subtitle: '32 nations · 8 groups of 4',
        detail: 'Direct qualifiers and play-off winners join the host nation(s).',
        status: stage === 'complete' ? 'complete' : 'upcoming',
        linkTo: '/competitions/competition:fifa-world-cup',
        linkLabel: 'View World Cup',
      },
    ];
    return steps;
  }

  if (isCompressed) {
    const steps: PathwayStep[] = [];
    if (conf === 'AFC' || conf === 'CAF' || conf === 'OFC') {
      const prelimDetail =
        conf === 'AFC'
          ? 'Lowest 12 non-host nations contest 6 two-legged ties for the final places in the 40-team group stage.'
          : conf === 'CAF'
            ? 'Lowest 28 non-host nations contest 14 two-legged ties for the final places in the 40-team group stage.'
            : 'Lowest 6 non-host nations contest 3 two-legged ties for the final places in the 8-team group stage.';
      steps.push({
        title: 'Round 1 · Preliminary Knockout',
        subtitle: 'Two-legged home & away ties',
        detail: prelimDetail,
        status: prelimStatus,
      });
    }
    const groupMeta =
      conf === 'UEFA'
        ? { title: 'Group Stage (10 Groups)', sub: `${r1GroupCount || 10} groups of 5–6 · Single round-robin` }
        : conf === 'AFC'
          ? { title: 'Round 2 · Group Stage', sub: `${r1GroupCount || 8} groups of 5 · Single round-robin` }
          : conf === 'CAF'
            ? { title: 'Round 2 · Group Stage', sub: `${r1GroupCount || 10} groups of 4 · Single round-robin` }
            : conf === 'CONCACAF'
              ? { title: 'Group Stage (6 Groups)', sub: `${r1GroupCount || 6} groups · Single round-robin` }
              : { title: 'Round 2 · Group Stage', sub: '2 groups of 4 · Single round-robin' };
    steps.push({
      title: groupMeta.title,
      subtitle: groupMeta.sub,
      detail:
        conf === 'CAF'
          ? `Top ${directSlots * 2} non-host group winners advance to the Round 3 play-off ties.`
          : conf === 'OFC'
            ? 'Group winners advance to the OFC Final for the Intercontinental Play-off berth.'
            : `Top ${directSlots} non-host nation${directSlots === 1 ? '' : 's'} (group winners first) qualify directly for the World Cup.${playoffSlots > 0 ? ' Next highest team enters the Intercontinental Play-offs.' : ''}`,
      status: r1Status,
    });
    if (conf === 'CAF') {
      steps.push({
        title: 'Round 3 · Play-off Ties',
        subtitle: `${directSlots} two-legged home & away ties`,
        detail: `Seeded pairing of the top ${directSlots * 2} group winners; aggregate winners qualify directly for the World Cup.`,
        status: playoffStatus,
      });
    } else if (conf === 'OFC') {
      steps.push({
        title: 'Round 3 · OFC Final',
        subtitle: 'A1 vs B1 · Single match',
        detail: 'Winner represents Oceania in the Intercontinental Play-offs.',
        status: r3Status,
      });
    }
    if (playoffSlots > 0) {
      steps.push({
        title: 'Intercontinental Play-offs',
        subtitle: '4 confederation representatives · 2 World Cup spots',
        detail: 'Single-match neutral-venue ties in March of the World Cup year.',
        status: stage === 'complete' ? 'active' : 'upcoming',
        linkTo: '/competitions/competition:wcq-intercontinental-playoff',
        linkLabel: 'View play-offs',
      });
    }
    steps.push({
      title: 'FIFA World Cup Finals',
      subtitle: '32 nations · 8 groups of 4',
      detail: 'Direct qualifiers and play-off winners join the host nation(s).',
      status: stage === 'complete' ? 'complete' : 'upcoming',
      linkTo: '/competitions/competition:fifa-world-cup',
      linkLabel: 'View World Cup',
    });
    return steps;
  }

  if (conf === 'AFC') {
    const r4Detail =
      directSlots === 1
        ? 'The two Round 3 group winners contest a single-leg decider: winner qualifies directly, loser enters the Intercontinental Play-offs.'
        : directSlots === 2
          ? 'Both Round 3 group winners qualify directly; the two runners-up contest the single-leg AFC Play-off.'
          : directSlots === 3
            ? 'Both winners and the best runner-up qualify directly; the other runner-up faces the best third-placed team in the AFC Play-off.'
            : 'Top 2 per group (4 teams) qualify directly; the two third-placed teams contest the single-leg AFC Play-off.';
    return [
      {
        title: 'Round 1 · Preliminary Knockout',
        subtitle: '12 lowest-ranked nations · 6 two-legged ties',
        detail: '6 aggregate winners join the top 34 nations (including any AFC host) in Round 2.',
        status: prelimStatus,
      },
      {
        title: 'Round 2 · Group Stage',
        subtitle: `${r1GroupCount || 8} groups of 5 · Home & away`,
        detail: `8 non-host group winners plus 4 best runners-up (${r2TeamCount || 12} nations) advance to Round 3.`,
        status: r1Status,
      },
      {
        title: 'Round 3 · Final Groups',
        subtitle: `${r2GroupCount || 2} groups of ${(r2TeamCount || 12) / (r2GroupCount || 2)} · Home & away`,
        detail: r4Detail,
        status: r3Status,
      },
      {
        title: 'Round 4 · AFC Play-off → Intercontinental',
        subtitle: 'Single-leg AFC decider → 4-team Intercontinental Play-offs',
        detail: 'Determines Asia’s representative in March for one of the final 2 World Cup spots.',
        status: playoffStatus,
        linkTo: '/competitions/competition:wcq-intercontinental-playoff',
        linkLabel: 'View play-offs',
      },
    ];
  }

  if (conf === 'UEFA') {
    const groupCount = r1GroupCount || 10;
    const r1Direct = Math.min(groupCount, directSlots);
    const playoffSpots = Math.max(0, directSlots - r1Direct);
    const steps: PathwayStep[] = [
      {
        title: 'Round 1 · Group Stage',
        subtitle: `${groupCount} groups (5×5 + 5×6) · Home & away`,
        detail: `${r1Direct} non-host group winners qualify directly for the World Cup.`,
        status: r1Status,
      },
    ];
    if (playoffSpots > 0) {
      steps.push({
        title: 'Round 2 · Play-off Paths',
        subtitle: `${playoffSpots} seeded 4-team paths · Single-leg SF & Final`,
        detail: `Group runners-up plus the best UEFA Nations League group winners outside the top two (${playoffSpots * 4} nations) are seeded across ${playoffSpots} paths (Pot 1–4). Each path winner claims a World Cup berth.`,
        status: r2Status,
      });
    }
    steps.push({
      title: 'FIFA World Cup Finals',
      subtitle: `${directSlots} direct European berths`,
      detail: playoffSpots > 0
        ? `${r1Direct} Round 1 group winners + ${playoffSpots} Round 2 path winners qualify for the World Cup.`
        : `All ${r1Direct} Round 1 group winners qualify directly alongside the European co-hosts.`,
      status: stage === 'complete' ? 'complete' : 'upcoming',
      linkTo: '/competitions/competition:fifa-world-cup',
      linkLabel: 'View World Cup',
    });
    return steps;
  }

  if (conf === 'CAF') {
    const groupCount = r1GroupCount || 10;
    const playoffPool = directSlots * 2;
    return [
      {
        title: 'Round 1 · Preliminary Knockout',
        subtitle: '28 lowest-ranked nations · 14 two-legged ties',
        detail: '14 aggregate winners join the top 26 nations (including any CAF host) in the 40-team Round 2 group stage.',
        status: prelimStatus,
      },
      {
        title: 'Round 2 · Group Stage',
        subtitle: `${groupCount} groups of 4 · Home & away`,
        detail:
          groupCount === playoffPool
            ? `All ${groupCount} non-host group winners advance to Round 3 play-offs.`
            : `Top ${playoffPool} non-host group winners advance to Round 3 play-offs.`,
        status: r1Status,
      },
      {
        title: 'Round 3 · Play-off Ties',
        subtitle: `${directSlots} two-legged home & away ties`,
        detail: `The ${playoffPool} advancing teams are seeded by FIFA rank into ${directSlots} ties. Aggregate winners qualify directly for the World Cup.`,
        status: playoffStatus,
      },
      {
        title: 'FIFA World Cup Finals',
        subtitle: `${directSlots} direct African berths`,
        detail: `All ${directSlots} Round 3 tie winners advance directly to the 32-team World Cup finals.`,
        status: stage === 'complete' ? 'complete' : 'upcoming',
        linkTo: '/competitions/competition:fifa-world-cup',
        linkLabel: 'View World Cup',
      },
    ];
  }

  if (conf === 'CONCACAF') {
    const octDetail =
      directSlots > 0
        ? `Top ${directSlots} qualify directly for the World Cup; position ${directSlots + 1} advances to the Intercontinental Play-offs.`
        : '1st place advances to the Intercontinental Play-offs (all direct CONCACAF slots held by co-hosts).';
    return [
      {
        title: 'Round 1 · Group Stage',
        subtitle: `${r1GroupCount || 6} groups of 5 · Single round-robin`,
        detail: 'Top 5 non-host nations receive byes to Round 3 (CONCACAF World Cup hosts skip WCQ). The 6 group winners advance to Round 2.',
        status: r1Status,
      },
      {
        title: 'Round 2 · Play-off Ties',
        subtitle: '3 two-legged ties (A–F, B–E, C–D)',
        detail: 'The 6 Round 1 group winners contest home-and-away ties; the 3 aggregate winners join the Top 5 in the Octagonal.',
        status: r2Status,
      },
      {
        title: 'Round 3 · Final Octagonal',
        subtitle: '1 group of 8 · Home & away (14 matchdays)',
        detail: octDetail,
        status: r3Status,
      },
      {
        title: 'Intercontinental Play-offs',
        subtitle: 'Single-match neutral tie in March',
        detail: 'Competes against AFC, CONMEBOL, and OFC representatives for 2 final World Cup berths.',
        status: stage === 'complete' ? 'active' : 'upcoming',
        linkTo: '/competitions/competition:wcq-intercontinental-playoff',
        linkLabel: 'View play-offs',
      },
    ];
  }

  // OFC
  return [
    {
      title: 'Round 1 · Preliminary Knockout',
      subtitle: '6 lowest-ranked nations · 3 two-legged ties',
      detail: '3 aggregate winners join the top 5 seeded nations in the 8-team Round 2 group stage.',
      status: prelimStatus,
    },
    {
      title: 'Round 2 · Group Stage',
      subtitle: '2 groups of 4 · Home & away',
      detail: 'Top 2 non-host nations from each group (4 teams) advance to Round 3 Semi-finals.',
      status: r1Status,
    },
    {
      title: 'Round 3 · Semi-finals & Final',
      subtitle: 'A1 vs B2, B1 vs A2 → OFC Final',
      detail: 'Single-leg knockout rounds determine Oceania’s representative for the Intercontinental Play-offs.',
      status: r3Status,
    },
    {
      title: 'Intercontinental Play-offs',
      subtitle: 'OFC Champion · Single-match neutral tie',
      detail: 'Winner of the neutral-venue play-off tie in March qualifies for the FIFA World Cup.',
      status: stage === 'complete' ? 'active' : 'upcoming',
      linkTo: '/competitions/competition:wcq-intercontinental-playoff',
      linkLabel: 'View play-offs',
    },
  ];
}

function confederationSummaryLine(conf: Confederation, directSlots: number, playoffSlots: number): string {
  if (conf === 'UEFA') return `10 Round 1 groups → group winners direct + ${Math.max(0, directSlots - 10)} seeded 4-team play-off paths (${directSlots} direct).`;
  if (conf === 'AFC') return `R1 prelim (12→6) → R2 8×5 groups → R3 2×6 groups → R4 AFC play-off (${directSlots} direct + ${playoffSlots} play-off).`;
  if (conf === 'CAF') return `R1 prelim (28→14) → R2 10×4 groups → R3 ${directSlots} two-legged play-off ties (${directSlots} direct).`;
  if (conf === 'CONCACAF') return `R1 6×5 groups → R2 3 two-legged ties → R3 8-team Octagonal with Top 5 byes (${directSlots} direct + ${playoffSlots} play-off).`;
  if (conf === 'CONMEBOL') return `Single 10-team home & away league (${directSlots} direct + ${playoffSlots} play-off).`;
  return `R1 prelim (6→3) → R2 2×4 groups → R3 Semi-finals & Final (${playoffSlots} intercontinental play-off).`;
}

export interface QualificationPathwayPanelProps {
  game: GameState;
  season: Season;
  competition: Competition;
}

export function QualificationPathwayPanel({
  game,
  season,
  competition,
}: QualificationPathwayPanelProps) {
  const cycle = game.internationalCycle;
  const targetYear = cycle?.targetWorldCupYear ?? (season.year + 1);
  const isCompressed = isCompressedWcqCycle(game, targetYear);
  const hostIds = getWorldCupHostIds(game);
  const hostConfCounts = getHostConfederationCounts(game);
  const hostNames = hostIds.map((id) => getClubDisplay(game, id).name);

  // 0a. FIFA U-20 World Cup (48 teams, no intercontinental play-offs)
  if (competition.id === 'competition:fifa-u20-world-cup') {
    const summerYear = season.year + 1;
    const u20Year = summerYear % 2 === 1 ? summerYear : summerYear + 1;
    const u20Hosts = (season.tournamentHosts?.['competition:fifa-u20-world-cup'] ?? [])
      .map((id) => getClubDisplay(game, id).name);

    return (
      <div className="space-y-6">
        <Card title={`Road to the FIFA U-20 World Cup ${u20Year} (48 Teams)`}>
          <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
            <Globe2 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <span>
              <strong className="text-[var(--text)]">48 nations</strong>
              {' · '}
              <strong className="text-[var(--text)]">1–4 developing/established host nations</strong>
              {u20Hosts.length > 0 ? ` (${u20Hosts.join(', ')})` : ''}
              {' (counted in confederation quota) · '}
              <strong className="text-[var(--text)]">Direct continental qualification (no intercontinental play-offs)</strong>
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {CONFEDERATIONS.map((conf) => {
              const inaugural = isInauguralU20WcQualifierSeason(game, season);
              const targetId = inaugural
                ? U20Q_COMPETITION_BY_CONFEDERATION[conf]
                : U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION[conf];
              const meta = U20_CONTINENTAL_META[conf];
              const qName = game.competitions[U20Q_COMPETITION_BY_CONFEDERATION[conf]]?.name ?? `${conf} U-20 Qualifiers`;
              const slots = U20_WORLD_CUP_SLOTS[conf];
              const locked = Boolean(cycle?.u20Qualifiers?.[`${conf}:${u20Year}`]?.length);
              return (
                <div
                  key={conf}
                  className="flex flex-col justify-between gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--text)]">{conf}</span>
                      <Badge tone={locked ? 'success' : 'info'}>{locked ? 'Locked' : 'Qualifying'}</Badge>
                    </div>
                    <p className="text-xs font-medium text-[var(--accent)]">
                      {slots} berths (via {inaugural ? qName : meta.label})
                    </p>
                    <p className="text-xs leading-5 text-[var(--muted)]">
                      {inaugural
                        ? `In the inaugural ${season.year}/${String(u20Year).slice(-2)} season, top ${slots} from ${qName} qualify directly for the 48-team FIFA U-20 World Cup ${u20Year} (hosts included within confederation quota).`
                        : `Top ${slots} from the ${meta.targetTeams}-team ${meta.label} qualify directly for the 48-team FIFA U-20 World Cup (hosts included within confederation quota).`}
                    </p>
                  </div>
                  <Link
                    to={`/competitions/${targetId}`}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
                  >
                    Open {inaugural ? qName : meta.label}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    );
  }

  // 0b. U-20 Continental / Inaugural U-20 World Cup Qualifiers
  const u20qConf = CONFEDERATION_BY_U20Q_COMP[competition.id];
  if (u20qConf) {
    const finalsId = U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION[u20qConf];
    const meta = U20_CONTINENTAL_META[u20qConf];
    const wcSlots = U20_WORLD_CUP_SLOTS[u20qConf];
    const qualDone = season.continentalStages[competition.id] === 'complete';
    const inaugural = isInauguralU20WcQualifierSeason(game, season);

    if (inaugural) {
      const u20Year = season.year + 1;
      return (
        <div className="space-y-6">
          <Card title={`${competition.name} → FIFA U-20 World Cup ${u20Year}`}>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                    Stage 1 · Inaugural Qualifiers
                  </span>
                  <Badge tone={qualDone ? 'success' : 'info'}>{qualDone ? 'Complete' : 'In progress'}</Badge>
                </div>
                <h4 className="text-sm font-semibold text-[var(--text)]">{competition.name}</h4>
                <p className="text-xs leading-5 text-[var(--muted)]">
                  In the inaugural {season.year}/{String(u20Year).slice(-2)} season, non-host {u20qConf} U-20 teams compete directly in seeded single round-robin groups for {u20qConf}&apos;s {wcSlots} FIFA U-20 World Cup {u20Year} berths.
                </p>
              </div>

              <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                    Stage 2 · Finals
                  </span>
                  <Badge tone="success">{wcSlots} U-20 WC berths</Badge>
                </div>
                <h4 className="text-sm font-semibold text-[var(--text)]">
                  FIFA U-20 World Cup {u20Year} (48 teams)
                </h4>
                <p className="text-xs leading-5 text-[var(--muted)]">
                  Qualified nations join 1–4 host nations at the 48-team FIFA U-20 World Cup {u20Year}. Starting next season, continental U-20 finals feed future editions.
                </p>
                <Link
                  to="/competitions/competition:fifa-u20-world-cup"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
                >
                  Open FIFA U-20 World Cup
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </Card>
        </div>
      );
    }

    return (
      <div className="space-y-6">
        <Card title={`${competition.name} → ${meta.label}`}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                  Stage 1 · Qualifiers
                </span>
                <Badge tone={qualDone ? 'success' : 'info'}>{qualDone ? 'Complete' : 'In progress'}</Badge>
              </div>
              <h4 className="text-sm font-semibold text-[var(--text)]">{competition.name}</h4>
              <p className="text-xs leading-5 text-[var(--muted)]">
                {u20qConf === 'OFC'
                  ? 'Stronger OFC nations receive direct byes to the 8-team finals; only the weakest excess OFC teams contest a preliminary play-off (2 weakest teams when 1 excess) or mini-group for the final berth.'
                  : `Non-host ${u20qConf} U-20 teams compete in seeded single round-robin groups during regular-season international breaks to earn the remaining spots in the ${meta.targetTeams}-team finals.`}
              </p>
            </div>

            <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                  Stage 2 · Finals & World Cup Berths
                </span>
                <Badge tone="info">{wcSlots} U-20 WC berths</Badge>
              </div>
              <h4 className="text-sm font-semibold text-[var(--text)]">{meta.label} ({meta.targetTeams} teams)</h4>
              <p className="text-xs leading-5 text-[var(--muted)]">
                Qualified nations join 1–4 random host nations at the even-summer continental finals. The top {wcSlots} advance directly to the 48-team FIFA U-20 World Cup.
              </p>
              <Link
                to={`/competitions/${finalsId}`}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
              >
                Open {meta.label}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  // 0c. Continental U-20 Finals
  const u20ContConf = CONFEDERATION_BY_U20_CONTINENTAL_COMP[competition.id];
  if (u20ContConf) {
    const u20qId = U20Q_COMPETITION_BY_CONFEDERATION[u20ContConf];
    const meta = U20_CONTINENTAL_META[u20ContConf];
    const wcSlots = U20_WORLD_CUP_SLOTS[u20ContConf];
    const summerYear = season.year + 1;
    const lockedCount = cycle?.u20ContinentalQualifiers?.[`${u20ContConf}:${summerYear}`]?.length ?? 0;

    return (
      <div className="space-y-6">
        <Card title={`How teams qualify for ${competition.name}`}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                  Step 1 · Continental Qualifiers
                </span>
                <Badge tone={lockedCount >= meta.targetTeams ? 'success' : 'info'}>
                  {lockedCount >= meta.targetTeams ? 'Complete' : 'Qualifying'}
                </Badge>
              </div>
              <h4 className="text-sm font-semibold text-[var(--text)]">
                {u20ContConf} U-20 Qualifiers
              </h4>
              <p className="text-xs leading-5 text-[var(--muted)]">
                {u20ContConf === 'OFC'
                  ? 'Random 1–4 hosts and higher-ranked OFC nations enter directly; the weakest OFC teams play a preliminary qualifier for the remaining berth(s) in the 8-team finals.'
                  : `1–4 random host nations qualify automatically; all other active ${u20ContConf} U-20 teams compete in qualifiers for the remaining berths in the ${meta.targetTeams}-team tournament.`}
              </p>
              <Link
                to={`/competitions/${u20qId}`}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
              >
                View {u20ContConf} U-20 qualifiers
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                  Step 2 · Road to FIFA U-20 World Cup
                </span>
                <Badge tone="success">{wcSlots} berths</Badge>
              </div>
              <h4 className="text-sm font-semibold text-[var(--text)]">
                48-Team FIFA U-20 World Cup
              </h4>
              <p className="text-xs leading-5 text-[var(--muted)]">
                The top {wcSlots} teams at {competition.name} qualify directly for the next odd-year 48-team FIFA U-20 World Cup (no intercontinental play-offs).
              </p>
              <Link
                to="/competitions/competition:fifa-u20-world-cup"
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
              >
                Open FIFA U-20 World Cup
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  // 1. Confederation WCQ view (pure World Cup qualification)
  const primaryHostConf = hostIds[0]
    ? game.countries[game.nationalTeams?.[hostIds[0]]?.countryId ?? '']?.confederation
    : undefined;
  const wcqConf = CONFEDERATION_BY_WCQ_COMP[competition.id];
  if (wcqConf) {
    const directSlots = getConfederationDirectSlots(wcqConf, hostConfCounts, primaryHostConf);
    const playoffSlots = WORLD_CUP_SLOTS[wcqConf].playoff;
    const stage: WcqStage = cycle?.qualifierStage?.[competition.id] ?? 'round1';
    const badge = stageBadge(stage);
    const steps = buildConfederationSteps(game, wcqConf, directSlots, playoffSlots, stage, isCompressed);

    return (
      <div className="space-y-6">
        <Card title={`Road to World Cup ${targetYear} · ${wcqConf}`}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={badge.tone}>{badge.label}</Badge>
              <span>
                Berths: <strong className="text-[var(--text)]">{directSlots} direct</strong>
                {playoffSlots > 0 ? (
                  <> + <strong className="text-[var(--text)]">{playoffSlots} intercontinental play-off</strong></>
                ) : null}
              </span>
              {hostNames.length > 0 ? (
                <span>· Host{hostNames.length > 1 ? 's' : ''}: {hostNames.join(', ')}</span>
              ) : null}
            </div>
            {isCompressed ? <Badge tone="info">Compressed 2025/26 cycle</Badge> : null}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {steps.map((step, index) => {
              const sBadge = stepBadge(step.status);
              return (
                <div
                  key={step.title}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                        Stage {index + 1}
                      </span>
                      <Badge tone={sBadge.tone}>{sBadge.label}</Badge>
                    </div>
                    <h4 className="text-sm font-semibold text-[var(--text)]">{step.title}</h4>
                    <p className="text-xs font-medium text-[var(--accent)]">{step.subtitle}</p>
                    <p className="text-xs leading-5 text-[var(--muted)]">{step.detail}</p>
                  </div>
                  {step.linkTo && step.linkLabel ? (
                    <Link
                      to={step.linkTo}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
                    >
                      {step.linkLabel}
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  ) : null}
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    );
  }

  // 1b. Confederation Nations League view (feeds Continental Cup on qualifying editions)
  const nlConf = CONFEDERATION_BY_NL_COMP[competition.id];
  if (nlConf) {
    const contCompId = CONTINENTAL_COMPETITION_BY_CONF[nlConf];
    const contMeta = CONTINENTAL_CUP_QUOTA[nlConf];
    const contCompName = game.competitions[contCompId]?.name ?? contMeta.label;
    const fedContinental = getFedContinentalTournament(nlConf, season.year);
    const lockedCount = fedContinental
      ? (cycle?.continentalQualifiersByEdition?.[`${nlConf}:${season.year}`]?.length ?? 0)
      : 0;
    const nextQualYear = season.year + 2;
    const nextQualLabel = `${nextQualYear}/${String(nextQualYear + 1).slice(-2)}`;

    return (
      <div className="space-y-6">
        <Card title={`Continental Qualification · ${contCompName}`}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                  Step 1 · Nations League Group Stage
                </span>
                <Badge tone={!fedContinental ? 'neutral' : lockedCount > 0 ? 'success' : 'info'}>
                  {!fedContinental ? 'Promotion & Finals edition' : lockedCount > 0 ? 'Locked' : 'In progress'}
                </Badge>
              </div>
              <h4 className="text-sm font-semibold text-[var(--text)]">{competition.name}</h4>
              <p className="text-xs leading-5 text-[var(--muted)]">
                {!fedContinental
                  ? `This edition determines League A Finals and Leagues A–D promotion/relegation ahead of the ${nextQualLabel} qualifying edition for ${contCompName}.`
                  : nlConf === 'CONMEBOL'
                    ? 'All 10 CONMEBOL nations qualify for Copa América; Nations League group standings establish seeding across Leagues A–B.'
                    : `Completed Leagues A–D group standings (with direct-promoted lower-tier group winners prioritized ahead of relegated teams) lock the top ${contMeta.targetTeams} berths for ${contMeta.label}.`}
              </p>
            </div>

            <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                  Step 2 · Continental Finals
                </span>
                <Badge tone="success">{contMeta.targetTeams} teams</Badge>
              </div>
              <h4 className="text-sm font-semibold text-[var(--text)]">{contCompName}</h4>
              <p className="text-xs leading-5 text-[var(--muted)]">
                {fedContinental
                  ? `Elected host nation(s) qualify automatically, and the remaining berths for ${contCompName} ${fedContinental.summerYear} go to the highest-ranked nations from ${competition.name}.`
                  : `Promotion into higher tiers during this edition positions teams for automatic qualification in the ${nextQualLabel} Nations League cycle.`}
              </p>
              <Link
                to={`/competitions/${contCompId}`}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
              >
                Open {contCompName}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  // 2. Continental Cup view (qualified via Nations League)
  const contConf = CONFEDERATION_BY_CONTINENTAL_COMP[competition.id];
  if (contConf) {
    const nlCompId = NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION[contConf];
    const contMeta = CONTINENTAL_CUP_QUOTA[contConf];
    const summerYear = season.year + 1;
    const feedingNlYear = getFeedingNationsLeagueYear(summerYear);
    const lockedList = getContinentalQualifiersForSummer(game, contConf, summerYear);
    const isLocked = lockedList.length >= Math.min(contMeta.targetTeams, 4);

    return (
      <div className="space-y-6">
        <Card title={`How teams qualify for ${competition.name}`}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                  Step 1 · Qualifier ({feedingNlYear}/{String(feedingNlYear + 1).slice(-2)})
                </span>
                <Badge tone={isLocked ? 'success' : 'info'}>{isLocked ? 'Complete' : 'In progress'}</Badge>
              </div>
              <h4 className="text-sm font-semibold text-[var(--text)]">
                {contConf} Nations League
              </h4>
              <p className="text-xs leading-5 text-[var(--muted)]">
                {contConf === 'CONMEBOL'
                  ? 'All 10 CONMEBOL nations qualify automatically for Copa América (seeded by CONMEBOL Nations League standings; no guest nations).'
                  : `Elected host nation(s) qualify automatically. All active ${contConf} nations compete in the ${contConf} Nations League (Leagues A–D); group-stage rankings with promotion priority decide the remaining ${contMeta.targetTeams}-team field.`}
              </p>
              <Link
                to={`/competitions/${nlCompId}`}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
              >
                View {contConf} Nations League
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                  Step 2 · Finals
                </span>
                <Badge tone={isLocked ? 'success' : 'info'}>
                  {isLocked ? 'Field locked' : 'Pending Nations League'}
                </Badge>
              </div>
              <h4 className="text-sm font-semibold text-[var(--text)]">
                {competition.name} ({competition.teamCount} teams)
              </h4>
              <p className="text-xs leading-5 text-[var(--muted)]">
                {competition.teamCount === 24
                  ? '6 groups of 4 teams. Top 2 per group plus the 4 best third-placed teams advance to the Round of 16.'
                  : competition.teamCount === 16
                    ? '4 groups of 4 teams. Top 2 per group advance to the Quarter-finals.'
                    : competition.teamCount === 10
                      ? '2 groups of 5 teams. Top 2 per group advance to the Semi-finals.'
                      : '2 groups of 4 teams. Top 2 per group advance to the Semi-finals.'}
              </p>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  // 3. FIFA World Cup / Intercontinental Play-offs overview
  return (
    <div className="space-y-6">
      <Card title={`Road to the FIFA World Cup ${targetYear} (32 Teams)`}>
        <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
          <Globe2 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <span>
            <strong className="text-[var(--text)]">{Math.max(1, hostIds.length)} Host{hostIds.length > 1 ? 's' : ''}</strong>
            {hostNames.length > 0 ? ` (${hostNames.join(', ')})` : ''}
            {' · '}
            <strong className="text-[var(--text)]">{30 - Math.max(1, hostIds.length)} Direct confederation berths</strong>
            {' · '}
            <strong className="text-[var(--text)]">2 Intercontinental Play-off winners</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {CONFEDERATIONS.map((conf) => {
            const wcqCompId = WCQ_COMPETITION_BY_CONFEDERATION[conf];
            const direct = getConfederationDirectSlots(conf, hostConfCounts, primaryHostConf);
            const playoff = WORLD_CUP_SLOTS[conf].playoff;
            const stage = cycle?.qualifierStage?.[wcqCompId] ?? 'round1';
            const badge = stageBadge(stage);
            return (
              <div
                key={conf}
                className="flex flex-col justify-between gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--text)]">{conf}</span>
                    <Badge tone={badge.tone}>{badge.label}</Badge>
                  </div>
                  <p className="text-xs font-medium text-[var(--accent)]">
                    {direct} direct{playoff > 0 ? ` + ${playoff} play-off` : ''}
                  </p>
                  <p className="text-xs leading-5 text-[var(--muted)]">
                    {confederationSummaryLine(conf, direct, playoff)}
                  </p>
                </div>
                <Link
                  to={`/competitions/${wcqCompId}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
                >
                  Open {conf} qualifiers
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
