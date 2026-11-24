import { wave6Uefa } from './wave6/uefa.mjs';
import { wave6Ofc } from './wave6/ofc.mjs';
import { wave6Concacaf } from './wave6/concacaf.mjs';
import { wave6Afc } from './wave6/afc.mjs';
import { wave6CafA } from './wave6/cafA.mjs';
import { wave6CafB } from './wave6/cafB.mjs';

// 45 remaining FIFA nations (3 UEFA, 3 OFC, 11 CONCACAF, 12 AFC, 16 CAF) -> 211/211 total coverage.
export const wave6NewNations = [
  ...wave6Uefa,
  ...wave6Ofc,
  ...wave6Concacaf,
  ...wave6Afc,
  ...wave6CafA,
  ...wave6CafB,
];
