import { wave7Uefa } from './wave7/uefa.mjs';
import { wave7Conmebol } from './wave7/conmebol.mjs';
import { wave7Concacaf } from './wave7/concacaf.mjs';
import { wave7Afc } from './wave7/afc.mjs';
import { wave7Caf } from './wave7/caf.mjs';
import { wave7Ofc } from './wave7/ofc.mjs';

// 12 new second divisions (2 per confederation), 8 real clubs each.
// Logos are resolved from Wikipedia/Wikimedia; an empty wikiFile means "try the article image,
// then fall back to the national federation crest" — never a generated placeholder.
export const wave7Tier2Leagues = [
  ...wave7Uefa,
  ...wave7Conmebol,
  ...wave7Concacaf,
  ...wave7Afc,
  ...wave7Caf,
  ...wave7Ofc,
];
