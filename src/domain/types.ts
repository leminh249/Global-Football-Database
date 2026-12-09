export type CountryId = string;
export type CompetitionId = string;
export type ClubId = string;
export type NationalTeamId = string;
export type TeamId = ClubId | NationalTeamId;
export type PlayerId = string;
export type StaffId = string;
export type RefereeId = string;
export type SeasonId = string;
export type FixtureId = string;
export type MatchId = string;
export type TransferId = string;

export type Confederation = 'UEFA' | 'CONMEBOL' | 'CONCACAF' | 'CAF' | 'AFC' | 'OFC';
export type NationalTeamTier = 'senior' | 'u20';
export type NationalTeamStrengthTier = 'strong' | 'average' | 'weak';
export type Position = 'GK' | 'CB' | 'LB' | 'RB' | 'DM' | 'CM' | 'AM' | 'LW' | 'RW' | 'ST';
export type Formation = '4-3-3' | '4-2-3-1' | '4-4-2' | '3-5-2' | '5-3-2' | '4-1-4-1'
  | '4-5-1' | '4-4-1-1' | '4-3-2-1' | '4-2-1-3' | '4-3-1-2' | '5-4-1';
export type Foot = 'left' | 'right' | 'both';
export type CompetitionType =
  | 'league'
  | 'cup'
  | 'domestic_cup'
  | 'domestic_super_cup'
  | 'continental'
  | 'continental_super_cup'
  | 'club_world_cup'
  | 'youth'
  | 'international_tournament'
  | 'international_nations_league'
  | 'international_qualifier'
  | 'international_regional'
  | 'international_friendly'
  | 'international_u20';
export type CompetitionTier = 1 | 2 | 3;
export type ClubStrength = 'strong' | 'average' | 'weak';
export type CompetitionFormat =
  | 'double_round_robin'
  | 'single_elimination'
  | 'continental_league_phase'
  | 'round_robin'
  | 'domestic_knockout'
  | 'single_match_final'
  | 'youth_knockout'
  | 'world_cup_32'
  | 'world_cup_48'
  | 'group_knockout'
  | 'nations_league'
  | 'u20_groups_of_6'
  | 'wc_qualifier'
  | 'u20_qualifier'
  | 'international_friendly';
export type SeasonPhase = 'regular' | 'midseason' | 'offseason';
export type FixtureStatus = 'scheduled' | 'completed';
export type FixtureStage =
  | 'preliminary'
  | 'round_of_32'
  | 'league_phase'
  | 'group_stage'
  | 'playoff'
  | 'round_of_16'
  | 'quarter_final'
  | 'semi_final'
  | 'third_place'
  | 'final';
export type ContinentalStage = FixtureStage | 'complete';
export type TransferType = 'player' | 'staff' | 'loan';
export type TransferWindow = 'midseason' | 'offseason';
export type FormResult = 'W' | 'D' | 'L';
export type MatchEventType =
  | 'goal' | 'own_goal' | 'penalty_goal' | 'penalty_miss'
  | 'yellow_card' | 'second_yellow' | 'red_card'
  | 'var_goal_disallowed' | 'var_goal_awarded'
  | 'var_penalty_awarded' | 'var_penalty_cancelled'
  | 'var_red_card' | 'var_card_overturned'
  | 'injury' | 'substitution' | 'note'
  | 'half_time' | 'full_time' | 'extra_time_start' | 'extra_time_end'
  | 'penalty_shootout_goal' | 'penalty_shootout_miss' | 'penalty_shootout_end';

export interface Country {
  id: CountryId;
  name: string;
  code: string;
  flagCode: string;
  confederation: Confederation;
  strength: 1 | 2 | 3 | 4 | 5;
  fifaRank?: number | null;
}

export type NameOrder = 'given-first' | 'family-first';

export interface NamePool {
  countryId: CountryId;
  firstNames: string[];
  middleNames?: string[];
  lastNames: string[];
  longNamePatterns?: string[];
  nameOrder?: NameOrder;
}

export interface Competition {
  id: CompetitionId;
  name: string;
  shortName: string;
  type: CompetitionType;
  countryId: CountryId | null;
  tier: CompetitionTier | null;
  logo: string | null;
  teamCount: number;
  nextTeamCount?: number;
  createdSeasonId?: SeasonId;
  format: CompetitionFormat;
}

export interface Club {
  id: ClubId;
  name: string;
  shortName: string;
  countryId: CountryId;
  city: string;
  stadium: string;
  capacity: number;
  founded: number;
  colors: { primary: string; secondary: string };
  logo: string | null;
  reputation: number;
  transferBudget: number;
  wageBudget: number;
  competitionId: CompetitionId;
  tier: CompetitionTier;
  strength?: ClubStrength;
  nextCompetitionId?: CompetitionId;
  promotionHistory: PromotionRecord[];
}

export interface PromotionRecord {
  seasonId: SeasonId;
  fromCompetitionId: CompetitionId;
  toCompetitionId: CompetitionId;
  type: 'promoted' | 'relegated';
}

export interface PlayerAttributes {
  pace: number;
  shooting: number;
  passing: number;
  dribbling: number;
  defending: number;
  physical: number;
  goalkeeping: number;
  potential: number;
}

export interface Injury {
  type: string;
  weeksOut: number;
  occurredWeek: number;
}

export interface PlayerSeasonStats {
  appearances: number;
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  minutes: number;
  ratingSum: number;
}

export interface PlayerClubHistory {
  seasonId: SeasonId;
  clubId: ClubId;
  isLoan?: boolean;
  appearances: number;
  goals: number;
  assists: number;
  ratingSum?: number;
}

export interface PlayerTransferHistory {
  transferId: TransferId;
  seasonId: SeasonId;
  fromClubId: ClubId | null;
  toClubId: ClubId | null;
  fee: number;
}

export interface PlayerLoan {
  fromClubId: ClubId;
  untilSeason: number;
  transferId: TransferId;
}

export type SquadType = 'senior' | 'u19';

export interface Player {
  id: PlayerId;
  clubId: ClubId | null;
  squad?: SquadType;
  retired: boolean;
  firstName: string;
  lastName: string;
  displayName: string;
  fullName: string;
  birthDate: string;
  nationalityId: CountryId;
  secondNationalityId?: CountryId;
  birthCountryId: CountryId;
  naturalized: boolean;
  residencyCountryId?: CountryId;
  residencySeasons?: number;
  position: Position;
  secondaryPositions: Position[];
  foot: Foot;
  heightCm: number;
  weightKg: number;
  attributes: PlayerAttributes;
  value: number;
  salary: number;
  contractUntilSeason: number;
  form: number;
  morale: number;
  fitness: number;
  injuryProneness: number;
  discipline: number;
  injury: Injury | null;
  injuryHistory: Injury[];
  suspensionMatches: number;
  internationalSuspensionMatches?: number;
  internationalCaps?: number;
  internationalGoals?: number;
  internationalAssists?: number;
  u20Caps?: number;
  u20Goals?: number;
  u20Assists?: number;
  capTiedCountryId?: CountryId | null;
  seasonStats: PlayerSeasonStats;
  clubHistory: PlayerClubHistory[];
  transferHistory: PlayerTransferHistory[];
  loan?: PlayerLoan;
}

export interface StaffAttributes {
  tactics: number;
  motivation: number;
  youth: number;
  negotiation: number;
}

export interface StaffClubHistory {
  seasonId: SeasonId;
  clubId: ClubId;
  role: 'head_coach' | 'assistant';
}

export interface StaffNationalTeamHistory {
  seasonId: SeasonId;
  nationalTeamId: NationalTeamId;
  role: 'head_coach' | 'assistant';
}

export interface Staff {
  id: StaffId;
  clubId: ClubId | null;
  nationalTeamId?: NationalTeamId | null;
  retired: boolean;
  role: 'head_coach' | 'assistant';
  firstName: string;
  lastName: string;
  displayName: string;
  fullName: string;
  birthDate: string;
  nationalityId: CountryId;
  attributes: StaffAttributes;
  preferredFormation: Formation;
  style: 'attacking' | 'balanced' | 'defensive';
  salary: number;
  contractUntilSeason: number;
  clubHistory: StaffClubHistory[];
  nationalTeamHistory?: StaffNationalTeamHistory[];
}

export interface NationalTeamHonor {
  seasonId: SeasonId;
  year: number;
  competitionId: CompetitionId;
  competitionName: string;
  placement: 'winner' | 'runner_up' | 'third_place';
}

export interface AwardEntry {
  personId: PlayerId | StaffId;
  score: number;
  detail: string;
}

export interface SeasonAwards {
  seasonId: SeasonId;
  year: number;
  ballonDor: AwardEntry[];
  goldenBoot: AwardEntry[];
  youngPlayer: AwardEntry[];
  bestGoalkeeper: AwardEntry[];
  managerOfYear: AwardEntry[];
  legends: AwardEntry[];
  legendTopScorer: AwardEntry[];
}

export interface TournamentXIEntry {
  playerId: PlayerId;
  position: Position;
  score: number;
  detail: string;
  /** Club that fielded the player in this competition and season; absent on older snapshots. */
  clubId?: ClubId;
}

export interface TournamentAwards {
  bestPlayer?: TournamentXIEntry;
  bestGoalkeeper?: TournamentXIEntry;
  bestYoungPlayer?: TournamentXIEntry;
}

export interface TournamentXI {
  seasonId: SeasonId;
  competitionId: CompetitionId;
  formation: Formation;
  players: TournamentXIEntry[];
  awards?: TournamentAwards;
}

export interface NationalTeam {
  id: NationalTeamId;
  countryId: CountryId;
  tier: NationalTeamTier;
  active: boolean;
  fifaPoints: number;
  fifaRank: number;
  previousFifaRank: number;
  strengthTier: NationalTeamStrengthTier;
  headCoachId: StaffId | null;
  assistantCoachId: StaffId | null;
  squadPlayerIds: PlayerId[];
  form: FormResult[];
  honors: NationalTeamHonor[];
  stadium?: string;
  city?: string;
}

export type WcqStage = 'preliminary' | 'round1' | 'round2' | 'round3' | 'playoff' | 'complete';

export interface WcqCycleSnapshot {
  targetWorldCupYear: number;
  worldCupHostIds: NationalTeamId[];
  isCompressed: boolean;
  qualifierStage: Record<CompetitionId, WcqStage>;
  qualifierRound1Groups: Record<CompetitionId, Record<string, NationalTeamId[]>>;
  qualifierRound1Standings: Record<CompetitionId, Standing[]>;
  qualifierRound2Groups: Record<CompetitionId, Record<string, NationalTeamId[]>>;
  qualifierRound2Standings: Record<CompetitionId, Standing[]>;
  qualifierDirectQualified: Partial<Record<Confederation, NationalTeamId[]>>;
  qualifierPlayoffCandidate: Partial<Record<Confederation, NationalTeamId>>;
  continentalQualifiers: Partial<Record<Confederation, NationalTeamId[]>>;
  qualifierByeTeams?: Partial<Record<CompetitionId, NationalTeamId[]>>;
}

export interface InternationalCycleState {
  targetWorldCupYear: number;
  worldCupHostId: NationalTeamId | null;
  /** Co-hosts for the current World Cup; `worldCupHostId` remains the primary host. */
  worldCupHostIds?: NationalTeamId[];
  lastHostConfederationIndex: number;
  qualifierStandings: Record<CompetitionId, Standing[]>;
  qualifierGroups: Record<CompetitionId, Record<string, NationalTeamId[]>>;
  /** Current stage of each confederation's WCQ competition in this cycle. */
  qualifierStage?: Record<CompetitionId, WcqStage>;
  /** Archived first group stage groups & standings (AFC R2, CAF R2, OFC R2, UEFA/CONCACAF/CONMEBOL R1). */
  qualifierRound1Groups?: Record<CompetitionId, Record<string, NationalTeamId[]>>;
  qualifierRound1Standings?: Record<CompetitionId, Standing[]>;
  /** Second group stage groups & standings (AFC R3 2x6, CONCACAF R3 Octagonal). */
  qualifierRound2Groups?: Record<CompetitionId, Record<string, NationalTeamId[]>>;
  qualifierRound2Standings?: Record<CompetitionId, Standing[]>;
  /** Teams receiving a bye past Round 1 (AFC/CAF/OFC prelim byes; CONCACAF Top-5 Octagonal byes). */
  qualifierByeTeams?: Partial<Record<CompetitionId, NationalTeamId[]>>;
  /** Direct World Cup qualifiers locked in by each confederation upon completion. */
  qualifierDirectQualified?: Partial<Record<Confederation, NationalTeamId[]>>;
  /** Intercontinental play-off representative locked in by each confederation. */
  qualifierPlayoffCandidate?: Partial<Record<Confederation, NationalTeamId>>;
  /** Ordered continental cup qualifiers per confederation from the latest Nations League / legacy WCQ cycle. */
  continentalQualifiers?: Partial<Record<Confederation, NationalTeamId[]>>;
  /** Ordered continental cup qualifiers keyed by `${confederation}:${nationsLeagueSeasonYear}`. */
  continentalQualifiersByEdition?: Record<string, NationalTeamId[]>;
  /** Completed WCQ cycle snapshots keyed by World Cup year (e.g. "2026", "2030") for off-year and historical UI. */
  wcqCycleSnapshots?: Record<string, WcqCycleSnapshot>;
  playoffParticipants: NationalTeamId[];
  playoffWinners: NationalTeamId[];
  completedTournaments: Record<string, NationalTeamId>;
  /** Ordered U-20 World Cup qualifiers per `${confederation}:${u20Year}` from continental youth championships. */
  u20Qualifiers?: Record<string, NationalTeamId[]>;
  /** Ordered continental U-20 championship qualifiers per `${confederation}:${evenSummerYear}` from U-20 qualifiers. */
  u20ContinentalQualifiers?: Record<string, NationalTeamId[]>;
  /** Persisted Nations League division ('A' | 'B' | 'C' | 'D') per team for the next biennial edition. */
  nationsLeagueTiers?: Record<CompetitionId, Record<NationalTeamId, 'A' | 'B' | 'C' | 'D'>>;
}

export interface Referee {
  id: RefereeId;
  firstName: string;
  lastName: string;
  displayName: string;
  fullName: string;
  birthDate: string;
  nationalityId: CountryId;
  strictness: number;
  consistency: number;
  matches: number;
  yellowCards: number;
  redCards: number;
  penalties: number;
}

export interface Standing {
  competitionId: CompetitionId;
  clubId: ClubId;
  group?: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
  form: FormResult[];
}

export interface Fixture {
  id: FixtureId;
  seasonId: SeasonId;
  competitionId: CompetitionId;
  week: number;
  round: number;
  date: string;
  homeClubId: ClubId;
  awayClubId: ClubId;
  status: FixtureStatus;
  homeScore: number | null;
  awayScore: number | null;
  matchId: MatchId | null;
  stage: FixtureStage | null;
  leg: 1 | 2 | null;
  group?: string;
  isInternational?: boolean;
  isNeutralVenue?: boolean;
  /** Which WCQ round this fixture belongs to (1..4 across multi-round 2022 formats). */
  wcqRound?: 1 | 2 | 3 | 4;
  /** National team whose stadium hosts this fixture (senior international tournaments). */
  venueHostId?: NationalTeamId;
  /** Stadium name hosting this fixture (multi-stadium tournament venues). */
  venueStadium?: string;
  /** City hosting this fixture (multi-stadium tournament venues). */
  venueCity?: string;
}

export interface LineupAbsence {
  playerId: PlayerId;
  reason: 'injured' | 'suspended';
  detail: string;
}

export interface Lineup {
  formation: Formation;
  starters: PlayerId[];
  bench: PlayerId[];
  captainId: PlayerId;
  absences?: LineupAbsence[];
}

export interface MatchStats {
  possession: number;
  shots: number;
  shotsOnTarget: number;
  corners: number;
  fouls: number;
  offsides: number;
  yellowCards: number;
  redCards: number;
  xg: number;
}

export interface MatchEvent {
  id: string;
  minute: number;
  stoppageMinute?: number;
  type: MatchEventType;
  clubId?: ClubId;
  playerId?: PlayerId;
  relatedPlayerId?: PlayerId;
  detail?: string;
  scoreAfter?: { home: number; away: number };
  shootoutKick?: number;
}

export interface MatchAddedTime {
  firstHalf: number;
  secondHalf: number;
  extraFirstHalf?: number;
  extraSecondHalf?: number;
}

export interface Match {
  id: MatchId;
  fixtureId: FixtureId;
  competitionId: CompetitionId;
  week: number;
  date: string;
  homeClubId: ClubId;
  awayClubId: ClubId;
  homeScore: number;
  awayScore: number;
  homePenaltyScore: number | null;
  awayPenaltyScore: number | null;
  duration: 90 | 120;
  status: 'completed';
  homeLineup: Lineup;
  awayLineup: Lineup;
  homeCoachId: StaffId;
  awayCoachId: StaffId;
  homeAssistantCoachId?: StaffId;
  awayAssistantCoachId?: StaffId;
  refereeId: RefereeId;
  events: MatchEvent[];
  stats: { home: MatchStats; away: MatchStats };
  playerRatings: Record<PlayerId, number>;
  addedTime?: MatchAddedTime;
}

export interface Transfer {
  id: TransferId;
  seasonId: SeasonId;
  type: TransferType;
  window: TransferWindow;
  week: number;
  playerId?: PlayerId;
  staffId?: StaffId;
  fromClubId: ClubId | null;
  toClubId: ClubId | null;
  fromNationalTeamId?: NationalTeamId | null;
  toNationalTeamId?: NationalTeamId | null;
  fee: number;
  salary: number;
  loanUntilSeason?: number;
}

export interface TournamentDraw {
  hosts: NationalTeamId[];
  pots?: NationalTeamId[][];
  groups: Record<string, NationalTeamId[]>;
}

export interface Season {
  id: SeasonId;
  year: number;
  currentWeek: number;
  phase: SeasonPhase;
  midseasonWeek: number;
  offseasonWeek: number;
  competitionClubs: Record<CompetitionId, ClubId[]>;
  continentalStages: Record<CompetitionId, ContinentalStage>;
  /** Completed international tournaments whose head coaches have been reviewed. */
  nationalCoachReviewedTournaments?: CompetitionId[];
  nationalCoachReviewedWindows?: TransferWindow[];
  /** Host nations for this season's summer international tournaments. */
  tournamentHosts?: Record<CompetitionId, NationalTeamId[]>;
  /** Groups drawn before the summer tournaments begin. */
  tournamentDraws?: Record<CompetitionId, TournamentDraw>;
  /** Disjoint alternate squads for World Cup nations competing concurrently in regional cups. */
  regionalAlternateSquads?: Record<NationalTeamId, PlayerId[]>;
  fixtures: Fixture[];
  standings: Record<CompetitionId, Standing[]>;
  matches: Record<MatchId, Match>;
  transfers: Transfer[];
  freeAgentPlayerIds: PlayerId[];
  freeAgentStaffIds: StaffId[];
}

export interface WorldTemplate {
  schemaVersion: 1;
  updatedAt: string;
  countries: Record<CountryId, Country>;
  competitions: Record<CompetitionId, Competition>;
  clubs: Record<ClubId, Club>;
}

export interface GameState {
  schemaVersion: 1;
  seed: string;
  createdAt: string;
  updatedAt: string;
  countries: Record<CountryId, Country>;
  competitions: Record<CompetitionId, Competition>;
  clubs: Record<ClubId, Club>;
  nationalTeams?: Record<NationalTeamId, NationalTeam>;
  internationalCycle?: InternationalCycleState;
  players: Record<PlayerId, Player>;
  staff: Record<StaffId, Staff>;
  referees: Record<RefereeId, Referee>;
  seasons: Season[];
  currentSeasonId: SeasonId;
  awards?: Record<SeasonId, SeasonAwards>;
  teamOfTournament?: Record<SeasonId, Record<CompetitionId, TournamentXI>>;
}

export interface TeamStrength {
  attack: number;
  midfield: number;
  defense: number;
  overall: number;
}
