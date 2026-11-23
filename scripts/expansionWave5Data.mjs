import { wave5Afc } from './wave5/afc.mjs';
import { wave5Caf } from './wave5/caf.mjs';
import { wave5Concacaf } from './wave5/concacaf.mjs';

// 24 new tier-1 league nations: 8 AFC, 10 CAF, 6 CONCACAF.
export const wave5NewNations = [
  ...wave5Afc,
  ...wave5Caf,
  ...wave5Concacaf,
];
