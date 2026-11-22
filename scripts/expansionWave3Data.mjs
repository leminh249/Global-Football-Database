import { wave3Uefa } from './wave3/uefa.mjs';
import { wave3Caf } from './wave3/caf.mjs';
import { wave3Afc } from './wave3/afc.mjs';
import { wave3Concacaf } from './wave3/concacaf.mjs';
import { wave3Ofc } from './wave3/ofc.mjs';
import { wave3Conmebol } from './wave3/conmebol.mjs';

// 25 new league nations: 8 UEFA, 6 CAF, 5 AFC, 4 CONCACAF, 2 OFC.
export const wave3NewNations = [
  ...wave3Uefa,
  ...wave3Caf,
  ...wave3Afc,
  ...wave3Concacaf,
  ...wave3Ofc,
];

// CONMEBOL already has all 10 nations in a top flight; add Uruguay's second tier instead.
export const wave3Tier2Leagues = wave3Conmebol;
