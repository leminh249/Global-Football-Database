// Wave 3 OFC: 2 new league nations.

const FEDERATION = {
  van: 'Vanuatu_Football_Federation_Logo.svg',
  sam: 'Football_Federation_Samoa_logo_(2025).png',
};

export const wave3Ofc = [
  {
    countryId: 'country:van',
    league: {
      id: 'competition:van-national-super-league',
      slug: 'van-national-super-league',
      name: 'VFF National Super League',
      shortName: 'VFF Super League',
      tier: 1,
      teamCount: 8,
      wikiTitle: 'VFF National Super League',
      wikiFile: FEDERATION.van,
    },
    cup: {
      id: 'competition:van-fa-cup',
      slug: 'van-fa-cup',
      name: 'Vanuatu FA Cup',
      shortName: 'Vanuatu Cup',
      teamCount: 8,
      wikiTitle: 'Vanuatu FA Cup',
      wikiFile: FEDERATION.van,
    },
    superCup: {
      id: 'competition:van-super-cup',
      slug: 'van-super-cup',
      name: 'Vanuatu Super Cup',
      shortName: 'VAN Super Cup',
      wikiTitle: 'Vanuatu Football Federation',
      wikiFile: FEDERATION.van,
    },
    clubs: [
      { slug: 'ifira-black-bird', name: 'Ifira Black Bird FC', shortName: 'Ifira Black Bird', city: 'Port Vila', stadium: 'Korman Stadium', capacity: 6500, founded: 1921, colors: { primary: '#000000', secondary: '#FFFFFF' }, reputation: 45, transferBudget: 120000, wageBudget: 300000, wikiTitle: 'Ifira Black Bird F.C.' },
      { slug: 'galaxy', name: 'Galaxy FC', shortName: 'Galaxy', city: 'Port Vila', stadium: 'Korman Stadium', capacity: 6500, founded: 2010, colors: { primary: '#FDB913', secondary: '#000000' }, reputation: 44, transferBudget: 110000, wageBudget: 280000, wikiTitle: 'Galaxy FC' },
      { slug: 'erakor-golden-star', name: 'Erakor Golden Star FC', shortName: 'Erakor Golden Star', city: 'Port Vila', stadium: 'Korman Stadium', capacity: 6500, founded: 1945, colors: { primary: '#FDB913', secondary: '#007A33' }, reputation: 43, transferBudget: 100000, wageBudget: 260000, wikiTitle: 'Erakor Golden Star F.C.' },
      { slug: 'tafea', name: 'Tafea FC', shortName: 'Tafea', city: 'Port Vila', stadium: 'Korman Stadium', capacity: 6500, founded: 1971, colors: { primary: '#007A33', secondary: '#FFFFFF' }, reputation: 44, transferBudget: 110000, wageBudget: 280000, wikiTitle: 'Tafea F.C.' },
      { slug: 'amicale', name: 'Amicale FC', shortName: 'Amicale', city: 'Port Vila', stadium: 'Korman Stadium', capacity: 6500, founded: 2007, colors: { primary: '#003399', secondary: '#FFFFFF' }, reputation: 43, transferBudget: 100000, wageBudget: 260000, wikiTitle: 'Amicale F.C.' },
      { slug: 'vaipuna', name: 'Vaipuna SC', shortName: 'Vaipuna', city: 'Port Vila', stadium: 'Port Vila Stadium', capacity: 5000, founded: 2015, colors: { primary: '#E30613', secondary: '#FFFFFF' }, reputation: 42, transferBudget: 90000, wageBudget: 240000, wikiTitle: 'Vaipuna SC' },
      { slug: 'yatel', name: 'Yatel FC', shortName: 'Yatel', city: 'Port Vila', stadium: 'Port Vila Stadium', capacity: 5000, founded: 2005, colors: { primary: '#007A33', secondary: '#FDB913' }, reputation: 41, transferBudget: 80000, wageBudget: 220000, wikiTitle: 'Yatel F.C.' },
      { slug: 'mauriki', name: 'Mauriki FC', shortName: 'Mauriki', city: 'Port Vila', stadium: 'Port Vila Stadium', capacity: 5000, founded: 2012, colors: { primary: '#003399', secondary: '#FFFFFF' }, reputation: 40, transferBudget: 75000, wageBudget: 200000, wikiTitle: 'Mauriki F.C.' },
    ],
  },
  {
    countryId: 'country:sam',
    league: {
      id: 'competition:sam-national-league',
      slug: 'sam-national-league',
      name: 'Samoa National League',
      shortName: 'Samoa National League',
      tier: 1,
      teamCount: 8,
      wikiTitle: 'Samoa National League',
      wikiFile: FEDERATION.sam,
    },
    cup: {
      id: 'competition:sam-cup',
      slug: 'sam-cup',
      name: 'Samoa Cup',
      shortName: 'Samoa Cup',
      teamCount: 8,
      wikiTitle: 'Samoa Cup',
      wikiFile: FEDERATION.sam,
    },
    superCup: {
      id: 'competition:sam-super-cup',
      slug: 'sam-super-cup',
      name: 'Samoa Super Cup',
      shortName: 'SAM Super Cup',
      wikiTitle: 'Football Federation Samoa',
      wikiFile: FEDERATION.sam,
    },
    clubs: [
      { slug: 'lupe-o-le-soaga', name: 'Lupe o le Soaga SC', shortName: 'Lupe o le Soaga', city: 'Apia', stadium: 'Toleafoa J.S. Blatter Complex', capacity: 3500, founded: 2010, colors: { primary: '#003399', secondary: '#FFFFFF' }, reputation: 42, transferBudget: 90000, wageBudget: 240000, wikiTitle: 'Lupe o le Soaga SC' },
      { slug: 'kiwi', name: 'Kiwi FC', shortName: 'Kiwi', city: 'Apia', stadium: 'Toleafoa J.S. Blatter Complex', capacity: 3500, founded: 1978, colors: { primary: '#007A33', secondary: '#FFFFFF' }, reputation: 40, transferBudget: 80000, wageBudget: 220000, wikiTitle: 'Kiwi F.C.' },
      { slug: 'vaivase-tai', name: 'Vaivase-Tai FC', shortName: 'Vaivase-Tai', city: 'Apia', stadium: 'Toleafoa J.S. Blatter Complex', capacity: 3500, founded: 1979, colors: { primary: '#FDB913', secondary: '#003399' }, reputation: 39, transferBudget: 75000, wageBudget: 200000, wikiTitle: 'Vaivase-Tai F.C.' },
      { slug: 'lepea', name: 'Lepea FC', shortName: 'Lepea', city: 'Apia', stadium: 'Toleafoa J.S. Blatter Complex', capacity: 3500, founded: 1980, colors: { primary: '#E30613', secondary: '#FFFFFF' }, reputation: 38, transferBudget: 70000, wageBudget: 190000, wikiTitle: 'Lepea F.C.' },
      { slug: 'moataa', name: "Moata'a FC", shortName: "Moata'a", city: 'Apia', stadium: 'Toleafoa J.S. Blatter Complex', capacity: 3500, founded: 1985, colors: { primary: '#003399', secondary: '#FFFFFF' }, reputation: 38, transferBudget: 70000, wageBudget: 190000, wikiTitle: "Moata'a FC" },
      { slug: 'vaimoso', name: 'Vaimoso FC', shortName: 'Vaimoso', city: 'Apia', stadium: 'Toleafoa J.S. Blatter Complex', capacity: 3500, founded: 1982, colors: { primary: '#007A33', secondary: '#FFFFFF' }, reputation: 37, transferBudget: 65000, wageBudget: 180000, wikiTitle: 'Vaimoso F.C.' },
      { slug: 'fc-samoa', name: 'FC Samoa', shortName: 'FC Samoa', city: 'Apia', stadium: 'Toleafoa J.S. Blatter Complex', capacity: 3500, founded: 2015, colors: { primary: '#000000', secondary: '#FFFFFF' }, reputation: 36, transferBudget: 60000, wageBudget: 170000, wikiTitle: 'FC Samoa' },
      { slug: 'sogi', name: 'Sogi SC', shortName: 'Sogi', city: 'Apia', stadium: 'Toleafoa J.S. Blatter Complex', capacity: 3500, founded: 1990, colors: { primary: '#FDB913', secondary: '#000000' }, reputation: 36, transferBudget: 60000, wageBudget: 170000, wikiTitle: 'Sogi SC' },
    ],
  },
];
