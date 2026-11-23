// Expansion: add real clubs to four existing UEFA top flights.
// Existing seed clubs stay; only new clubs are listed here.
// Slugs are country-code-free: the build scripts prefix them (club:${countryCode}-${slug}).

export const uefaExpansion = [
  {
    competitionId: 'competition:gre-super-league',
    countryId: 'country:gre',
    clubs: [
      { slug: 'ael-larissa', name: 'Athlitiki Enosi Larissa F.C.', shortName: 'AEL Larissa', city: 'Larissa', stadium: 'AEL FC Arena', capacity: 17118, founded: 1964, colors: { primary: '#DC143C', secondary: '#FFFFFF' }, reputation: 66, transferBudget: 2200000, wageBudget: 5000000, wikiTitle: 'Athlitiki Enosi Larissa F.C.' },
      { slug: 'panetolikos', name: 'Panetolikos F.C.', shortName: 'Panetolikos', city: 'Agrinio', stadium: 'Panetolikos Stadium', capacity: 7321, founded: 1926, colors: { primary: '#FFCC00', secondary: '#0000FF' }, reputation: 64, transferBudget: 1800000, wageBudget: 4000000, wikiTitle: 'Panetolikos F.C.' },
      { slug: 'levadiakos', name: 'Levadiakos F.C.', shortName: 'Levadiakos', city: 'Livadeia', stadium: 'Levadia Municipal Stadium', capacity: 5915, founded: 1961, colors: { primary: '#005754', secondary: '#FFFFFF' }, reputation: 63, transferBudget: 1600000, wageBudget: 3600000, wikiTitle: 'Levadiakos F.C.' },
      { slug: 'panserraikos', name: 'Panserraikos F.C.', shortName: 'Panserraikos', city: 'Serres', stadium: 'Serres Municipal Stadium', capacity: 9500, founded: 1964, colors: { primary: '#E30613', secondary: '#FFFFFF' }, reputation: 62, transferBudget: 1500000, wageBudget: 3300000, wikiTitle: 'Panserraikos F.C.' },
      { slug: 'volos', name: 'Volos F.C.', shortName: 'Volos', city: 'Volos', stadium: 'Panthessaliko Stadium', capacity: 22700, founded: 2017, colors: { primary: '#E30613', secondary: '#003399' }, reputation: 61, transferBudget: 1400000, wageBudget: 3100000, wikiTitle: 'Volos F.C.' },
      { slug: 'kifisia', name: 'A.E. Kifisia F.C.', shortName: 'Kifisia', city: 'Kifissia', stadium: 'Neapoli Stadium', capacity: 5500, founded: 2012, colors: { primary: '#002147', secondary: '#FFFFFF' }, reputation: 60, transferBudget: 1300000, wageBudget: 2900000, wikiTitle: 'A.E. Kifisia F.C.' },
    ],
  },
  {
    competitionId: 'competition:cze-first-league',
    countryId: 'country:cze',
    clubs: [
      { slug: 'jablonec', name: 'FK Jablonec', shortName: 'Jablonec', city: 'Jablonec nad Nisou', stadium: 'Stadion Střelnice', capacity: 5690, founded: 1945, colors: { primary: '#0B6121', secondary: '#FFFFFF' }, reputation: 66, transferBudget: 2800000, wageBudget: 6000000, wikiTitle: 'FK Jablonec' },
      { slug: 'hradec-kralove', name: 'FC Hradec Králové', shortName: 'Hradec Králové', city: 'Hradec Králové', stadium: 'Malšovická aréna', capacity: 9300, founded: 1905, colors: { primary: '#FFFFFF', secondary: '#000000' }, reputation: 66, transferBudget: 2800000, wageBudget: 6000000, wikiTitle: 'FC Hradec Králové' },
      { slug: 'teplice', name: 'FK Teplice', shortName: 'Teplice', city: 'Teplice', stadium: 'Na Stínadlech', capacity: 17078, founded: 1945, colors: { primary: '#FFCC00', secondary: '#0033FF' }, reputation: 65, transferBudget: 2400000, wageBudget: 5200000, wikiTitle: 'FK Teplice' },
      { slug: 'dukla-prague', name: 'FK Dukla Prague', shortName: 'Dukla Prague', city: 'Prague', stadium: 'Stadion Juliska', capacity: 8150, founded: 1948, colors: { primary: '#FFCC00', secondary: '#800010' }, reputation: 64, transferBudget: 2200000, wageBudget: 4800000, wikiTitle: 'FK Dukla Prague' },
      { slug: 'slovacko', name: '1. FC Slovácko', shortName: 'Slovácko', city: 'Uherské Hradiště', stadium: 'Městský fotbalový stadion Miroslava Valenty', capacity: 8121, founded: 1927, colors: { primary: '#000060', secondary: '#FFFFFF' }, reputation: 64, transferBudget: 2000000, wageBudget: 4500000, wikiTitle: '1. FC Slovácko' },
      { slug: 'zlin', name: 'FC Zlín', shortName: 'Zlín', city: 'Zlín', stadium: 'Letná Stadion', capacity: 5898, founded: 1919, colors: { primary: '#FFCC00', secondary: '#0000FF' }, reputation: 63, transferBudget: 1800000, wageBudget: 4000000, wikiTitle: 'FC Zlín' },
      { slug: 'karvina', name: 'MFK Karviná', shortName: 'Karviná', city: 'Karviná', stadium: 'Městský stadion', capacity: 4833, founded: 2003, colors: { primary: '#007A33', secondary: '#FFFFFF' }, reputation: 63, transferBudget: 1800000, wageBudget: 4000000, wikiTitle: 'MFK Karviná' },
      { slug: 'pardubice', name: 'FK Pardubice', shortName: 'Pardubice', city: 'Pardubice', stadium: 'CFIG Arena', capacity: 4620, founded: 2008, colors: { primary: '#E30613', secondary: '#FFFFFF' }, reputation: 62, transferBudget: 1600000, wageBudget: 3600000, wikiTitle: 'FK Pardubice' },
    ],
  },
  {
    competitionId: 'competition:rou-liga-i',
    countryId: 'country:rou',
    clubs: [
      { slug: 'universitatea-cluj', name: 'FC Universitatea Cluj', shortName: 'U Cluj', city: 'Cluj-Napoca', stadium: 'Cluj Arena', capacity: 30201, founded: 1919, colors: { primary: '#FFFFFF', secondary: '#000000' }, reputation: 70, transferBudget: 4000000, wageBudget: 8500000, wikiTitle: 'FC Universitatea Cluj' },
      { slug: 'arges-pitesti', name: 'FC Argeș Pitești', shortName: 'Argeș Pitești', city: 'Pitești', stadium: 'Orășenesc Stadium', capacity: 5948, founded: 1953, colors: { primary: '#6A0DAD', secondary: '#FFFFFF' }, reputation: 68, transferBudget: 3200000, wageBudget: 6800000, wikiTitle: 'FC Argeș Pitești' },
      { slug: 'uta-arad', name: 'FC UTA Arad', shortName: 'UTA Arad', city: 'Arad', stadium: 'Francisc von Neuman Stadium', capacity: 11500, founded: 1945, colors: { primary: '#E30613', secondary: '#FFFFFF' }, reputation: 68, transferBudget: 3000000, wageBudget: 6500000, wikiTitle: 'FC UTA Arad' },
      { slug: 'otelul-galati', name: 'ASC Oțelul Galați', shortName: 'Oțelul Galați', city: 'Galați', stadium: 'Oțelul Stadium', capacity: 13500, founded: 1964, colors: { primary: '#E30613', secondary: '#FFFFFF' }, reputation: 67, transferBudget: 2600000, wageBudget: 5700000, wikiTitle: 'ASC Oțelul Galați' },
      { slug: 'botosani', name: 'FC Botoșani', shortName: 'Botoșani', city: 'Botoșani', stadium: 'Botoșani Municipal Stadium', capacity: 7782, founded: 2001, colors: { primary: '#FFFFFF', secondary: '#EF0000' }, reputation: 66, transferBudget: 2200000, wageBudget: 4900000, wikiTitle: 'FC Botoșani' },
      { slug: 'csikszereda', name: 'FK Csíkszereda Miercurea Ciuc', shortName: 'Csíkszereda', city: 'Miercurea Ciuc', stadium: 'Miercurea Ciuc Municipal Stadium', capacity: 2480, founded: 1904, colors: { primary: '#E30613', secondary: '#000000' }, reputation: 65, transferBudget: 2000000, wageBudget: 4500000, wikiTitle: 'FK Csíkszereda Miercurea Ciuc' },
      { slug: 'unirea-slobozia', name: 'AFC Unirea Slobozia', shortName: 'Unirea Slobozia', city: 'Slobozia', stadium: 'May 1 Stadium', capacity: 6000, founded: 1955, colors: { primary: '#003399', secondary: '#FFCC00' }, reputation: 64, transferBudget: 1800000, wageBudget: 4000000, wikiTitle: 'AFC Unirea Slobozia' },
      { slug: 'metaloglobus', name: 'FC Metaloglobus București', shortName: 'Metaloglobus', city: 'Bucharest', stadium: 'Metaloglobus Stadium', capacity: 1000, founded: 1936, colors: { primary: '#4B0082', secondary: '#FFFFFF' }, reputation: 63, transferBudget: 1600000, wageBudget: 3600000, wikiTitle: 'FC Metaloglobus București' },
    ],
  },
  {
    competitionId: 'competition:srb-superliga',
    countryId: 'country:srb',
    clubs: [
      { slug: 'zeleznicar-pancevo', name: 'FK Železničar Pančevo', shortName: 'Železničar Pančevo', city: 'Pančevo', stadium: 'SC Mladost Stadium', capacity: 2967, founded: 1947, colors: { primary: '#FFFFFF', secondary: '#000060' }, reputation: 67, transferBudget: 2600000, wageBudget: 5700000, wikiTitle: 'FK Železničar Pančevo' },
      { slug: 'novi-pazar', name: 'FK Novi Pazar', shortName: 'Novi Pazar', city: 'Novi Pazar', stadium: 'Novi Pazar City Stadium', capacity: 10000, founded: 1928, colors: { primary: '#003399', secondary: '#FFFFFF' }, reputation: 66, transferBudget: 2400000, wageBudget: 5200000, wikiTitle: 'FK Novi Pazar' },
      { slug: 'ofk-beograd', name: 'OFK Beograd', shortName: 'OFK Beograd', city: 'Belgrade', stadium: 'Omladinski Stadium', capacity: 10600, founded: 1911, colors: { primary: '#003399', secondary: '#FFFFFF' }, reputation: 66, transferBudget: 2200000, wageBudget: 4800000, wikiTitle: 'OFK Beograd' },
      { slug: 'radnik-surdulica', name: 'FK Radnik Surdulica', shortName: 'Radnik Surdulica', city: 'Surdulica', stadium: 'Surdulica City Stadium', capacity: 3312, founded: 1926, colors: { primary: '#003399', secondary: '#800000' }, reputation: 65, transferBudget: 2000000, wageBudget: 4400000, wikiTitle: 'FK Radnik Surdulica' },
      { slug: 'radnicki-1923', name: 'FK Radnički 1923', shortName: 'Radnički 1923', city: 'Kragujevac', stadium: 'Čika Dača Stadium', capacity: 15100, founded: 1923, colors: { primary: '#E30613', secondary: '#000000' }, reputation: 64, transferBudget: 1800000, wageBudget: 3900000, wikiTitle: 'FK Radnički 1923' },
      { slug: 'imt', name: 'FK IMT', shortName: 'IMT', city: 'New Belgrade', stadium: 'Lagator Stadium', capacity: 8030, founded: 1953, colors: { primary: '#E30613', secondary: '#003399' }, reputation: 64, transferBudget: 1800000, wageBudget: 4000000, wikiTitle: 'FK IMT' },
      { slug: 'mladost-lucani', name: 'FK Mladost Lučani', shortName: 'Mladost Lučani', city: 'Lučani', stadium: 'SRC Mr Radoš Milovanović', capacity: 6000, founded: 1952, colors: { primary: '#005BAC', secondary: '#FFFFFF' }, reputation: 63, transferBudget: 1650000, wageBudget: 3600000, wikiTitle: 'FK Mladost Lučani' },
      { slug: 'javor-ivanjica', name: 'FK Javor Ivanjica', shortName: 'Javor Ivanjica', city: 'Ivanjica', stadium: 'Javor Stadium', capacity: 5000, founded: 1912, colors: { primary: '#FFFFFF', secondary: '#E30613' }, reputation: 62, transferBudget: 1500000, wageBudget: 3400000, wikiTitle: 'FK Javor Ivanjica' },
    ],
  },
];
