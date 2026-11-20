import { assertReferentialIntegrity, gameStateSchema } from '../domain/schema';
import type { GameState } from '../domain/types';
import { normalizeCareerDisplayNames } from './personNames';

export function validateCareer(value: unknown): GameState | null {
  if (value === undefined || value === null) return null;
  const parsed = gameStateSchema.safeParse(value);
  if (!parsed.success) return null;
  try {
    assertReferentialIntegrity(parsed.data);
  } catch {
    return null;
  }
  normalizeCareerDisplayNames(parsed.data);
  return parsed.data;
}
