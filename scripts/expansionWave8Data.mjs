import { wave8Uefa } from './wave8/uefa.mjs';
import { wave8Conmebol } from './wave8/conmebol.mjs';
import { wave8Concacaf } from './wave8/concacaf.mjs';
import { wave8Afc } from './wave8/afc.mjs';
import { wave8Caf } from './wave8/caf.mjs';
import { wave8Ofc } from './wave8/ofc.mjs';

// 34 new second divisions across all 6 confederations, 8 real clubs each (272 clubs).
// Logos are fetched strictly from verified football Wikipedia/Wikimedia infoboxes,
// falling back ONLY to the verified national football federation crest — never photos or generated SVGs.
export const wave8Tier2Leagues = [
  ...wave8Uefa,
  ...wave8Conmebol,
  ...wave8Concacaf,
  ...wave8Afc,
  ...wave8Caf,
  ...wave8Ofc,
];
