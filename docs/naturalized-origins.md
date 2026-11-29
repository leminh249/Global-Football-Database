# Naturalized player generation

Birth-country weights are simulation tuning, not measured worldwide percentages.
They apply to newly generated senior and U19 squads. They do not rewrite existing
players' birth countries or names.

## Frequency

Most clubs start with no naturalized players. Senior squad chances are 18% at
elite clubs, 20% at strong clubs, 22% at mid-level clubs, 15% at lower clubs and
12% below reputation 50. A successful roll creates 1–2 players, or just one at
lower clubs. U19 chances are 6% at elite/strong/mid clubs and 3% at lower clubs,
always at most one player. This keeps the opening world population below 1%.

Residency naturalization still requires five continuous seasons, age 21 or above,
and no senior national-team cap tie. It stops creating additional naturalized
players when a club already has two active naturalized players (including U19).
This is a simulation guard, not a citizenship law. Transfers and existing saves
can contain larger groups; their citizenship is preserved.

## Origins

90% of the available weight goes to common origins in Europe, Africa and South
America. Before excluding the host country or applying host adjustments, that
group contains 34% European, 19% African and 47% South American weight. Brazil
and Argentina are the largest individual sources, alongside Spain, Portugal,
France, England, the Netherlands, Germany, Belgium, Italy, Serbia, Croatia,
Bosnia, Nigeria, Ghana, Cameroon, Senegal, Ivory Coast, Uruguay, Colombia and
Paraguay.

The remaining 10% is shared among other eligible countries. Asian, North/Central
American, Caribbean and Oceanian origins therefore remain possible but uncommon.
Countries require a name pool and must pass the existing recruitment eligibility
rules, including the top-100 filter at elite/strong clubs. If a custom world only
has common or only rare origins, its available group receives all the weight.

Host adjustments favour established examples: Brazil/Argentina/Uruguay to Italy,
Brazil to Portugal, the Netherlands to Indonesia, France to Spain, and European
birth countries to Morocco. These adjustments change origins, not squad counts.
Weights are cached using the existing eligibility cache; no network requests are
made during game generation.

## Research and limits

- [FIGC: Jorginho](https://www.figc.it/it/full-html?path=%2Fnazionali%2Fazzurri%2Fnazionale-a-archiviato%2Fultimi-convocati%2Fjorginho): Brazilian-born naturalized Italian.
- [Atalanta: Mateo Retegui](https://en.atalanta.it/news/mateo-retegui-another-ner-azzurro-in-bergamo): born in Argentina, Italian citizenship through descent.
- [UEFA: Deco](https://www.uefa.com/news/0252-0cd3991e3b1b-5811fc90cbba-1000--former-portugal-midfielder-deco-retires/): Brazilian-born Portugal international with dual citizenship.
- [FIFA: Breel Embolo](https://inside.fifa.com/tournaments/mens/worldcup/2018russia/news/embolo-switzerland-and-the-national-team-are-everything-to-me-2830757): born in Cameroon, moved to Switzerland as a child.
- [UEFA: Spain v France facts](https://www.uefa.com/uefaeuro/history/news/028f-1b4f63561f1c-4583ed30fbf8-1000--spain-vs-france-facts/): Laporte and Le Normand were born in France.
- [Barcelona: Kevin-Prince Boateng](https://www.fcbarcelona.com/en/football/first-team/news/980831/the-first-ghanaian-in-the-history-of-the-club): Berlin-born Ghana international.
- [CNA: Southeast Asian naturalization](https://www.channelnewsasia.com/sport/southeast-asia-football-naturalisation-foreign-talent-asean-championship-in-focus-4854286): Dutch-born players are prominent in Indonesia.
- [Cambridge: French or African?](https://www.cambridge.org/core/journals/public-humanities/article/french-or-african-the-nation-in-football/2902723DF5EC476CB179B4BD268D381A): European-born diaspora players and the distinction between ancestry and naturalization.

Foreign birth, citizenship by descent, residency naturalization and a change of
national-team allegiance are different real-world situations. The current game
uses one `naturalized` flag for generated foreign-born dual nationals. These
sources support plausible origin patterns, not exact weights or legal eligibility.
