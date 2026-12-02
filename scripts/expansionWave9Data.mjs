import { wave9Uefa } from './wave9/uefa.mjs';
import { wave9Concacaf } from './wave9/concacaf.mjs';
import { wave9Afc } from './wave9/afc.mjs';
import { wave9Caf } from './wave9/caf.mjs';
import { wave9Ofc } from './wave9/ofc.mjs';

// 34 new second divisions across UEFA, CONCACAF, AFC, CAF, and OFC (CONMEBOL is already 10/10),
// 8 real clubs each (272 real clubs). Logos come strictly from verified football Wikipedia/Wikimedia
// infoboxes or verified national football federation crests.
export const wave9Tier2Leagues = [
  ...wave9Uefa,
  ...wave9Concacaf,
  ...wave9Afc,
  ...wave9Caf,
  ...wave9Ofc,
];
