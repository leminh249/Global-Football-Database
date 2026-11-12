export interface Rng {
  next(): number;
  int(min: number, max: number): number;
  chance(probability: number): boolean;
  pick<T>(items: readonly T[]): T;
  shuffle<T>(items: readonly T[]): T[];
  weighted<T>(items: readonly { value: T; weight: number }[]): T;
}

// xmur3: hashes an arbitrary string into a 32-bit seed sequence.
function xmur3(seed: string): () => number {
  let hash = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i += 1) {
    hash = Math.imul(hash ^ seed.charCodeAt(i), 3432918353);
    hash = (hash << 13) | (hash >>> 19);
  }
  return () => {
    hash = Math.imul(hash ^ (hash >>> 16), 2246822507);
    hash = Math.imul(hash ^ (hash >>> 13), 3266489909);
    hash ^= hash >>> 16;
    return hash >>> 0;
  };
}

// mulberry32: a fast, deterministic 32-bit PRNG returning values in [0, 1).
function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRng(seed: string): Rng {
  const next = mulberry32(xmur3(seed)());

  const int = (min: number, max: number): number => {
    if (max < min) {
      throw new RangeError(`Invalid integer range: ${min}..${max}`);
    }
    if (max === min) {
      return min;
    }
    return min + Math.floor(next() * (max - min + 1));
  };

  const chance = (probability: number): boolean => {
    if (probability <= 0) {
      return false;
    }
    if (probability >= 1) {
      return true;
    }
    return next() < probability;
  };

  const pick = <T>(items: readonly T[]): T => {
    if (items.length === 0) {
      throw new RangeError('Cannot pick from an empty array');
    }
    return items[Math.floor(next() * items.length)];
  };

  const shuffle = <T>(items: readonly T[]): T[] => {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i -= 1) {
      const j = Math.floor(next() * (i + 1));
      const temporary = result[i];
      result[i] = result[j];
      result[j] = temporary;
    }
    return result;
  };

  const weighted = <T>(items: readonly { value: T; weight: number }[]): T => {
    // Non-positive weights are ignored, so filtering first keeps the draw
    // order stable for the remaining entries.
    const eligible = items.filter((item) => item.weight > 0);
    if (eligible.length === 0) {
      throw new RangeError('Cannot pick when the weighted list is empty or every weight is non-positive');
    }

    const total = eligible.reduce((sum, item) => sum + item.weight, 0);
    let roll = next() * total;
    for (const item of eligible) {
      roll -= item.weight;
      if (roll < 0) {
        return item.value;
      }
    }

    // Floating-point rounding can leave roll at the total; the last eligible
    // entry is the only valid fallback.
    return eligible[eligible.length - 1].value;
  };

  return { next, int, chance, pick, shuffle, weighted };
}

export function weightedPick<T>(
  rng: Rng,
  items: readonly T[],
  weightOf: (item: T) => number,
): T {
  let total = 0;
  let lastEligible: T | undefined;
  let hasEligible = false;

  for (const item of items) {
    const weight = weightOf(item);
    if (weight <= 0) continue;
    total += weight;
    lastEligible = item;
    hasEligible = true;
  }

  if (!hasEligible) {
    throw new RangeError('Cannot pick when the weighted list is empty or every weight is non-positive');
  }

  let roll = rng.next() * total;
  for (const item of items) {
    const weight = weightOf(item);
    if (weight <= 0) continue;
    roll -= weight;
    if (roll < 0) return item;
  }

  return lastEligible as T;
}

