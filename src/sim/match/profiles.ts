import type { Club, Confederation, Country, CountryId, Player, Position, Staff } from '../../domain/types';

export interface PlaystyleProfile {
  /** Possession control modifier (-0.04 to +0.04). */
  possessionBias: number;
  /** Shot creation tempo modifier (-0.025 to +0.025). */
  shotTempoBias: number;
  /** Finishing / technical quality modifier (-0.025 to +0.025). */
  finishingBias: number;
  /** Defensive compactness modifier (-0.025 to +0.025). */
  defensiveStructureBias: number;
  /** Physical duel / foul intensity multiplier (~0.85 to 1.18). */
  foulIntensity: number;
  /** Per-minute stamina drain multiplier (~0.84 to 1.12; lower = better endurance). */
  staminaDrainMultiplier: number;
}

export interface AttributeBias {
  pace: number;
  shooting: number;
  passing: number;
  dribbling: number;
  defending: number;
  physical: number;
  discipline: number;
}

export const CONTINENTAL_PROFILES: Record<Confederation, PlaystyleProfile> = {
  // Structured tactical balance, strong passing & defensive organization.
  UEFA: {
    possessionBias: 0.022,
    shotTempoBias: 0.004,
    finishingBias: 0.010,
    defensiveStructureBias: 0.015,
    foulIntensity: 0.96,
    staminaDrainMultiplier: 1.00,
  },
  // Technical flair, lethal 1v1 finishing, fierce physical duels ("garra").
  CONMEBOL: {
    possessionBias: 0.014,
    shotTempoBias: 0.012,
    finishingBias: 0.018,
    defensiveStructureBias: 0.002,
    foulIntensity: 1.14,
    staminaDrainMultiplier: 1.05,
  },
  // Direct, physical, intense transition football.
  CONCACAF: {
    possessionBias: -0.010,
    shotTempoBias: 0.010,
    finishingBias: 0.000,
    defensiveStructureBias: 0.004,
    foulIntensity: 1.12,
    staminaDrainMultiplier: 0.95,
  },
  // Explosive pace, athletic duels, and superior late-game stamina endurance.
  CAF: {
    possessionBias: -0.012,
    shotTempoBias: 0.016,
    finishingBias: 0.004,
    defensiveStructureBias: -0.004,
    foulIntensity: 1.08,
    staminaDrainMultiplier: 0.86,
  },
  // High work-rate, disciplined pressing, clean tackling, sustained stamina.
  AFC: {
    possessionBias: 0.006,
    shotTempoBias: 0.002,
    finishingBias: -0.004,
    defensiveStructureBias: 0.008,
    foulIntensity: 0.86,
    staminaDrainMultiplier: 0.89,
  },
  // Direct, athletic, open matches with looser defensive structure.
  OFC: {
    possessionBias: -0.022,
    shotTempoBias: 0.008,
    finishingBias: -0.010,
    defensiveStructureBias: -0.014,
    foulIntensity: 1.02,
    staminaDrainMultiplier: 1.07,
  },
};

const CONTINENTAL_ATTRIBUTE_BIASES: Record<Confederation, AttributeBias> = {
  UEFA: { pace: 0, shooting: 1, passing: 2, dribbling: 0, defending: 1, physical: 0, discipline: 3 },
  CONMEBOL: { pace: 1, shooting: 1, passing: 1, dribbling: 3, defending: -1, physical: -1, discipline: -5 },
  CONCACAF: { pace: 2, shooting: 0, passing: -1, dribbling: 0, defending: 0, physical: 2, discipline: -3 },
  CAF: { pace: 3, shooting: 0, passing: -2, dribbling: 1, defending: 0, physical: 3, discipline: -2 },
  AFC: { pace: 2, shooting: -1, passing: 2, dribbling: 1, defending: 0, physical: -2, discipline: 6 },
  OFC: { pace: 1, shooting: -1, passing: -2, dribbling: -1, defending: 0, physical: 3, discipline: 1 },
};

const COUNTRY_PLAYSTYLE_OVERRIDES: Partial<Record<CountryId, Partial<PlaystyleProfile>>> = {
  // UEFA
  'country:esp': { possessionBias: 0.036, finishingBias: 0.014, foulIntensity: 0.90 },
  'country:ita': { defensiveStructureBias: 0.024, possessionBias: 0.016, foulIntensity: 1.02 },
  'country:eng': { shotTempoBias: 0.014, staminaDrainMultiplier: 0.96, foulIntensity: 1.00 },
  'country:ger': { shotTempoBias: 0.014, defensiveStructureBias: 0.016, staminaDrainMultiplier: 0.95 },
  'country:fra': { shotTempoBias: 0.012, finishingBias: 0.014, staminaDrainMultiplier: 0.94 },
  'country:ned': { possessionBias: 0.028, shotTempoBias: 0.010, defensiveStructureBias: 0.008 },
  'country:por': { possessionBias: 0.024, finishingBias: 0.014 },
  'country:rus': { defensiveStructureBias: 0.018, shotTempoBias: 0.008, foulIntensity: 1.04, staminaDrainMultiplier: 0.94 },
  // CONMEBOL
  'country:bra': { possessionBias: 0.022, finishingBias: 0.022, shotTempoBias: 0.014 },
  'country:arg': { possessionBias: 0.018, finishingBias: 0.020, foulIntensity: 1.16 },
  'country:uru': { defensiveStructureBias: 0.014, foulIntensity: 1.20, staminaDrainMultiplier: 0.98 },
  'country:col': { shotTempoBias: 0.016, staminaDrainMultiplier: 0.96 },
  // CAF
  'country:mar': { defensiveStructureBias: 0.014, possessionBias: 0.004, staminaDrainMultiplier: 0.87 },
  'country:sen': { defensiveStructureBias: 0.008, staminaDrainMultiplier: 0.84 },
  'country:nga': { shotTempoBias: 0.020, staminaDrainMultiplier: 0.85 },
  'country:egy': { defensiveStructureBias: 0.010, finishingBias: 0.010 },
  // AFC
  'country:jpn': { possessionBias: 0.022, foulIntensity: 0.80, staminaDrainMultiplier: 0.86 },
  'country:kor': { shotTempoBias: 0.010, foulIntensity: 0.88, staminaDrainMultiplier: 0.85 },
  'country:aus': { defensiveStructureBias: 0.010, foulIntensity: 1.04, staminaDrainMultiplier: 0.92 },
  'country:irn': { defensiveStructureBias: 0.014, foulIntensity: 1.06 },
  // CONCACAF
  'country:usa': { shotTempoBias: 0.014, staminaDrainMultiplier: 0.90, foulIntensity: 1.02 },
  'country:mex': { possessionBias: 0.008, finishingBias: 0.008, foulIntensity: 1.14 },
  // OFC
  'country:nzl': { defensiveStructureBias: 0.000, staminaDrainMultiplier: 1.02 },
};

const COUNTRY_ATTRIBUTE_OVERRIDES: Partial<Record<CountryId, Partial<AttributeBias>>> = {
  'country:esp': { passing: 4, dribbling: 2, physical: -1, discipline: 4 },
  'country:ita': { defending: 4, passing: 2, pace: -1, discipline: 2 },
  'country:eng': { pace: 2, physical: 2, shooting: 1, passing: 0 },
  'country:ger': { physical: 2, defending: 2, passing: 2, discipline: 5 },
  'country:fra': { pace: 2, physical: 2, dribbling: 2, defending: 1 },
  'country:ned': { passing: 3, dribbling: 2, shooting: 1 },
  'country:rus': { physical: 3, defending: 2, shooting: 1, discipline: 2 },
  'country:bra': { dribbling: 5, pace: 2, shooting: 2, defending: -2, physical: -1, discipline: -4 },
  'country:arg': { dribbling: 4, passing: 2, shooting: 2, defending: 0, discipline: -6 },
  'country:uru': { defending: 3, physical: 3, shooting: 1, discipline: -6 },
  'country:nga': { pace: 4, physical: 4, dribbling: 1, passing: -2 },
  'country:sen': { pace: 3, physical: 4, defending: 2, passing: -1 },
  'country:mar': { dribbling: 3, defending: 2, passing: 1, physical: 1 },
  'country:jpn': { passing: 4, pace: 2, dribbling: 2, physical: -3, discipline: 9 },
  'country:kor': { pace: 3, physical: 1, passing: 2, shooting: 1, discipline: 6 },
  'country:usa': { pace: 3, physical: 3, passing: 0, discipline: 2 },
  'country:mex': { dribbling: 2, passing: 1, physical: 0, discipline: -4 },
  'country:nzl': { physical: 4, defending: 1, dribbling: -2 },
};

const POSITION_STAMINA_DRAIN: Record<Position, number> = {
  GK: 0.08,
  CB: 0.21,
  LB: 0.27,
  RB: 0.27,
  DM: 0.27,
  CM: 0.29,
  AM: 0.27,
  LW: 0.29,
  RW: 0.29,
  ST: 0.24,
};

const NEUTRAL_PROFILE: PlaystyleProfile = CONTINENTAL_PROFILES.UEFA;

// Small simulation tendencies; individual position ranges still overlap widely.
const CONTINENTAL_PHYSIQUE_BIASES: Record<Confederation, { heightCm: number; weightKg: number }> = {
  UEFA: { heightCm: 0, weightKg: 0 },
  CONMEBOL: { heightCm: -1, weightKg: -1 },
  CONCACAF: { heightCm: 1, weightKg: 1 },
  CAF: { heightCm: 1, weightKg: 2 },
  AFC: { heightCm: -2, weightKg: -2 },
  OFC: { heightCm: 2, weightKg: 2 },
};

const COUNTRY_PHYSIQUE_OVERRIDES: Partial<Record<CountryId, { heightCm: number; weightKg: number }>> = {
  'country:rus': { heightCm: 1, weightKg: 1 },
};

export function getCountryPhysiqueBias(country: Country | undefined): { heightCm: number; weightKg: number } {
  if (!country) return { heightCm: 0, weightKg: 0 };
  return COUNTRY_PHYSIQUE_OVERRIDES[country.id] ?? CONTINENTAL_PHYSIQUE_BIASES[country.confederation];
}

export function computeSideDuelAverage(players: readonly Player[]): number | undefined {
  let total = 0;
  let count = 0;
  for (let i = 0; i < players.length; i += 1) {
    const player = players[i];
    if (player.position === 'GK') continue;
    total += (player.heightCm - 180) * 0.35 + (player.weightKg - 75) * 0.2
      + (player.attributes.physical - 65) * 0.15;
    count += 1;
  }
  return count === 0 ? undefined : total / count;
}

export function getDuelBiasFromAverages(
  attack: number | undefined,
  defense: number | undefined,
): number {
  if (attack === undefined || defense === undefined) return 0;
  return Math.max(-0.012, Math.min(0.012, (attack - defense) / 1000));
}

/** Outfield duels affect shot creation by at most 1.2 percentage points. */
export function getTeamDuelBias(attacking: readonly Player[], defending: readonly Player[]): number {
  return getDuelBiasFromAverages(computeSideDuelAverage(attacking), computeSideDuelAverage(defending));
}

export function getCountryPlaystyleProfile(country: Country | undefined): PlaystyleProfile {
  if (!country) return NEUTRAL_PROFILE;
  const base = CONTINENTAL_PROFILES[country.confederation];
  const override = COUNTRY_PLAYSTYLE_OVERRIDES[country.id];
  if (!override) return base;
  return {
    possessionBias: override.possessionBias ?? base.possessionBias,
    shotTempoBias: override.shotTempoBias ?? base.shotTempoBias,
    finishingBias: override.finishingBias ?? base.finishingBias,
    defensiveStructureBias: override.defensiveStructureBias ?? base.defensiveStructureBias,
    foulIntensity: override.foulIntensity ?? base.foulIntensity,
    staminaDrainMultiplier: override.staminaDrainMultiplier ?? base.staminaDrainMultiplier,
  };
}

export function getCountryAttributeBias(country: Country | undefined): AttributeBias {
  if (!country) {
    return { pace: 0, shooting: 0, passing: 0, dribbling: 0, defending: 0, physical: 0, discipline: 0 };
  }
  const base = CONTINENTAL_ATTRIBUTE_BIASES[country.confederation];
  const override = COUNTRY_ATTRIBUTE_OVERRIDES[country.id];
  if (!override) return base;
  return {
    pace: override.pace ?? base.pace,
    shooting: override.shooting ?? base.shooting,
    passing: override.passing ?? base.passing,
    dribbling: override.dribbling ?? base.dribbling,
    defending: override.defending ?? base.defending,
    physical: override.physical ?? base.physical,
    discipline: override.discipline ?? base.discipline,
  };
}

/**
 * Blends 60% club country/confederation football culture with 40% active XI nationalities.
 */
export function getTeamPlaystyleProfile(
  club: Club,
  activePlayers: readonly Player[],
  countries?: Record<CountryId, Country>,
): PlaystyleProfile {
  if (!countries) return NEUTRAL_PROFILE;
  const clubProfile = getCountryPlaystyleProfile(countries[club.countryId]);
  if (activePlayers.length === 0) return clubProfile;

  let pos = 0;
  let tempo = 0;
  let fin = 0;
  let def = 0;
  let foul = 0;
  let stam = 0;
  for (let i = 0; i < activePlayers.length; i += 1) {
    const p = getCountryPlaystyleProfile(countries[activePlayers[i].nationalityId]);
    pos += p.possessionBias;
    tempo += p.shotTempoBias;
    fin += p.finishingBias;
    def += p.defensiveStructureBias;
    foul += p.foulIntensity;
    stam += p.staminaDrainMultiplier;
  }
  const n = activePlayers.length;
  return {
    possessionBias: clubProfile.possessionBias * 0.6 + (pos / n) * 0.4,
    shotTempoBias: clubProfile.shotTempoBias * 0.6 + (tempo / n) * 0.4,
    finishingBias: clubProfile.finishingBias * 0.6 + (fin / n) * 0.4,
    defensiveStructureBias: clubProfile.defensiveStructureBias * 0.6 + (def / n) * 0.4,
    foulIntensity: clubProfile.foulIntensity * 0.6 + (foul / n) * 0.4,
    staminaDrainMultiplier: clubProfile.staminaDrainMultiplier * 0.6 + (stam / n) * 0.4,
  };
}

export function getPlayerStaminaDrain(
  player: Player,
  countries: Record<CountryId, Country> | undefined,
  coachStyle: Staff['style'],
  isSub = false,
): number {
  const basePosDrain = POSITION_STAMINA_DRAIN[player.position];
  const physicalFactor = 1.24 - Math.min(99, Math.max(25, player.attributes.physical)) / 210;
  const nationalFactor = countries
    ? getCountryPlaystyleProfile(countries[player.nationalityId]).staminaDrainMultiplier
    : 1.0;
  const styleFactor = coachStyle === 'attacking' ? 1.07 : coachStyle === 'defensive' ? 0.94 : 1.0;
  const subFactor = isSub ? 0.72 : 1.0;
  const buildFactor = 1 + Math.max(-0.03, Math.min(0.03,
    (player.weightKg - (player.heightCm - 105)) * 0.002,
  ));
  return Math.max(0.05, basePosDrain * physicalFactor * nationalFactor * styleFactor * subFactor * buildFactor);
}
