import { z } from 'zod';
import type { GameState } from './types';
import { SCHEMA_VERSION } from '../lib/version';
import { allowedStrengths } from './clubs';

const idSchema = z.string().min(1);
const dateSchema = z.string().min(1);
const countSchema = z.number().int().min(0);
const amountSchema = z.number().min(0);
const attributeSchema = z.number().min(1).max(99);
const ratingSchema = z.number().min(0).max(10);
const weekSchema = z.number().int().min(1).max(42);
const seasonWeekSchema = z.number().int().min(1).max(34);

const confederationSchema = z.enum(['UEFA', 'CONMEBOL', 'CONCACAF', 'CAF', 'AFC', 'OFC']);
const nationalTeamTierSchema = z.enum(['senior', 'u20']);
const nationalTeamStrengthTierSchema = z.enum(['strong', 'average', 'weak']);
const positionSchema = z.enum(['GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST']);
const formationSchema = z.enum([
  '4-3-3', '4-2-3-1', '4-4-2', '3-5-2', '5-3-2', '4-1-4-1',
  '4-5-1', '4-4-1-1', '4-3-2-1', '4-2-1-3', '4-3-1-2', '5-4-1',
]);
const footSchema = z.enum(['left', 'right', 'both']);
const competitionTypeSchema = z.enum([
  'league',
  'cup',
  'domestic_cup',
  'domestic_super_cup',
  'continental',
  'continental_super_cup',
  'club_world_cup',
  'youth',
  'international_tournament',
  'international_qualifier',
  'international_regional',
  'international_friendly',
  'international_u20',
]);
export const competitionTierSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export const clubStrengthSchema = z.enum(['strong', 'average', 'weak']);
const competitionFormatSchema = z.enum([
  'double_round_robin',
  'single_elimination',
  'continental_league_phase',
  'round_robin',
  'domestic_knockout',
  'single_match_final',
  'youth_knockout',
  'world_cup_32',
  'world_cup_48',
  'group_knockout',
  'u20_groups_of_6',
  'wc_qualifier',
  'u20_qualifier',
  'international_friendly',
]);
const seasonPhaseSchema = z.enum(['regular', 'midseason', 'offseason']);
const fixtureStatusSchema = z.enum(['scheduled', 'completed']);
const fixtureStageSchema = z.enum([
  'preliminary', 'round_of_32', 'league_phase', 'group_stage', 'playoff', 'round_of_16', 'quarter_final', 'semi_final', 'third_place', 'final',
]);
const continentalStageSchema = z.union([fixtureStageSchema, z.literal('complete')]);
const transferTypeSchema = z.enum(['player', 'staff', 'loan']);
const transferWindowSchema = z.enum(['midseason', 'offseason']);
const formResultSchema = z.enum(['W', 'D', 'L']);
const matchEventTypeSchema = z.enum([
  'goal', 'own_goal', 'penalty_goal', 'penalty_miss',
  'yellow_card', 'second_yellow', 'red_card',
  'var_goal_disallowed', 'var_goal_awarded',
  'var_penalty_awarded', 'var_penalty_cancelled',
  'var_red_card', 'var_card_overturned',
  'injury', 'substitution', 'note',
  'half_time', 'full_time', 'extra_time_start', 'extra_time_end',
  'penalty_shootout_goal', 'penalty_shootout_miss', 'penalty_shootout_end',
]);
const staffRoleSchema = z.enum(['head_coach', 'assistant']);
const staffStyleSchema = z.enum(['attacking', 'balanced', 'defensive']);
const strengthSchema = z.union([
  z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5),
]);

const uniqueIdArraySchema = z.array(idSchema).refine(
  (ids) => new Set(ids).size === ids.length,
  { message: 'must contain unique IDs' },
);

export const countrySchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  code: z.string().min(1),
  flagCode: z.string().min(1),
  confederation: confederationSchema,
  strength: strengthSchema,
  fifaRank: z.number().int().min(1).max(300).nullable().optional(),
});

const competitionSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  shortName: z.string().min(1),
  type: competitionTypeSchema,
  countryId: idSchema.nullable(),
  tier: competitionTierSchema.nullable(),
  logo: z.string().nullable(),
  teamCount: countSchema,
  nextTeamCount: z
    .number()
    .int()
    .refine((n) => n === 0 || (n >= 3 && n <= 24), {
      message: 'nextTeamCount must be 0 or between 3 and 24',
    })
    .optional(),
  createdSeasonId: idSchema.optional(),
  format: competitionFormatSchema,
});

const promotionRecordSchema = z.object({
  seasonId: idSchema,
  fromCompetitionId: idSchema,
  toCompetitionId: idSchema,
  type: z.enum(['promoted', 'relegated']),
});

const clubSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  shortName: z.string().min(1),
  countryId: idSchema,
  city: z.string().min(1),
  stadium: z.string().min(1),
  capacity: countSchema,
  founded: countSchema,
  colors: z.object({
    primary: z.string().min(1),
    secondary: z.string().min(1),
  }),
  logo: z.string().nullable(),
  reputation: z.number().min(0).max(100),
  transferBudget: amountSchema,
  wageBudget: amountSchema,
  competitionId: idSchema,
  tier: competitionTierSchema,
  strength: clubStrengthSchema.optional(),
  nextCompetitionId: idSchema.optional(),
  promotionHistory: z.array(promotionRecordSchema),
});

const playerAttributesSchema = z.object({
  pace: attributeSchema,
  shooting: attributeSchema,
  passing: attributeSchema,
  dribbling: attributeSchema,
  defending: attributeSchema,
  physical: attributeSchema,
  goalkeeping: attributeSchema,
  potential: attributeSchema,
});

const injurySchema = z.object({
  type: z.string().min(1),
  weeksOut: z.number().int().min(0),
  occurredWeek: z.number().int().min(0).max(42),
});

const playerSeasonStatsSchema = z.object({
  appearances: countSchema,
  goals: countSchema,
  assists: countSchema,
  yellowCards: countSchema,
  redCards: countSchema,
  minutes: countSchema,
  ratingSum: amountSchema,
});

const playerClubHistorySchema = z.object({
  seasonId: idSchema,
  clubId: idSchema,
  isLoan: z.boolean().optional(),
  appearances: countSchema,
  goals: countSchema,
  assists: countSchema,
  ratingSum: amountSchema.optional(),
});

const playerTransferHistorySchema = z.object({
  transferId: idSchema,
  seasonId: idSchema,
  fromClubId: idSchema.nullable(),
  toClubId: idSchema.nullable(),
  fee: amountSchema,
});

const playerLoanSchema = z.object({
  fromClubId: idSchema,
  untilSeason: z.number().int().min(1900).max(2200),
  transferId: idSchema,
});

const playerSchema = z.object({
  id: idSchema,
  clubId: idSchema.nullable(),
  squad: z.enum(['senior', 'u19']).optional(),
  retired: z.boolean(),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  displayName: z.string().min(1),
  fullName: z.string().min(1),
  birthDate: dateSchema,
  nationalityId: idSchema,
  secondNationalityId: idSchema.optional(),
  birthCountryId: idSchema,
  naturalized: z.boolean(),
  residencyCountryId: idSchema.optional(),
  residencySeasons: countSchema.optional(),
  position: positionSchema,
  secondaryPositions: z.array(positionSchema),
  foot: footSchema,
  heightCm: countSchema,
  weightKg: countSchema,
  attributes: playerAttributesSchema,
  value: amountSchema,
  salary: amountSchema,
  contractUntilSeason: z.number().int().min(1900).max(2200),
  form: z.number().min(0).max(100),
  morale: z.number().min(0).max(100),
  fitness: z.number().min(0).max(100),
  injuryProneness: z.number().min(0).max(100),
  discipline: z.number().min(0).max(100),
  injury: injurySchema.nullable(),
  injuryHistory: z.array(injurySchema),
  suspensionMatches: countSchema,
  internationalSuspensionMatches: countSchema.optional(),
  internationalCaps: countSchema.optional(),
  internationalGoals: countSchema.optional(),
  internationalAssists: countSchema.optional(),
  u20Caps: countSchema.optional(),
  u20Goals: countSchema.optional(),
  u20Assists: countSchema.optional(),
  capTiedCountryId: idSchema.nullable().optional(),
  seasonStats: playerSeasonStatsSchema,
  clubHistory: z.array(playerClubHistorySchema),
  transferHistory: z.array(playerTransferHistorySchema),
  loan: playerLoanSchema.optional(),
});

const staffAttributesSchema = z.object({
  tactics: attributeSchema,
  motivation: attributeSchema,
  youth: attributeSchema,
  negotiation: attributeSchema,
});

const staffClubHistorySchema = z.object({
  seasonId: idSchema,
  clubId: idSchema,
  role: staffRoleSchema,
});

const staffNationalTeamHistorySchema = z.object({
  seasonId: idSchema,
  nationalTeamId: idSchema,
  role: staffRoleSchema,
});

const staffSchema = z.object({
  id: idSchema,
  clubId: idSchema.nullable(),
  nationalTeamId: idSchema.nullable().optional(),
  retired: z.boolean(),
  role: staffRoleSchema,
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  displayName: z.string().min(1),
  fullName: z.string().min(1),
  birthDate: dateSchema,
  nationalityId: idSchema,
  attributes: staffAttributesSchema,
  preferredFormation: formationSchema,
  style: staffStyleSchema,
  salary: amountSchema,
  contractUntilSeason: z.number().int().min(1900).max(2200),
  clubHistory: z.array(staffClubHistorySchema),
  nationalTeamHistory: z.array(staffNationalTeamHistorySchema).optional(),
});

const nationalTeamHonorSchema = z.object({
  seasonId: idSchema,
  year: z.number().int().min(2000).max(2200),
  competitionId: idSchema,
  competitionName: z.string().min(1),
  placement: z.enum(['winner', 'runner_up', 'third_place']),
});

const nationalTeamSchema = z.object({
  id: idSchema,
  countryId: idSchema,
  tier: nationalTeamTierSchema,
  active: z.boolean(),
  fifaPoints: z.number().min(0),
  fifaRank: z.number().int().min(1).max(300),
  previousFifaRank: z.number().int().min(1).max(300),
  strengthTier: nationalTeamStrengthTierSchema,
  headCoachId: idSchema.nullable(),
  assistantCoachId: idSchema.nullable(),
  squadPlayerIds: uniqueIdArraySchema,
  form: z.array(formResultSchema),
  honors: z.array(nationalTeamHonorSchema),
  stadium: z.string().optional(),
  city: z.string().optional(),
});

const refereeSchema = z.object({
  id: idSchema,
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  displayName: z.string().min(1),
  fullName: z.string().min(1),
  birthDate: dateSchema,
  nationalityId: idSchema,
  strictness: z.number().min(0).max(100),
  consistency: z.number().min(0).max(100),
  matches: countSchema,
  yellowCards: countSchema,
  redCards: countSchema,
  penalties: countSchema,
});

const standingSchema = z.object({
  competitionId: idSchema,
  clubId: idSchema,
  group: z.string().optional(),
  played: countSchema,
  won: countSchema,
  drawn: countSchema,
  lost: countSchema,
  goalsFor: countSchema,
  goalsAgainst: countSchema,
  points: countSchema,
  form: z.array(formResultSchema),
});

const fixtureSchema = z.object({
  id: idSchema,
  seasonId: idSchema,
  competitionId: idSchema,
  week: weekSchema,
  round: z.number().int().positive(),
  date: dateSchema,
  homeClubId: idSchema,
  awayClubId: idSchema,
  status: fixtureStatusSchema,
  homeScore: countSchema.nullable(),
  awayScore: countSchema.nullable(),
  matchId: idSchema.nullable(),
  stage: fixtureStageSchema.nullable(),
  leg: z.union([z.literal(1), z.literal(2)]).nullable(),
  group: z.string().optional(),
  isInternational: z.boolean().optional(),
  isNeutralVenue: z.boolean().optional(),
  venueHostId: idSchema.optional(),
  venueStadium: z.string().min(1).optional(),
  venueCity: z.string().min(1).optional(),
  wcqRound: z.union([z.literal(1), z.literal(2)]).optional(),
}).superRefine((fixture, ctx) => {
  if (fixture.homeClubId === fixture.awayClubId) {
    ctx.addIssue({
      code: 'custom',
      message: 'homeClubId and awayClubId must differ',
      path: ['awayClubId'],
    });
  }
});

const lineupAbsenceSchema = z.object({
  playerId: idSchema,
  reason: z.enum(['injured', 'suspended']),
  detail: z.string().min(1),
});

const lineupSchema = z.object({
  formation: formationSchema,
  starters: z.array(idSchema).length(11),
  // A depleted squad can name fewer than seven substitutes; the engine
  // deliberately records the short bench rather than inventing players.
  bench: z.array(idSchema).max(7),
  captainId: idSchema,
  absences: z.array(lineupAbsenceSchema).optional(),
}).superRefine((lineup, ctx) => {
  const allIds = [...lineup.starters, ...lineup.bench];
  if (new Set(allIds).size !== allIds.length) {
    ctx.addIssue({
      code: 'custom',
      message: 'starters and bench must not contain duplicate players',
      path: ['starters'],
    });
  }
  if (!lineup.starters.includes(lineup.captainId)) {
    ctx.addIssue({
      code: 'custom',
      message: 'captainId must be one of the starters',
      path: ['captainId'],
    });
  }
});

const matchStatsSchema = z.object({
  possession: z.number().min(0).max(100),
  shots: countSchema,
  shotsOnTarget: countSchema,
  corners: countSchema,
  fouls: countSchema,
  offsides: countSchema,
  yellowCards: countSchema,
  redCards: countSchema,
  xg: amountSchema,
});

const stoppageMinuteSchema = z.number().int().min(1).max(15);

const matchEventSchema = z.object({
  id: idSchema,
  minute: z.number().int().min(1).max(120),
  stoppageMinute: stoppageMinuteSchema.optional(),
  type: matchEventTypeSchema,
  clubId: idSchema.optional(),
  playerId: idSchema.optional(),
  relatedPlayerId: idSchema.optional(),
  detail: z.string().optional(),
  scoreAfter: z.object({
    home: countSchema,
    away: countSchema,
  }).optional(),
  shootoutKick: z.number().int().min(1).optional(),
});

const matchAddedTimeSchema = z.object({
  firstHalf: stoppageMinuteSchema,
  secondHalf: stoppageMinuteSchema,
  extraFirstHalf: stoppageMinuteSchema.optional(),
  extraSecondHalf: stoppageMinuteSchema.optional(),
});

const matchSchema = z.object({
  id: idSchema,
  fixtureId: idSchema,
  competitionId: idSchema,
  week: weekSchema,
  date: dateSchema,
  homeClubId: idSchema,
  awayClubId: idSchema,
  homeScore: countSchema,
  awayScore: countSchema,
  homePenaltyScore: countSchema.nullable(),
  awayPenaltyScore: countSchema.nullable(),
  duration: z.union([z.literal(90), z.literal(120)]),
  status: z.literal('completed'),
  homeLineup: lineupSchema,
  awayLineup: lineupSchema,
  homeCoachId: idSchema,
  awayCoachId: idSchema,
  homeAssistantCoachId: idSchema.optional(),
  awayAssistantCoachId: idSchema.optional(),
  refereeId: idSchema,
  events: z.array(matchEventSchema),
  stats: z.object({
    home: matchStatsSchema,
    away: matchStatsSchema,
  }),
  playerRatings: z.record(z.string(), ratingSchema),
  addedTime: matchAddedTimeSchema.optional(),
}).superRefine((match, ctx) => {
  if (match.homeClubId === match.awayClubId) {
    ctx.addIssue({
      code: 'custom',
      message: 'homeClubId and awayClubId must differ',
      path: ['awayClubId'],
    });
  }
});

const transferSchema = z.object({
  id: idSchema,
  seasonId: idSchema,
  type: transferTypeSchema,
  window: transferWindowSchema,
  week: weekSchema,
  playerId: idSchema.optional(),
  staffId: idSchema.optional(),
  fromClubId: idSchema.nullable(),
  toClubId: idSchema.nullable(),
  fromNationalTeamId: idSchema.nullable().optional(),
  toNationalTeamId: idSchema.nullable().optional(),
  fee: amountSchema,
  salary: amountSchema,
  loanUntilSeason: z.number().int().min(1900).max(2200).optional(),
}).superRefine((transfer, ctx) => {
  if (!transfer.playerId && !transfer.staffId) {
    ctx.addIssue({
      code: 'custom',
      message: 'transfer needs a playerId or staffId',
      path: ['playerId'],
    });
  }
  if (transfer.type === 'player' && !transfer.playerId) {
    ctx.addIssue({
      code: 'custom',
      message: 'player transfer needs a playerId',
      path: ['playerId'],
    });
  }
  if (transfer.type === 'staff' && !transfer.staffId) {
    ctx.addIssue({
      code: 'custom',
      message: 'staff transfer needs a staffId',
      path: ['staffId'],
    });
  }
  if (transfer.type === 'loan' && (!transfer.playerId || transfer.loanUntilSeason === undefined)) {
    ctx.addIssue({
      code: 'custom',
      message: 'loan transfer needs a playerId and loanUntilSeason',
      path: ['playerId'],
    });
  }
  if (transfer.type !== 'loan' && transfer.loanUntilSeason !== undefined) {
    ctx.addIssue({
      code: 'custom',
      message: 'only loan transfers may set loanUntilSeason',
      path: ['loanUntilSeason'],
    });
  }
});

const seasonSchema = z.object({
  id: idSchema,
  year: z.number().int().min(2000).max(2200),
  currentWeek: seasonWeekSchema,
  phase: seasonPhaseSchema,
  midseasonWeek: z.number().int().min(0).max(4).default(0),
  offseasonWeek: z.number().int().min(0).max(8),
  competitionClubs: z.record(z.string(), z.array(idSchema)),
  continentalStages: z.record(z.string(), continentalStageSchema),
  nationalCoachReviewedTournaments: uniqueIdArraySchema.optional(),
  nationalCoachReviewedWindows: z.array(transferWindowSchema).optional(),
  tournamentHosts: z.record(z.string(), z.array(idSchema)).optional(),
  tournamentDraws: z.record(z.string(), z.object({
    hosts: z.array(idSchema),
    pots: z.array(z.array(idSchema)).optional(),
    groups: z.record(z.string(), z.array(idSchema)),
  })).optional(),
  fixtures: z.array(fixtureSchema),
  standings: z.record(z.string(), z.array(standingSchema)),
  matches: z.record(z.string(), matchSchema),
  transfers: z.array(transferSchema),
  freeAgentPlayerIds: uniqueIdArraySchema,
  freeAgentStaffIds: uniqueIdArraySchema,
}).superRefine((season, ctx) => {
  const fixtureIds = new Set<string>();
  for (const fixture of season.fixtures) {
    if (fixtureIds.has(fixture.id)) {
      ctx.addIssue({
        code: 'custom',
        message: `duplicate fixture id ${fixture.id}`,
        path: ['fixtures'],
      });
    }
    fixtureIds.add(fixture.id);
  }

  const transferIds = new Set<string>();
  for (const transfer of season.transfers) {
    if (transferIds.has(transfer.id)) {
      ctx.addIssue({
        code: 'custom',
        message: `duplicate transfer id ${transfer.id}`,
        path: ['transfers'],
      });
    }
    transferIds.add(transfer.id);
  }
});

export const worldTemplateSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  updatedAt: dateSchema,
  countries: z.record(z.string(), countrySchema),
  competitions: z.record(z.string(), competitionSchema),
  clubs: z.record(z.string(), clubSchema),
});

const internationalCycleSchema = z.object({
  targetWorldCupYear: z.number().int().min(2026).max(2300),
  worldCupHostId: idSchema.nullable(),
  worldCupHostIds: z.array(idSchema).optional(),
  lastHostConfederationIndex: z.number().int().min(-1).max(10),
  qualifierStandings: z.record(z.string(), z.array(standingSchema)),
  qualifierGroups: z.record(z.string(), z.record(z.string(), z.array(idSchema))),
  qualifierStage: z.record(z.string(), z.enum(['round1', 'round2', 'playoff', 'complete'])).optional(),
  qualifierRound1Groups: z.record(z.string(), z.record(z.string(), z.array(idSchema))).optional(),
  qualifierRound1Standings: z.record(z.string(), z.array(standingSchema)).optional(),
  qualifierRound2Groups: z.record(z.string(), z.record(z.string(), z.array(idSchema))).optional(),
  qualifierRound2Standings: z.record(z.string(), z.array(standingSchema)).optional(),
  qualifierDirectQualified: z.record(z.string(), z.array(idSchema)).optional(),
  qualifierPlayoffCandidate: z.record(z.string(), idSchema).optional(),
  continentalQualifiers: z.record(z.string(), z.array(idSchema)).optional(),
  playoffParticipants: z.array(idSchema),
  playoffWinners: z.array(idSchema),
  completedTournaments: z.record(z.string(), idSchema),
  u20Qualifiers: z.record(z.string(), z.array(idSchema)).optional(),
  u20ContinentalQualifiers: z.record(z.string(), z.array(idSchema)).optional(),
});

const awardEntrySchema = z.object({
  personId: idSchema,
  score: z.number().finite(),
  detail: z.string(),
});

const seasonAwardsSchema = z.object({
  seasonId: idSchema,
  year: z.number().int(),
  ballonDor: z.array(awardEntrySchema),
  goldenBoot: z.array(awardEntrySchema),
  youngPlayer: z.array(awardEntrySchema),
  bestGoalkeeper: z.array(awardEntrySchema),
  managerOfYear: z.array(awardEntrySchema),
  legends: z.array(awardEntrySchema),
  legendTopScorer: z.array(awardEntrySchema),
});

const tournamentXIEntrySchema = z.object({
  playerId: idSchema,
  position: positionSchema,
  score: z.number().finite(),
  detail: z.string(),
  clubId: idSchema.optional(),
});

const tournamentXISchema = z.object({
  seasonId: idSchema,
  competitionId: idSchema,
  formation: formationSchema,
  players: z.array(tournamentXIEntrySchema),
});

const gameStateObjectSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  seed: z.string().min(1),
  createdAt: dateSchema,
  updatedAt: dateSchema,
  countries: z.record(z.string(), countrySchema),
  competitions: z.record(z.string(), competitionSchema),
  clubs: z.record(z.string(), clubSchema),
  nationalTeams: z.record(z.string(), nationalTeamSchema).optional(),
  internationalCycle: internationalCycleSchema.optional(),
  players: z.record(z.string(), playerSchema),
  staff: z.record(z.string(), staffSchema),
  referees: z.record(z.string(), refereeSchema),
  seasons: z.array(seasonSchema).min(1),
  currentSeasonId: idSchema,
  awards: z.record(z.string(), seasonAwardsSchema).optional(),
  teamOfTournament: z.record(z.string(), z.record(z.string(), tournamentXISchema)).optional(),
});

export const gameStateSchema = gameStateObjectSchema.superRefine((state, ctx) => {
  const maps: Array<[string, Record<string, { id: string }>]> = [
    ['countries', state.countries],
    ['competitions', state.competitions],
    ['clubs', state.clubs],
    ['players', state.players],
    ['staff', state.staff],
    ['referees', state.referees],
  ];
  for (const [mapName, map] of maps) {
    for (const [key, entity] of Object.entries(map)) {
      if (key !== entity.id) {
        ctx.addIssue({
          code: 'custom',
          message: `record key ${key} does not match id ${entity.id}`,
          path: [mapName, key],
        });
      }
    }
  }

  if (!state.seasons.some((season) => season.id === state.currentSeasonId)) {
    ctx.addIssue({
      code: 'custom',
      message: `currentSeasonId ${state.currentSeasonId} does not match any season`,
      path: ['currentSeasonId'],
    });
  }
});

export interface ExportEnvelope {
  schemaVersion: typeof SCHEMA_VERSION;
  appVersion: string;
  exportedAt: string;
  seed: string;
  career: GameState;
}

export const exportEnvelopeSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  appVersion: z.string().min(1),
  exportedAt: z.string().min(1),
  seed: z.string().min(1),
  career: gameStateSchema,
});

export class ImportValidationError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    const allIssues = issues.length > 0 ? [...issues] : ['Import validation failed.'];
    super(allIssues.slice(0, 5).join('; '));
    this.name = 'ImportValidationError';
    this.issues = allIssues;
  }
}

function formatZodIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join('.') : 'career';
    return `${path}: ${issue.message}`;
  });
}

export function createExportEnvelope(
  state: GameState,
  appVersion: string,
  exportedAt = new Date().toISOString(),
): ExportEnvelope {
  return {
    schemaVersion: SCHEMA_VERSION,
    appVersion,
    exportedAt,
    seed: state.seed,
    career: state,
  };
}

export interface ImportSummary {
  seed: string;
  seasonId: string;
  seasonYear: number;
  week: number;
  phase: 'regular' | 'midseason' | 'offseason';
  clubs: number;
  players: number;
  competitions: number;
  exportedAt: string;
  appVersion: string;
  bytes: number;
}

export interface ImportPreview {
  envelope: ExportEnvelope;
  summary: ImportSummary;
}

export function assertReferentialIntegrity(state: GameState): void {
  const issues: string[] = [];
  const add = (message: string): void => {
    issues.push(message);
  };

  const countryIds = new Set(Object.keys(state.countries));
  const competitionIds = new Set(Object.keys(state.competitions));
  const clubIds = new Set(Object.keys(state.clubs));
  const nationalTeamIds = new Set(Object.keys(state.nationalTeams ?? {}));
  const teamIds = new Set<string>([...clubIds, ...nationalTeamIds]);
  const playerIds = new Set(Object.keys(state.players));
  const staffIds = new Set(Object.keys(state.staff));
  const refereeIds = new Set(Object.keys(state.referees));

  const checkMapKeys = <T extends { id: string }>(name: string, map: Record<string, T>): void => {
    for (const [key, entity] of Object.entries(map)) {
      if (key !== entity.id) add(`${name}.${key}: record key does not match id ${entity.id}`);
    }
  };

  checkMapKeys('countries', state.countries);
  checkMapKeys('competitions', state.competitions);
  checkMapKeys('clubs', state.clubs);
  if (state.nationalTeams) {
    checkMapKeys('nationalTeams', state.nationalTeams);
  }
  checkMapKeys('players', state.players);
  checkMapKeys('staff', state.staff);
  checkMapKeys('referees', state.referees);

  const checkCountry = (id: string | null | undefined, context: string): void => {
    if (id !== null && id !== undefined && !countryIds.has(id)) add(`${context}: ${id} does not exist`);
  };
  const checkClub = (id: string | null, context: string): void => {
    if (id !== null && !clubIds.has(id)) add(`${context}: ${id} does not exist`);
  };
  const checkCompetition = (id: string | null, context: string): void => {
    if (id !== null && !competitionIds.has(id)) add(`${context}: ${id} does not exist`);
  };

  for (const [id, player] of Object.entries(state.players)) {
    checkClub(player.clubId, `players.${id}.clubId`);
    checkCountry(player.nationalityId, `players.${id}.nationalityId`);
    checkCountry(player.secondNationalityId, `players.${id}.secondNationalityId`);
    checkCountry(player.birthCountryId, `players.${id}.birthCountryId`);
    checkCountry(player.residencyCountryId, `players.${id}.residencyCountryId`);
  }

  for (const [id, staff] of Object.entries(state.staff)) {
    checkClub(staff.clubId, `staff.${id}.clubId`);
    checkCountry(staff.nationalityId, `staff.${id}.nationalityId`);
  }

  for (const [id, referee] of Object.entries(state.referees)) {
    checkCountry(referee.nationalityId, `referees.${id}.nationalityId`);
  }

  for (const [id, club] of Object.entries(state.clubs)) {
    checkCompetition(club.competitionId, `clubs.${id}.competitionId`);
    checkCountry(club.countryId, `clubs.${id}.countryId`);

    if (club.strength !== undefined) {
      const allowed = allowedStrengths(club.tier);
      if (!allowed.includes(club.strength)) {
        add(`clubs.${id}.strength: strength ${club.strength} is not allowed in tier ${club.tier}`);
      }
    }

    if (club.nextCompetitionId !== undefined && club.nextCompetitionId !== null) {
      const targetCompetition = state.competitions[club.nextCompetitionId];
      if (!targetCompetition) {
        add(`clubs.${id}.nextCompetitionId: ${club.nextCompetitionId} does not exist`);
      } else {
        if (targetCompetition.type !== 'league') {
          add(`clubs.${id}.nextCompetitionId: ${club.nextCompetitionId} must be a league`);
        }
        if (targetCompetition.tier === null) {
          add(`clubs.${id}.nextCompetitionId: ${club.nextCompetitionId} must have a non-null tier`);
        } else if (club.strength !== undefined) {
          const targetAllowed = allowedStrengths(targetCompetition.tier);
          if (!targetAllowed.includes(club.strength)) {
            add(
              `clubs.${id}.strength: strength ${club.strength} is not allowed in nextCompetitionId tier ${targetCompetition.tier}`,
            );
          }
        }
      }
    }
  }

  const leagueTiersByCountry = new Set<string>();
  for (const [id, competition] of Object.entries(state.competitions)) {
    checkCountry(competition.countryId, `competitions.${id}.countryId`);

    if (competition.type === 'league' && competition.countryId !== null && competition.tier !== null) {
      const countryTierKey = `${competition.countryId}:${competition.tier}`;
      if (leagueTiersByCountry.has(countryTierKey)) {
        add(
          `competitions.${id}: duplicate league for country ${competition.countryId} and tier ${competition.tier}`,
        );
      }
      leagueTiersByCountry.add(countryTierKey);
    }

    if (competition.createdSeasonId) {
      if (!state.seasons.some((season) => season.id === competition.createdSeasonId)) {
        add(
          `competitions.${id}.createdSeasonId: ${competition.createdSeasonId} does not exist in seasons`,
        );
      }
    }
  }

  const seasonIds = new Set<string>();
  for (const season of state.seasons) {
    if (seasonIds.has(season.id)) add(`seasons: duplicate season id ${season.id}`);
    seasonIds.add(season.id);
  }
  const currentSeasons = state.seasons.filter((season) => season.id === state.currentSeasonId);
  if (currentSeasons.length !== 1) {
    add(`currentSeasonId: ${state.currentSeasonId} must match exactly one season, found ${currentSeasons.length}`);
  }

  const globalFixtureIds = new Set<string>();
  const globalMatchIds = new Set<string>();

  for (const season of state.seasons) {
    const domesticAppearances = new Map<string, string[]>();
    const cupAppearances = new Map<string, string[]>();
    const continentalAppearances = new Map<string, string[]>();

    for (const [competitionId, clubIdsInCompetition] of Object.entries(season.competitionClubs)) {
      const competition = state.competitions[competitionId];
      if (!competition) {
        add(`seasons.${season.id}.competitionClubs.${competitionId}: competition does not exist`);
        continue;
      }
      if (
        competition.type === 'league' &&
        season.id === state.currentSeasonId &&
        clubIdsInCompetition.length !== competition.teamCount
      ) {
        add(
          `seasons.${season.id}.competitionClubs.${competitionId}: expected ${competition.teamCount} clubs, got ${clubIdsInCompetition.length}`,
        );
      }

      const seenClubs = new Set<string>();
      for (const clubId of clubIdsInCompetition) {
        if (seenClubs.has(clubId)) {
          add(`seasons.${season.id}.competitionClubs.${competitionId}: duplicate club ${clubId}`);
        }
        seenClubs.add(clubId);
        if (!teamIds.has(clubId)) {
          add(`seasons.${season.id}.competitionClubs.${competitionId}: club ${clubId} does not exist`);
          continue;
        }
        if (competition.type === 'league') {
          const appearances = domesticAppearances.get(clubId) ?? [];
          appearances.push(competitionId);
          domesticAppearances.set(clubId, appearances);
        } else if (competition.type === 'domestic_cup' || competition.type === 'cup') {
          const appearances = cupAppearances.get(clubId) ?? [];
          appearances.push(competitionId);
          cupAppearances.set(clubId, appearances);
        } else if (competition.type === 'continental') {
          const appearances = continentalAppearances.get(clubId) ?? [];
          appearances.push(competitionId);
          continentalAppearances.set(clubId, appearances);
        }
      }
    }

    for (const competition of Object.values(state.competitions)) {
      if (competition.type === 'league') {
        let isRequired = true;
        if (competition.createdSeasonId) {
          const createdSeason = state.seasons.find((s) => s.id === competition.createdSeasonId);
          if (createdSeason) {
            isRequired = season.year >= createdSeason.year;
          } else {
            isRequired = false;
          }
        }
        if (isRequired && !(competition.id in season.competitionClubs)) {
          add(`seasons.${season.id}.competitionClubs: missing domestic competition ${competition.id}`);
        }
      }
    }
    for (const [clubId, competitionIdsForClub] of domesticAppearances) {
      if (competitionIdsForClub.length > 1) {
        add(`seasons.${season.id}: club ${clubId} appears in multiple domestic competitions`);
      }
    }
    for (const [clubId, competitionIdsForClub] of cupAppearances) {
      if (competitionIdsForClub.length > 1) {
        add(`seasons.${season.id}: club ${clubId} appears in multiple domestic cups`);
      }
    }
    for (const [clubId, competitionIdsForClub] of continentalAppearances) {
      if (competitionIdsForClub.length > 1) {
        add(`seasons.${season.id}: club ${clubId} appears in multiple continental competitions`);
      }
    }

    for (const competitionId of Object.keys(season.continentalStages)) {
      if (!competitionIds.has(competitionId)) {
        add(`seasons.${season.id}.continentalStages.${competitionId}: competition does not exist`);
      }
    }

    const fixtureById = new Map<string, (typeof season.fixtures)[number]>();
    for (const fixture of season.fixtures) {
      if (globalFixtureIds.has(fixture.id)) add(`fixtures: duplicate id ${fixture.id}`);
      globalFixtureIds.add(fixture.id);
      if (fixtureById.has(fixture.id)) add(`seasons.${season.id}.fixtures: duplicate id ${fixture.id}`);
      fixtureById.set(fixture.id, fixture);

      if (fixture.seasonId !== season.id) {
        add(`fixtures.${fixture.id}.seasonId: ${fixture.seasonId} does not match ${season.id}`);
      }
      if (!competitionIds.has(fixture.competitionId)) {
        add(`fixtures.${fixture.id}.competitionId: ${fixture.competitionId} does not exist`);
      }
      if (!teamIds.has(fixture.homeClubId)) {
        add(`fixtures.${fixture.id}.homeClubId: ${fixture.homeClubId} does not exist`);
      }
      if (!teamIds.has(fixture.awayClubId)) {
        add(`fixtures.${fixture.id}.awayClubId: ${fixture.awayClubId} does not exist`);
      }
      if (fixture.status === 'completed') {
        if (!fixture.matchId) {
          add(`fixtures.${fixture.id}: completed fixture has no matchId`);
        } else if (!season.matches[fixture.matchId]) {
          add(`fixtures.${fixture.id}.matchId: ${fixture.matchId} does not exist`);
        }
      } else if (fixture.matchId !== null) {
        add(`fixtures.${fixture.id}: scheduled fixture has a matchId`);
      }
    }

    for (const [competitionId, rows] of Object.entries(season.standings)) {
      if (!competitionIds.has(competitionId)) {
        add(`seasons.${season.id}.standings.${competitionId}: competition does not exist`);
      }
      const seenClubs = new Set<string>();
      for (const row of rows) {
        if (row.competitionId !== competitionId) {
          add(`standings.${competitionId}.${row.clubId}.competitionId: ${row.competitionId} does not match`);
        }
        if (!teamIds.has(row.clubId)) {
          add(`standings.${competitionId}.${row.clubId}: club does not exist`);
        }
        if (seenClubs.has(row.clubId)) {
          add(`standings.${competitionId}: duplicate club ${row.clubId}`);
        }
        seenClubs.add(row.clubId);
      }
    }

    const checkLineup = (lineup: { starters: string[]; bench: string[] }, context: string): void => {
      for (const playerId of [...lineup.starters, ...lineup.bench]) {
        if (!playerIds.has(playerId)) add(`${context}: player ${playerId} does not exist`);
      }
    };

    for (const [matchKey, match] of Object.entries(season.matches)) {
      if (matchKey !== match.id) add(`matches.${matchKey}: record key does not match id ${match.id}`);
      if (globalMatchIds.has(match.id)) add(`matches: duplicate id ${match.id}`);
      globalMatchIds.add(match.id);

      const fixture = fixtureById.get(match.fixtureId);
      if (!fixture) {
        add(`matches.${match.id}.fixtureId: ${match.fixtureId} does not exist`);
      } else {
        if (fixture.matchId !== match.id) {
          add(`matches.${match.id}.fixtureId: fixture ${fixture.id} points to ${fixture.matchId ?? 'no match'}`);
        }
        if (fixture.homeClubId !== match.homeClubId || fixture.awayClubId !== match.awayClubId) {
          add(`matches.${match.id}: clubs do not match fixture ${fixture.id}`);
        }
        if (fixture.competitionId !== match.competitionId) {
          add(`matches.${match.id}.competitionId: does not match fixture ${fixture.id}`);
        }
      }

      if (!competitionIds.has(match.competitionId)) {
        add(`matches.${match.id}.competitionId: ${match.competitionId} does not exist`);
      }
      if (!teamIds.has(match.homeClubId)) add(`matches.${match.id}.homeClubId: club does not exist`);
      if (!teamIds.has(match.awayClubId)) add(`matches.${match.id}.awayClubId: club does not exist`);
      if (!refereeIds.has(match.refereeId)) add(`matches.${match.id}.refereeId: referee does not exist`);
      if (!staffIds.has(match.homeCoachId)) add(`matches.${match.id}.homeCoachId: staff does not exist`);
      if (!staffIds.has(match.awayCoachId)) add(`matches.${match.id}.awayCoachId: staff does not exist`);
      if (match.homeAssistantCoachId && !staffIds.has(match.homeAssistantCoachId)) add(`matches.${match.id}.homeAssistantCoachId: staff does not exist`);
      if (match.awayAssistantCoachId && !staffIds.has(match.awayAssistantCoachId)) add(`matches.${match.id}.awayAssistantCoachId: staff does not exist`);

      checkLineup(match.homeLineup, `matches.${match.id}.homeLineup`);
      checkLineup(match.awayLineup, `matches.${match.id}.awayLineup`);

      for (const event of match.events) {
        if (event.clubId && !teamIds.has(event.clubId)) {
          add(`matches.${match.id}.events.${event.id}.clubId: club does not exist`);
        }
        if (event.playerId && !playerIds.has(event.playerId)) {
          add(`matches.${match.id}.events.${event.id}.playerId: player ${event.playerId} does not exist`);
        }
        if (event.relatedPlayerId && !playerIds.has(event.relatedPlayerId)) {
          add(`matches.${match.id}.events.${event.id}.relatedPlayerId: player ${event.relatedPlayerId} does not exist`);
        }
      }

      for (const playerId of Object.keys(match.playerRatings)) {
        if (!playerIds.has(playerId)) {
          add(`matches.${match.id}.playerRatings: player ${playerId} does not exist`);
        }
      }
    }

    const transferIds = new Set<string>();
    for (const transfer of season.transfers) {
      if (transferIds.has(transfer.id)) add(`seasons.${season.id}.transfers: duplicate id ${transfer.id}`);
      transferIds.add(transfer.id);
      if (transfer.seasonId !== season.id) {
        add(`transfers.${transfer.id}.seasonId: ${transfer.seasonId} does not match ${season.id}`);
      }
      if (!transfer.playerId && !transfer.staffId) {
        add(`transfers.${transfer.id}: needs a playerId or staffId`);
      }
      if (transfer.type === 'player' && !transfer.playerId) {
        add(`transfers.${transfer.id}: player transfer needs a playerId`);
      }
      if (transfer.type === 'staff' && !transfer.staffId) {
        add(`transfers.${transfer.id}: staff transfer needs a staffId`);
      }
      if (transfer.playerId && !playerIds.has(transfer.playerId)) {
        add(`transfers.${transfer.id}.playerId: ${transfer.playerId} does not exist`);
      }
      if (transfer.staffId && !staffIds.has(transfer.staffId)) {
        add(`transfers.${transfer.id}.staffId: ${transfer.staffId} does not exist`);
      }
      checkClub(transfer.fromClubId, `transfers.${transfer.id}.fromClubId`);
      checkClub(transfer.toClubId, `transfers.${transfer.id}.toClubId`);
    }

    for (const playerId of season.freeAgentPlayerIds) {
      const player = state.players[playerId];
      if (!player) {
        add(`seasons.${season.id}.freeAgentPlayerIds: player ${playerId} does not exist`);
      } else if (player.clubId !== null) {
        add(`seasons.${season.id}.freeAgentPlayerIds: player ${playerId} has a club`);
      } else if (player.retired) {
        add(`seasons.${season.id}.freeAgentPlayerIds: player ${playerId} is retired`);
      }
    }

    for (const staffId of season.freeAgentStaffIds) {
      const staff = state.staff[staffId];
      if (!staff) {
        add(`seasons.${season.id}.freeAgentStaffIds: staff ${staffId} does not exist`);
      } else if (staff.clubId !== null) {
        add(`seasons.${season.id}.freeAgentStaffIds: staff ${staffId} has a club`);
      } else if (staff.retired) {
        add(`seasons.${season.id}.freeAgentStaffIds: staff ${staffId} is retired`);
      }
    }
  }

  if (issues.length > 0) throw new ImportValidationError(issues);
}

function migrateEnvelope(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null) return raw;
  const version = (raw as { schemaVersion?: unknown }).schemaVersion;
  if (version === SCHEMA_VERSION) return raw;
  if (typeof version === 'number' && version > SCHEMA_VERSION) {
    throw new ImportValidationError([
      `This export was created by a newer version (schema ${version}); this app supports schema ${SCHEMA_VERSION}.`,
    ]);
  }
  throw new ImportValidationError([
    `Unsupported schema version ${String(version)}; expected schema ${SCHEMA_VERSION}.`,
  ]);
}

export function validateExportEnvelope(raw: unknown, bytes: number): ImportPreview {
  const migrated = migrateEnvelope(raw);
  const parsed = exportEnvelopeSchema.safeParse(migrated);
  if (!parsed.success) {
    throw new ImportValidationError(formatZodIssues(parsed.error));
  }

  assertReferentialIntegrity(parsed.data.career);
  const currentSeason = parsed.data.career.seasons.find(
    (season) => season.id === parsed.data.career.currentSeasonId,
  );
  if (!currentSeason) {
    throw new ImportValidationError([
      `currentSeasonId: ${parsed.data.career.currentSeasonId} does not match any season`,
    ]);
  }

  return {
    envelope: parsed.data,
    summary: {
      seed: parsed.data.seed,
      seasonId: currentSeason.id,
      seasonYear: currentSeason.year,
      week: currentSeason.currentWeek,
      phase: currentSeason.phase,
      clubs: Object.keys(parsed.data.career.clubs).length,
      players: Object.keys(parsed.data.career.players).length,
      competitions: Object.keys(parsed.data.career.competitions).length,
      exportedAt: parsed.data.exportedAt,
      appVersion: parsed.data.appVersion,
      bytes,
    },
  };
}

export function parseExportJson(text: string): ImportPreview {
  let raw: unknown;
  try {
    raw = JSON.parse(text) as unknown;
  } catch {
    throw new ImportValidationError(['The file is not valid JSON.']);
  }

  return validateExportEnvelope(raw, new TextEncoder().encode(text).byteLength);
}
