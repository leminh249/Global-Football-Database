import { wave4UefaA } from './wave4/uefaA.mjs';
import { wave4UefaB } from './wave4/uefaB.mjs';
import { wave4Caf } from './wave4/caf.mjs';
import { wave4Afc } from './wave4/afc.mjs';
import { wave4Concacaf } from './wave4/concacaf.mjs';

// 35 new tier-1 league nations: 20 UEFA, 8 CAF, 5 AFC, 2 CONCACAF.
export const wave4NewNations = [
  ...wave4UefaA,
  ...wave4UefaB,
  ...wave4Caf,
  ...wave4Afc,
  ...wave4Concacaf,
];
