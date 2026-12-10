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
  'international_nations_league',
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
  'nations_league',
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
  wcqRound: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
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

const seasonObjectSchema = z.object({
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
  regionalAlternateSquads: z.record(z.string(), uniqueIdArraySchema).optional(),
  fixtures: z.array(fixtureSchema),
  standings: z.record(z.string(), z.array(standingSchema)),
  matches: z.record(z.string(), matchSchema),
  transfers: z.array(transferSchema),
  freeAgentPlayerIds: uniqueIdArraySchema,
  freeAgentStaffIds: uniqueIdArraySchema,
});

const seasonSchema = seasonObjectSchema.superRefine((season, ctx) => {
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

const wcqStageSchema = z.enum(['preliminary', 'round1', 'round2', 'round3', 'playoff', 'complete']);

const wcqCycleSnapshotSchema = z.object({
  targetWorldCupYear: z.number().int().min(2022).max(2300),
  worldCupHostIds: z.array(idSchema),
  isCompressed: z.boolean(),
  qualifierStage: z.record(z.string(), wcqStageSchema),
  qualifierRound1Groups: z.record(z.string(), z.record(z.string(), z.array(idSchema))),
  qualifierRound1Standings: z.record(z.string(), z.array(standingSchema)),
  qualifierRound2Groups: z.record(z.string(), z.record(z.string(), z.array(idSchema))),
  qualifierRound2Standings: z.record(z.string(), z.array(standingSchema)),
  qualifierDirectQualified: z.record(z.string(), z.array(idSchema)),
  qualifierPlayoffCandidate: z.record(z.string(), idSchema),
  continentalQualifiers: z.record(z.string(), z.array(idSchema)),
  qualifierByeTeams: z.record(z.string(), z.array(idSchema)).optional(),
});

const internationalCycleSchema = z.object({
  targetWorldCupYear: z.number().int().min(2022).max(2300),
  worldCupHostId: idSchema.nullable(),
  worldCupHostIds: z.array(idSchema).optional(),
  lastHostConfederationIndex: z.number().int().min(-1).max(10),
  qualifierStandings: z.record(z.string(), z.array(standingSchema)),
  qualifierGroups: z.record(z.string(), z.record(z.string(), z.array(idSchema))),
  qualifierStage: z.record(z.string(), wcqStageSchema).optional(),
  qualifierRound1Groups: z.record(z.string(), z.record(z.string(), z.array(idSchema))).optional(),
  qualifierRound1Standings: z.record(z.string(), z.array(standingSchema)).optional(),
  qualifierRound2Groups: z.record(z.string(), z.record(z.string(), z.array(idSchema))).optional(),
  qualifierRound2Standings: z.record(z.string(), z.array(standingSchema)).optional(),
  qualifierByeTeams: z.record(z.string(), z.array(idSchema)).optional(),
  qualifierDirectQualified: z.record(z.string(), z.array(idSchema)).optional(),
  qualifierPlayoffCandidate: z.record(z.string(), idSchema).optional(),
  continentalQualifiers: z.record(z.string(), z.array(idSchema)).optional(),
  continentalQualifiersByEdition: z.record(z.string(), z.array(idSchema)).optional(),
  wcqCycleSnapshots: z.record(z.string(), wcqCycleSnapshotSchema).optional(),
  playoffParticipants: z.array(idSchema),
  playoffWinners: z.array(idSchema),
  completedTournaments: z.record(z.string(), idSchema),
  u20Qualifiers: z.record(z.string(), z.array(idSchema)).optional(),
  u20ContinentalQualifiers: z.record(z.string(), z.array(idSchema)).optional(),
  nationsLeagueTiers: z.record(z.string(), z.record(z.string(), z.enum(['A', 'B', 'C', 'D']))).optional(),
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

const tournamentAwardsSchema = z.object({
  bestPlayer: tournamentXIEntrySchema.optional(),
  bestGoalkeeper: tournamentXIEntrySchema.optional(),
  bestYoungPlayer: tournamentXIEntrySchema.optional(),
});

const tournamentXISchema = z.object({
  seasonId: idSchema,
  competitionId: idSchema,
  formation: formationSchema,
  players: z.array(tournamentXIEntrySchema),
  awards: tournamentAwardsSchema.optional(),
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

const hasOwn = Object.prototype.hasOwnProperty;

const POSITION_SET = new Set<string>(['GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST']);
const FORMATION_SET = new Set<string>([
  '4-3-3', '4-2-3-1', '4-4-2', '3-5-2', '5-3-2', '4-1-4-1',
  '4-5-1', '4-4-1-1', '4-3-2-1', '4-2-1-3', '4-3-1-2', '5-4-1',
]);
const FOOT_SET = new Set<string>(['left', 'right', 'both']);
const FIXTURE_STAGE_SET = new Set<string>([
  'preliminary', 'round_of_32', 'league_phase', 'group_stage', 'playoff', 'round_of_16', 'quarter_final', 'semi_final', 'third_place', 'final',
]);
const MATCH_EVENT_TYPE_SET = new Set<string>([
  'goal', 'own_goal', 'penalty_goal', 'penalty_miss',
  'yellow_card', 'second_yellow', 'red_card',
  'var_goal_disallowed', 'var_goal_awarded',
  'var_penalty_awarded', 'var_penalty_cancelled',
  'var_red_card', 'var_card_overturned',
  'injury', 'substitution', 'note',
  'half_time', 'full_time', 'extra_time_start', 'extra_time_end',
  'penalty_shootout_goal', 'penalty_shootout_miss', 'penalty_shootout_end',
]);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function isNonEmptyStr(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0;
}
function isOptNonEmptyStr(v: unknown): boolean {
  return v === undefined || isNonEmptyStr(v);
}
function isNullOrNonEmptyStr(v: unknown): boolean {
  return v === null || isNonEmptyStr(v);
}
function isCount(v: unknown): boolean {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}
function isOptCount(v: unknown): boolean {
  return v === undefined || isCount(v);
}
function isAmount(v: unknown): boolean {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}
function isAttr(v: unknown): boolean {
  return typeof v === 'number' && Number.isFinite(v) && v >= 1 && v <= 99;
}
function isPct(v: unknown): boolean {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100;
}
function isYearRange(v: unknown): boolean {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1900 && v <= 2200;
}
function isWeek(v: unknown): boolean {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 42;
}
function isStoppageMinute(v: unknown): boolean {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 15;
}

function isValidInjury(v: unknown): boolean {
  if (!isRecord(v)) return false;
  return (
    isNonEmptyStr(v.type)
    && isCount(v.weeksOut)
    && typeof v.occurredWeek === 'number'
    && Number.isInteger(v.occurredWeek)
    && v.occurredWeek >= 0
    && v.occurredWeek <= 42
  );
}

function isValidPlayerFast(key: string, v: unknown): boolean {
  if (!isRecord(v)) return false;
  if (v.id !== key || !isNonEmptyStr(v.id)) return false;
  if (!isNullOrNonEmptyStr(v.clubId)) return false;
  if (v.squad !== undefined && v.squad !== 'senior' && v.squad !== 'u19') return false;
  if (typeof v.retired !== 'boolean' || typeof v.naturalized !== 'boolean') return false;
  if (
    !isNonEmptyStr(v.firstName)
    || !isNonEmptyStr(v.lastName)
    || !isNonEmptyStr(v.displayName)
    || !isNonEmptyStr(v.fullName)
    || !isNonEmptyStr(v.birthDate)
    || !isNonEmptyStr(v.nationalityId)
    || !isNonEmptyStr(v.birthCountryId)
    || !isOptNonEmptyStr(v.secondNationalityId)
    || !isOptNonEmptyStr(v.residencyCountryId)
    || !isOptCount(v.residencySeasons)
  ) return false;
  if (typeof v.position !== 'string' || !POSITION_SET.has(v.position)) return false;
  if (!Array.isArray(v.secondaryPositions)) return false;
  for (let i = 0; i < v.secondaryPositions.length; i += 1) {
    const pos = v.secondaryPositions[i];
    if (typeof pos !== 'string' || !POSITION_SET.has(pos)) return false;
  }
  if (typeof v.foot !== 'string' || !FOOT_SET.has(v.foot)) return false;
  if (!isCount(v.heightCm) || !isCount(v.weightKg)) return false;

  const attrs = v.attributes;
  if (!isRecord(attrs)) return false;
  if (
    !isAttr(attrs.pace) || !isAttr(attrs.shooting) || !isAttr(attrs.passing)
    || !isAttr(attrs.dribbling) || !isAttr(attrs.defending) || !isAttr(attrs.physical)
    || !isAttr(attrs.goalkeeping) || !isAttr(attrs.potential)
  ) return false;

  if (
    !isAmount(v.value) || !isAmount(v.salary) || !isYearRange(v.contractUntilSeason)
    || !isPct(v.form) || !isPct(v.morale) || !isPct(v.fitness)
    || !isPct(v.injuryProneness) || !isPct(v.discipline)
  ) return false;

  if (v.injury !== null && !isValidInjury(v.injury)) return false;
  if (!Array.isArray(v.injuryHistory)) return false;
  for (let i = 0; i < v.injuryHistory.length; i += 1) {
    if (!isValidInjury(v.injuryHistory[i])) return false;
  }
  if (
    !isCount(v.suspensionMatches)
    || !isOptCount(v.internationalSuspensionMatches)
    || !isOptCount(v.internationalCaps)
    || !isOptCount(v.internationalGoals)
    || !isOptCount(v.internationalAssists)
    || !isOptCount(v.u20Caps)
    || !isOptCount(v.u20Goals)
    || !isOptCount(v.u20Assists)
    || (v.capTiedCountryId !== undefined && !isNullOrNonEmptyStr(v.capTiedCountryId))
  ) return false;

  const stats = v.seasonStats;
  if (!isRecord(stats)) return false;
  if (
    !isCount(stats.appearances) || !isCount(stats.goals) || !isCount(stats.assists)
    || !isCount(stats.yellowCards) || !isCount(stats.redCards) || !isCount(stats.minutes)
    || !isAmount(stats.ratingSum)
  ) return false;

  if (!Array.isArray(v.clubHistory)) return false;
  for (let i = 0; i < v.clubHistory.length; i += 1) {
    const h = v.clubHistory[i];
    if (
      !isRecord(h)
      || !isNonEmptyStr(h.seasonId) || !isNonEmptyStr(h.clubId)
      || (h.isLoan !== undefined && typeof h.isLoan !== 'boolean')
      || !isCount(h.appearances) || !isCount(h.goals) || !isCount(h.assists)
      || (h.ratingSum !== undefined && !isAmount(h.ratingSum))
    ) return false;
  }

  if (!Array.isArray(v.transferHistory)) return false;
  for (let i = 0; i < v.transferHistory.length; i += 1) {
    const th = v.transferHistory[i];
    if (
      !isRecord(th)
      || !isNonEmptyStr(th.transferId) || !isNonEmptyStr(th.seasonId)
      || !isNullOrNonEmptyStr(th.fromClubId) || !isNullOrNonEmptyStr(th.toClubId)
      || !isAmount(th.fee)
    ) return false;
  }

  if (v.loan !== undefined) {
    if (
      !isRecord(v.loan)
      || !isNonEmptyStr(v.loan.fromClubId)
      || !isYearRange(v.loan.untilSeason)
      || !isNonEmptyStr(v.loan.transferId)
    ) return false;
  }
  return true;
}

function isValidFixtureFast(v: unknown): boolean {
  if (!isRecord(v)) return false;
  if (
    !isNonEmptyStr(v.id) || !isNonEmptyStr(v.seasonId) || !isNonEmptyStr(v.competitionId)
    || !isWeek(v.week)
    || typeof v.round !== 'number' || !Number.isInteger(v.round) || v.round <= 0
    || !isNonEmptyStr(v.date)
    || !isNonEmptyStr(v.homeClubId) || !isNonEmptyStr(v.awayClubId)
    || v.homeClubId === v.awayClubId
    || (v.status !== 'scheduled' && v.status !== 'completed')
    || (v.homeScore !== null && !isCount(v.homeScore))
    || (v.awayScore !== null && !isCount(v.awayScore))
    || !isNullOrNonEmptyStr(v.matchId)
    || (v.stage !== null && (typeof v.stage !== 'string' || !FIXTURE_STAGE_SET.has(v.stage)))
    || (v.leg !== null && v.leg !== 1 && v.leg !== 2)
    || (v.group !== undefined && typeof v.group !== 'string')
    || (v.isInternational !== undefined && typeof v.isInternational !== 'boolean')
    || (v.isNeutralVenue !== undefined && typeof v.isNeutralVenue !== 'boolean')
    || !isOptNonEmptyStr(v.venueHostId)
    || !isOptNonEmptyStr(v.venueStadium)
    || !isOptNonEmptyStr(v.venueCity)
    || (v.wcqRound !== undefined && v.wcqRound !== 1 && v.wcqRound !== 2 && v.wcqRound !== 3 && v.wcqRound !== 4)
  ) return false;
  return true;
}

function isValidLineupFast(v: unknown): boolean {
  if (!isRecord(v)) return false;
  if (typeof v.formation !== 'string' || !FORMATION_SET.has(v.formation)) return false;
  if (!Array.isArray(v.starters) || v.starters.length !== 11) return false;
  if (!Array.isArray(v.bench) || v.bench.length > 7) return false;
  if (!isNonEmptyStr(v.captainId)) return false;

  const seen = new Set<string>();
  let hasCaptain = false;
  for (let i = 0; i < v.starters.length; i += 1) {
    const id = v.starters[i];
    if (!isNonEmptyStr(id) || seen.has(id)) return false;
    seen.add(id);
    if (id === v.captainId) hasCaptain = true;
  }
  if (!hasCaptain) return false;
  for (let i = 0; i < v.bench.length; i += 1) {
    const id = v.bench[i];
    if (!isNonEmptyStr(id) || seen.has(id)) return false;
    seen.add(id);
  }
  if (v.absences !== undefined) {
    if (!Array.isArray(v.absences)) return false;
    for (let i = 0; i < v.absences.length; i += 1) {
      const a = v.absences[i];
      if (
        !isRecord(a)
        || !isNonEmptyStr(a.playerId)
        || (a.reason !== 'injured' && a.reason !== 'suspended')
        || !isNonEmptyStr(a.detail)
      ) return false;
    }
  }
  return true;
}

function isValidMatchStatsFast(v: unknown): boolean {
  if (!isRecord(v)) return false;
  return (
    isPct(v.possession) && isCount(v.shots) && isCount(v.shotsOnTarget)
    && isCount(v.corners) && isCount(v.fouls) && isCount(v.offsides)
    && isCount(v.yellowCards) && isCount(v.redCards) && isAmount(v.xg)
  );
}

function isValidMatchFast(v: unknown): boolean {
  if (!isRecord(v)) return false;
  if (
    !isNonEmptyStr(v.id) || !isNonEmptyStr(v.fixtureId) || !isNonEmptyStr(v.competitionId)
    || !isWeek(v.week) || !isNonEmptyStr(v.date)
    || !isNonEmptyStr(v.homeClubId) || !isNonEmptyStr(v.awayClubId)
    || v.homeClubId === v.awayClubId
    || !isCount(v.homeScore) || !isCount(v.awayScore)
    || (v.homePenaltyScore !== null && !isCount(v.homePenaltyScore))
    || (v.awayPenaltyScore !== null && !isCount(v.awayPenaltyScore))
    || (v.duration !== 90 && v.duration !== 120)
    || v.status !== 'completed'
    || !isNonEmptyStr(v.homeCoachId) || !isNonEmptyStr(v.awayCoachId)
    || !isOptNonEmptyStr(v.homeAssistantCoachId) || !isOptNonEmptyStr(v.awayAssistantCoachId)
    || !isNonEmptyStr(v.refereeId)
  ) return false;

  if (!isValidLineupFast(v.homeLineup) || !isValidLineupFast(v.awayLineup)) return false;
  if (!isRecord(v.stats) || !isValidMatchStatsFast(v.stats.home) || !isValidMatchStatsFast(v.stats.away)) return false;

  if (!Array.isArray(v.events)) return false;
  for (let i = 0; i < v.events.length; i += 1) {
    const ev = v.events[i];
    if (
      !isRecord(ev)
      || !isNonEmptyStr(ev.id)
      || typeof ev.minute !== 'number' || !Number.isInteger(ev.minute) || ev.minute < 1 || ev.minute > 120
      || (ev.stoppageMinute !== undefined && !isStoppageMinute(ev.stoppageMinute))
      || typeof ev.type !== 'string' || !MATCH_EVENT_TYPE_SET.has(ev.type)
      || !isOptNonEmptyStr(ev.clubId) || !isOptNonEmptyStr(ev.playerId) || !isOptNonEmptyStr(ev.relatedPlayerId)
      || (ev.detail !== undefined && typeof ev.detail !== 'string')
      || (ev.shootoutKick !== undefined && (typeof ev.shootoutKick !== 'number' || !Number.isInteger(ev.shootoutKick) || ev.shootoutKick < 1))
    ) return false;
    if (ev.scoreAfter !== undefined) {
      if (!isRecord(ev.scoreAfter) || !isCount(ev.scoreAfter.home) || !isCount(ev.scoreAfter.away)) return false;
    }
  }

  if (!isRecord(v.playerRatings)) return false;
  for (const pid in v.playerRatings) {
    const r = v.playerRatings[pid];
    if (typeof r !== 'number' || !Number.isFinite(r) || r < 0 || r > 10) return false;
  }

  if (v.addedTime !== undefined) {
    if (
      !isRecord(v.addedTime)
      || !isStoppageMinute(v.addedTime.firstHalf)
      || !isStoppageMinute(v.addedTime.secondHalf)
      || (v.addedTime.extraFirstHalf !== undefined && !isStoppageMinute(v.addedTime.extraFirstHalf))
      || (v.addedTime.extraSecondHalf !== undefined && !isStoppageMinute(v.addedTime.extraSecondHalf))
    ) return false;
  }
  return true;
}

function isValidTransferFast(v: unknown): boolean {
  if (!isRecord(v)) return false;
  if (
    !isNonEmptyStr(v.id) || !isNonEmptyStr(v.seasonId)
    || (v.type !== 'player' && v.type !== 'staff' && v.type !== 'loan')
    || (v.window !== 'midseason' && v.window !== 'offseason')
    || !isWeek(v.week)
    || !isOptNonEmptyStr(v.playerId) || !isOptNonEmptyStr(v.staffId)
    || !isNullOrNonEmptyStr(v.fromClubId) || !isNullOrNonEmptyStr(v.toClubId)
    || (v.fromNationalTeamId !== undefined && !isNullOrNonEmptyStr(v.fromNationalTeamId))
    || (v.toNationalTeamId !== undefined && !isNullOrNonEmptyStr(v.toNationalTeamId))
    || !isAmount(v.fee) || !isAmount(v.salary)
    || (v.loanUntilSeason !== undefined && !isYearRange(v.loanUntilSeason))
  ) return false;
  if (!v.playerId && !v.staffId) return false;
  if (v.type === 'player' && !v.playerId) return false;
  if (v.type === 'staff' && !v.staffId) return false;
  if (v.type === 'loan' && (!v.playerId || v.loanUntilSeason === undefined)) return false;
  if (v.type !== 'loan' && v.loanUntilSeason !== undefined) return false;
  return true;
}

const seasonMetaSchema = seasonObjectSchema.omit({
  fixtures: true,
  matches: true,
  transfers: true,
});

const gameStateMetaSchema = gameStateObjectSchema.omit({
  players: true,
  seasons: true,
});

/**
 * Validates a GameState with the exact same rules as gameStateSchema without
 * deep-cloning the 133k+ players and tens of thousands of matches/fixtures/transfers.
 */
export function parseGameStateFast(value: unknown): GameState | null {
  if (!isRecord(value)) return null;
  if (!isRecord(value.players) || !Array.isArray(value.seasons) || value.seasons.length === 0) {
    return null;
  }

  const meta = gameStateMetaSchema.safeParse(value);
  if (!meta.success) return null;

  const metaData = meta.data;
  const smallMaps: Array<Record<string, { id: string }>> = [
    metaData.countries,
    metaData.competitions,
    metaData.clubs,
    metaData.staff,
    metaData.referees,
  ];
  for (const map of smallMaps) {
    for (const key in map) {
      if (key !== map[key].id) return null;
    }
  }

  const players = value.players;
  for (const key in players) {
    if (!isValidPlayerFast(key, players[key])) return null;
  }

  let foundCurrentSeason = false;
  for (let sIdx = 0; sIdx < value.seasons.length; sIdx += 1) {
    const rawSeason = value.seasons[sIdx];
    if (!isRecord(rawSeason)) return null;
    if (!Array.isArray(rawSeason.fixtures) || !isRecord(rawSeason.matches) || !Array.isArray(rawSeason.transfers)) {
      return null;
    }
    const seasonMeta = seasonMetaSchema.safeParse(rawSeason);
    if (!seasonMeta.success) return null;
    if (rawSeason.midseasonWeek === undefined) {
      rawSeason.midseasonWeek = 0;
    }
    if (rawSeason.id === metaData.currentSeasonId) foundCurrentSeason = true;

    const fixtureIds = new Set<string>();
    for (let i = 0; i < rawSeason.fixtures.length; i += 1) {
      const f = rawSeason.fixtures[i];
      if (!isValidFixtureFast(f)) return null;
      const fid = (f as { id: string }).id;
      if (fixtureIds.has(fid)) return null;
      fixtureIds.add(fid);
    }

    const matches = rawSeason.matches;
    for (const key in matches) {
      if (!isValidMatchFast(matches[key])) return null;
    }

    const transferIds = new Set<string>();
    for (let i = 0; i < rawSeason.transfers.length; i += 1) {
      const t = rawSeason.transfers[i];
      if (!isValidTransferFast(t)) return null;
      const tid = (t as { id: string }).id;
      if (transferIds.has(tid)) return null;
      transferIds.add(tid);
    }
  }

  if (!foundCurrentSeason) return null;
  return value as unknown as GameState;
}

export function assertReferentialIntegrity(state: GameState): void {
  const issues: string[] = [];
  const add = (message: string): void => {
    issues.push(message);
  };

  const hasCountry = (id: string): boolean => hasOwn.call(state.countries, id);
  const hasCompetition = (id: string): boolean => hasOwn.call(state.competitions, id);
  const hasClub = (id: string): boolean => hasOwn.call(state.clubs, id);
  const hasTeam = (id: string): boolean =>
    hasOwn.call(state.clubs, id)
    || (state.nationalTeams !== undefined && hasOwn.call(state.nationalTeams, id));
  const hasPlayer = (id: string): boolean => hasOwn.call(state.players, id);
  const hasStaff = (id: string): boolean => hasOwn.call(state.staff, id);
  const hasReferee = (id: string): boolean => hasOwn.call(state.referees, id);

  const checkMapKeys = <T extends { id: string }>(name: string, map: Record<string, T>): void => {
    for (const key in map) {
      const entity = map[key];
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
    if (id !== null && id !== undefined && !hasCountry(id)) add(`${context}: ${id} does not exist`);
  };
  const checkClub = (id: string | null, context: string): void => {
    if (id !== null && !hasClub(id)) add(`${context}: ${id} does not exist`);
  };
  const checkCompetition = (id: string | null, context: string): void => {
    if (id !== null && !hasCompetition(id)) add(`${context}: ${id} does not exist`);
  };

  for (const id in state.players) {
    const player = state.players[id];
    checkClub(player.clubId, `players.${id}.clubId`);
    checkCountry(player.nationalityId, `players.${id}.nationalityId`);
    checkCountry(player.secondNationalityId, `players.${id}.secondNationalityId`);
    checkCountry(player.birthCountryId, `players.${id}.birthCountryId`);
    checkCountry(player.residencyCountryId, `players.${id}.residencyCountryId`);
  }

  for (const id in state.staff) {
    const staff = state.staff[id];
    checkClub(staff.clubId, `staff.${id}.clubId`);
    checkCountry(staff.nationalityId, `staff.${id}.nationalityId`);
  }

  for (const id in state.referees) {
    const referee = state.referees[id];
    checkCountry(referee.nationalityId, `referees.${id}.nationalityId`);
  }

  for (const id in state.clubs) {
    const club = state.clubs[id];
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
        if (!hasTeam(clubId)) {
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

    for (const competitionId in season.continentalStages) {
      if (!hasCompetition(competitionId)) {
        add(`seasons.${season.id}.continentalStages.${competitionId}: competition does not exist`);
      }
    }

    const isCurrentSeason = season.id === state.currentSeasonId;
    const fixtureById = new Map<string, (typeof season.fixtures)[number]>();
    for (let i = 0; i < season.fixtures.length; i += 1) {
      const fixture = season.fixtures[i];
      if (globalFixtureIds.has(fixture.id)) add(`fixtures: duplicate id ${fixture.id}`);
      globalFixtureIds.add(fixture.id);
      if (fixtureById.has(fixture.id)) add(`seasons.${season.id}.fixtures: duplicate id ${fixture.id}`);
      fixtureById.set(fixture.id, fixture);

      if (fixture.seasonId !== season.id) {
        add(`fixtures.${fixture.id}.seasonId: ${fixture.seasonId} does not match ${season.id}`);
      }
      if (!hasCompetition(fixture.competitionId)) {
        add(`fixtures.${fixture.id}.competitionId: ${fixture.competitionId} does not exist`);
      }
      if (!hasTeam(fixture.homeClubId)) {
        add(`fixtures.${fixture.id}.homeClubId: ${fixture.homeClubId} does not exist`);
      }
      if (!hasTeam(fixture.awayClubId)) {
        add(`fixtures.${fixture.id}.awayClubId: ${fixture.awayClubId} does not exist`);
      }
      if (fixture.status === 'completed') {
        if (!fixture.matchId) {
          if (isCurrentSeason) add(`fixtures.${fixture.id}: completed fixture has no matchId`);
        } else if (!hasOwn.call(season.matches, fixture.matchId)) {
          add(`fixtures.${fixture.id}.matchId: ${fixture.matchId} does not exist`);
        }
      } else if (fixture.matchId !== null) {
        add(`fixtures.${fixture.id}: scheduled fixture has a matchId`);
      }
    }

    for (const competitionId in season.standings) {
      const rows = season.standings[competitionId];
      if (!hasCompetition(competitionId)) {
        add(`seasons.${season.id}.standings.${competitionId}: competition does not exist`);
      }
      const seenClubs = new Set<string>();
      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        if (row.competitionId !== competitionId) {
          add(`standings.${competitionId}.${row.clubId}.competitionId: ${row.competitionId} does not match`);
        }
        if (!hasTeam(row.clubId)) {
          add(`standings.${competitionId}.${row.clubId}: club does not exist`);
        }
        if (seenClubs.has(row.clubId)) {
          add(`standings.${competitionId}: duplicate club ${row.clubId}`);
        }
        seenClubs.add(row.clubId);
      }
    }

    const checkLineup = (lineup: { starters: string[]; bench: string[] }, context: string): void => {
      for (let i = 0; i < lineup.starters.length; i += 1) {
        const playerId = lineup.starters[i];
        if (!hasPlayer(playerId)) add(`${context}: player ${playerId} does not exist`);
      }
      for (let i = 0; i < lineup.bench.length; i += 1) {
        const playerId = lineup.bench[i];
        if (!hasPlayer(playerId)) add(`${context}: player ${playerId} does not exist`);
      }
    };

    for (const matchKey in season.matches) {
      const match = season.matches[matchKey];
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

      if (!hasCompetition(match.competitionId)) {
        add(`matches.${match.id}.competitionId: ${match.competitionId} does not exist`);
      }
      if (!hasTeam(match.homeClubId)) add(`matches.${match.id}.homeClubId: club does not exist`);
      if (!hasTeam(match.awayClubId)) add(`matches.${match.id}.awayClubId: club does not exist`);
      if (!hasReferee(match.refereeId)) add(`matches.${match.id}.refereeId: referee does not exist`);
      if (!hasStaff(match.homeCoachId)) add(`matches.${match.id}.homeCoachId: staff does not exist`);
      if (!hasStaff(match.awayCoachId)) add(`matches.${match.id}.awayCoachId: staff does not exist`);
      if (match.homeAssistantCoachId && !hasStaff(match.homeAssistantCoachId)) add(`matches.${match.id}.homeAssistantCoachId: staff does not exist`);
      if (match.awayAssistantCoachId && !hasStaff(match.awayAssistantCoachId)) add(`matches.${match.id}.awayAssistantCoachId: staff does not exist`);

      checkLineup(match.homeLineup, `matches.${match.id}.homeLineup`);
      checkLineup(match.awayLineup, `matches.${match.id}.awayLineup`);

      for (let i = 0; i < match.events.length; i += 1) {
        const event = match.events[i];
        if (event.clubId && !hasTeam(event.clubId)) {
          add(`matches.${match.id}.events.${event.id}.clubId: club does not exist`);
        }
        if (event.playerId && !hasPlayer(event.playerId)) {
          add(`matches.${match.id}.events.${event.id}.playerId: player ${event.playerId} does not exist`);
        }
        if (event.relatedPlayerId && !hasPlayer(event.relatedPlayerId)) {
          add(`matches.${match.id}.events.${event.id}.relatedPlayerId: player ${event.relatedPlayerId} does not exist`);
        }
      }

      for (const playerId in match.playerRatings) {
        if (!hasPlayer(playerId)) {
          add(`matches.${match.id}.playerRatings: player ${playerId} does not exist`);
        }
      }
    }

    const transferIds = new Set<string>();
    for (let i = 0; i < season.transfers.length; i += 1) {
      const transfer = season.transfers[i];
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
      if (transfer.playerId && !hasPlayer(transfer.playerId)) {
        add(`transfers.${transfer.id}.playerId: ${transfer.playerId} does not exist`);
      }
      if (transfer.staffId && !hasStaff(transfer.staffId)) {
        add(`transfers.${transfer.id}.staffId: ${transfer.staffId} does not exist`);
      }
      checkClub(transfer.fromClubId, `transfers.${transfer.id}.fromClubId`);
      checkClub(transfer.toClubId, `transfers.${transfer.id}.toClubId`);
    }

    // Free-agent lists are live working sets only on the current season;
    // historical lists are snapshots whose members may since have signed
    // or retired, so only existence is checked for past seasons.
    for (const playerId of season.freeAgentPlayerIds) {
      const player = state.players[playerId];
      if (!player) {
        add(`seasons.${season.id}.freeAgentPlayerIds: player ${playerId} does not exist`);
      } else if (isCurrentSeason && player.clubId !== null) {
        add(`seasons.${season.id}.freeAgentPlayerIds: player ${playerId} has a club`);
      } else if (isCurrentSeason && player.retired) {
        add(`seasons.${season.id}.freeAgentPlayerIds: player ${playerId} is retired`);
      }
    }

    for (const staffId of season.freeAgentStaffIds) {
      const staff = state.staff[staffId];
      if (!staff) {
        add(`seasons.${season.id}.freeAgentStaffIds: staff ${staffId} does not exist`);
      } else if (isCurrentSeason && staff.clubId !== null) {
        add(`seasons.${season.id}.freeAgentStaffIds: staff ${staffId} has a club`);
      } else if (isCurrentSeason && staff.retired) {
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
  let envelope: ExportEnvelope | null = null;
  if (
    isRecord(migrated)
    && migrated.schemaVersion === SCHEMA_VERSION
    && isNonEmptyStr(migrated.appVersion)
    && isNonEmptyStr(migrated.exportedAt)
    && isNonEmptyStr(migrated.seed)
  ) {
    const career = parseGameStateFast(migrated.career);
    if (career) {
      envelope = {
        schemaVersion: SCHEMA_VERSION,
        appVersion: migrated.appVersion,
        exportedAt: migrated.exportedAt,
        seed: migrated.seed,
        career,
      };
    }
  }
  if (!envelope) {
    const parsed = exportEnvelopeSchema.safeParse(migrated);
    if (!parsed.success) {
      throw new ImportValidationError(formatZodIssues(parsed.error));
    }
    envelope = parsed.data;
  }

  assertReferentialIntegrity(envelope.career);
  const currentSeason = envelope.career.seasons.find(
    (season) => season.id === envelope.career.currentSeasonId,
  );
  if (!currentSeason) {
    throw new ImportValidationError([
      `currentSeasonId: ${envelope.career.currentSeasonId} does not match any season`,
    ]);
  }

  return {
    envelope,
    summary: {
      seed: envelope.seed,
      seasonId: currentSeason.id,
      seasonYear: currentSeason.year,
      week: currentSeason.currentWeek,
      phase: currentSeason.phase,
      clubs: Object.keys(envelope.career.clubs).length,
      players: Object.keys(envelope.career.players).length,
      competitions: Object.keys(envelope.career.competitions).length,
      exportedAt: envelope.exportedAt,
      appVersion: envelope.appVersion,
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
