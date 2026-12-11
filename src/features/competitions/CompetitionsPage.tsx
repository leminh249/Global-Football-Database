import { useCallback, useMemo } from 'react';
import ArrowUpRight from 'lucide-react/icons/arrow-up-right';
import CalendarDays from 'lucide-react/icons/calendar-days';
import RotateCcw from 'lucide-react/icons/rotate-ccw';
import X from 'lucide-react/icons/x';
import { Link, useSearchParams } from 'react-router-dom';
import { CompetitionLogo, Flag } from '../../components/domain';
import {
  Badge,
  Button,
  Card,
  Combobox,
  EmptyState,
  Input,
  PageHeader,
  ProgressBar,
  Select,
  Tabs,
  buttonClasses,
} from '../../components/ui';
import { currentSeason } from '../../domain/selectors';
import type { ClubId, Competition, CompetitionId, Country, CountryId, GameState } from '../../domain/types';
import { getMatchWinner } from '../../sim/match/knockout';
import { isInternationalCompetition } from '../../sim/international';
import { useCareerStore } from '../../store/careerStore';
import { getClubDisplay } from '../display';
import { getCompetitionTable } from '../queries';
import {
  filterCompetitions,
  matchesCategory,
  type CompetitionCategory,
} from './competitionFilters';
import { ConfederationRankingsTable } from './ConfederationRankingsTable';

interface CompetitionSummary {
  played: number;
  total: number;
  championId: ClubId | null;
  leaderId: ClubId | null;
}

const EMPTY_SUMMARY: CompetitionSummary = { played: 0, total: 0, championId: null, leaderId: null };

const CONTINENTAL_PRESTIGE: Record<string, number> = {
  'competition:uefa-champions-league': 1000,
  'competition:uefa-europa-league': 960,
  'competition:conmebol-libertadores': 950,
  'competition:uefa-conference-league': 920,
  'competition:uefa-super-cup': 910,
  'competition:conmebol-sudamericana': 890,
  'competition:afc-champions-league-elite': 870,
  'competition:concacaf-champions-cup': 860,
  'competition:caf-champions-league': 850,
  'competition:conmebol-recopa': 830,
  'competition:caf-african-football-league': 820,
  'competition:afc-champions-league-two': 780,
  'competition:caf-confederation-cup': 770,
  'competition:concacaf-league': 760,
  'competition:conmebol-copa-conmebol': 750,
  'competition:afc-super-cup': 740,
  'competition:caf-super-cup': 730,
  'competition:concacaf-super-cup': 720,
  'competition:ofc-champions-league': 680,
  'competition:uefa-youth-league': 850,
  'competition:conmebol-youth-league': 800,
};

const TOP_COUNTRY_BONUS: Record<string, number> = {
  'country:eng': 120,
  'country:esp': 115,
  'country:ita': 110,
  'country:ger': 105,
  'country:fra': 100,
  'country:bra': 95,
  'country:arg': 92,
  'country:por': 88,
  'country:ned': 85,
  'country:bel': 70,
  'country:usa': 65,
  'country:mex': 62,
  'country:jpn': 60,
  'country:kor': 58,
  'country:tur': 55,
  'country:sco': 52,
};

function competitionPrestige(
  competition: Competition,
  countries: Record<CountryId, Country>,
): number {
  const continentalScore = CONTINENTAL_PRESTIGE[competition.id];
  if (continentalScore !== undefined) return continentalScore;

  const activeBonus = competition.teamCount > 0 ? 500 : 0;
  const country = competition.countryId ? countries[competition.countryId] : null;
  const strengthScore = (country?.strength ?? 0) * 100;
  const topBonus = competition.countryId ? (TOP_COUNTRY_BONUS[competition.countryId] ?? 0) : 0;
  const rankBonus = country?.fifaRank ? Math.max(0, 60 - Math.min(country.fifaRank, 60)) : 0;
  return activeBonus + strengthScore + topBonus + rankBonus;
}

function sortByPrestige(
  list: Competition[],
  countries: Record<CountryId, Country>,
): Competition[] {
  return [...list].sort(
    (a, b) =>
      competitionPrestige(b, countries) - competitionPrestige(a, countries)
      || a.name.localeCompare(b.name),
  );
}

function CompetitionCard({
  game,
  competition,
  summary,
}: {
  game: GameState;
  competition: Competition;
  summary: CompetitionSummary;
}) {
  const isDormant = competition.type === 'league' && competition.teamCount === 0;
  const teamNoun = isInternationalCompetition(competition) ? 'teams' : 'clubs';
  const championId = summary.championId;
  const leaderId = summary.leaderId;
  const leader = leaderId ? getClubDisplay(game, leaderId).name : null;
  const isSingleElimPlayoff = competition.format === 'single_elimination';
  const playoffStatus = isSingleElimPlayoff && summary.total > 0
    ? (summary.played === summary.total ? 'Complete' : 'In progress')
    : null;
  const leaderLabel = championId
    ? 'Champion'
    : competition.type === 'continental'
      ? 'League phase leader'
      : 'Leader';

  return (
    <Link
      to={`/competitions/${competition.id}`}
      className="group flex flex-col gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 transition-colors hover:border-[var(--accent)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <CompetitionLogo competition={competition} size={38} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-[var(--text)]">{competition.name}</p>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              {isDormant
                ? competition.nextTeamCount
                  ? `No clubs yet · Next season: ${competition.nextTeamCount} clubs`
                  : 'No clubs yet'
                : `${competition.teamCount} ${teamNoun}`}
              {competition.tier ? ` · Tier ${competition.tier}` : ''}
            </p>
          </div>
        </div>
        <ArrowUpRight
          className="h-4 w-4 shrink-0 text-[var(--muted)] transition-colors group-hover:text-[var(--accent)]"
          aria-hidden="true"
        />
      </div>

      <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/50 px-3 py-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
          {leader ? leaderLabel : playoffStatus ? 'Status' : 'Season'}
        </span>
        <span className="min-w-0 truncate text-xs font-medium text-[var(--text)]">
          {leader ?? playoffStatus ?? 'Not started'}
        </span>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between text-[11px] text-[var(--muted)]">
          <span>Fixtures played</span>
          <span className="tabular-nums">
            {summary.played}/{summary.total}
          </span>
        </div>
        <ProgressBar
          value={summary.played}
          max={Math.max(summary.total, 1)}
          label={`${competition.name} fixtures played`}
        />
      </div>
    </Link>
  );
}

function CompetitionGroup({
  title,
  description,
  competitions,
  game,
  summaries,
}: {
  title: string;
  description: string;
  competitions: Competition[];
  game: GameState;
  summaries: Map<CompetitionId, CompetitionSummary>;
}) {
  if (competitions.length === 0) return null;

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold text-[var(--text)]">{title}</h2>
        <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{description}</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {competitions.map((competition) => (
          <CompetitionCard
            key={competition.id}
            game={game}
            competition={competition}
            summary={summaries.get(competition.id) ?? EMPTY_SUMMARY}
          />
        ))}
      </div>
    </section>
  );
}

const COMPETITIONS_TABS = new Set(['competitions', 'rankings']);
const VALID_CATEGORIES = new Set<CompetitionCategory>([
  'featured', 'all', 'top', 'second', 'third', 'domestic_cups', 'super_cups', 'continental', 'youth', 'international',
]);

export function CompetitionsPage() {
  const game = useCareerStore((state) => state.career);
  const [searchParams, setSearchParams] = useSearchParams();

  const updateParams = useCallback(
    (mutate: (next: URLSearchParams) => void) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          mutate(next);
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const search = searchParams.get('q') ?? '';
  const confederation = searchParams.get('conf') ?? 'all';
  const countryId = searchParams.get('country') ?? 'all';
  const rawCategory = searchParams.get('category') as CompetitionCategory | null;
  const hasSearchFilters = Boolean(search.trim() || confederation !== 'all' || countryId !== 'all');
  const category: CompetitionCategory = rawCategory && VALID_CATEGORIES.has(rawCategory)
    ? rawCategory
    : (hasSearchFilters ? 'all' : 'featured');
  const rawTab = searchParams.get('tab');
  const activeTab = rawTab && COMPETITIONS_TABS.has(rawTab) ? rawTab : 'competitions';

  const setSearch = useCallback(
    (value: string) => updateParams((next) => { if (value) next.set('q', value); else next.delete('q'); }),
    [updateParams],
  );
  const setConfederation = useCallback(
    (value: string) => updateParams((next) => { if (value !== 'all') next.set('conf', value); else next.delete('conf'); }),
    [updateParams],
  );
  const setCountryId = useCallback(
    (value: string) => updateParams((next) => { if (value !== 'all') next.set('country', value); else next.delete('country'); }),
    [updateParams],
  );
  const setCategory = useCallback(
    // An absent category param means Featured, so picks (including 'all') stay explicit.
    (value: CompetitionCategory) => updateParams((next) => { next.set('category', value); }),
    [updateParams],
  );
  const setActiveTab = useCallback(
    (value: string) => updateParams((next) => { if (value !== 'competitions') next.set('tab', value); else next.delete('tab'); }),
    [updateParams],
  );

  const allCompetitions = useMemo(
    () => (game ? Object.values(game.competitions) : []),
    [game],
  );

  const countryOptions = useMemo(() => {
    if (!game) return [];
    return Object.values(game.countries)
      .filter((country) => confederation === 'all' || country.confederation === confederation)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((country) => ({
        value: country.id,
        label: country.name,
        icon: <Flag country={country} width={20} />,
        keywords: [country.code, country.name],
      }));
  }, [game, confederation]);

  const activeFilters = useMemo(() => {
    const list: Array<{ label: string; onRemove: () => void }> = [];
    if (search.trim()) {
      list.push({
        label: `Search: "${search.trim()}"`,
        onRemove: () => setSearch(''),
      });
    }
    if (confederation !== 'all') {
      list.push({
        label: `Confederation: ${confederation}`,
        onRemove: () => {
          setConfederation('all');
        },
      });
    }
    if (countryId !== 'all') {
      const country = game?.countries[countryId];
      list.push({
        label: `Country: ${country?.name ?? countryId}`,
        onRemove: () => setCountryId('all'),
      });
    }
    if (category !== 'all' && (category !== 'featured' || rawCategory)) {
      const categoryLabels: Record<CompetitionCategory, string> = {
        featured: 'Featured competitions',
        all: 'All categories',
        top: 'Top divisions',
        second: 'Second divisions',
        third: 'Third divisions',
        domestic_cups: 'Domestic cups',
        super_cups: 'Super cups',
        continental: 'Continental',
        youth: 'Youth competitions',
        international: 'International',
      };
      list.push({
        label: `Category: ${categoryLabels[category] ?? category}`,
        onRemove: () => setCategory('all'),
      });
    }
    return list;
  }, [search, confederation, countryId, category, rawCategory, game, setSearch, setConfederation, setCountryId, setCategory]);

  const filtered = useMemo(() => {
    if (!game) return [];
    return filterCompetitions(allCompetitions, game.countries, {
      search,
      confederation,
      countryId,
      category,
    });
  }, [allCompetitions, game, search, confederation, countryId, category]);

  const topDivisions = useMemo(
    () =>
      sortByPrestige(
        filtered.filter((competition) => matchesCategory(competition, 'top')),
        game?.countries ?? {},
      ),
    [filtered, game?.countries],
  );
  const secondDivisions = useMemo(
    () =>
      sortByPrestige(
        filtered.filter((competition) => matchesCategory(competition, 'second')),
        game?.countries ?? {},
      ),
    [filtered, game?.countries],
  );
  const thirdDivisions = useMemo(
    () =>
      sortByPrestige(
        filtered.filter((competition) => matchesCategory(competition, 'third')),
        game?.countries ?? {},
      ),
    [filtered, game?.countries],
  );
  const domesticCups = useMemo(
    () =>
      sortByPrestige(
        filtered.filter((competition) => matchesCategory(competition, 'domestic_cups')),
        game?.countries ?? {},
      ),
    [filtered, game?.countries],
  );
  const superCups = useMemo(
    () =>
      sortByPrestige(
        filtered.filter((competition) => matchesCategory(competition, 'super_cups')),
        game?.countries ?? {},
      ),
    [filtered, game?.countries],
  );
  const continental = useMemo(
    () =>
      sortByPrestige(
        filtered.filter((competition) => matchesCategory(competition, 'continental')),
        game?.countries ?? {},
      ),
    [filtered, game?.countries],
  );
  const youthCompetitions = useMemo(
    () =>
      sortByPrestige(
        filtered.filter((competition) => matchesCategory(competition, 'youth')),
        game?.countries ?? {},
      ),
    [filtered, game?.countries],
  );
  const internationalCompetitions = useMemo(
    () =>
      sortByPrestige(
        filtered.filter((competition) => matchesCategory(competition, 'international')),
        game?.countries ?? {},
      ),
    [filtered, game?.countries],
  );

  const season = useMemo(() => (game ? currentSeason(game) : null), [game]);

  const summaries = useMemo(() => {
    const map = new Map<CompetitionId, CompetitionSummary>();
    if (!game || !season) return map;

    const counts = new Map<CompetitionId, { played: number; total: number; finalMatchId: string | null }>();
    for (const fixture of season.fixtures) {
      let entry = counts.get(fixture.competitionId);
      if (!entry) {
        entry = { played: 0, total: 0, finalMatchId: null };
        counts.set(fixture.competitionId, entry);
      }
      entry.total += 1;
      if (fixture.status === 'completed') entry.played += 1;
      if (fixture.stage === 'final' && fixture.matchId !== null && entry.finalMatchId === null) {
        entry.finalMatchId = fixture.matchId;
      }
    }

    for (const competition of allCompetitions) {
      const entry = counts.get(competition.id);
      const played = entry?.played ?? 0;
      const total = entry?.total ?? 0;
      let championId: ClubId | null = null;
      let leaderId: ClubId | null;
      if (competition.type !== 'league') {
        if (season.continentalStages[competition.id] === 'complete' && entry?.finalMatchId) {
          const match = season.matches[entry.finalMatchId];
          championId = match ? getMatchWinner(match) : null;
        }
        leaderId = championId ?? getCompetitionTable(season, competition.id)[0]?.clubId ?? null;
      } else {
        const tableLeader = getCompetitionTable(season, competition.id)[0]?.clubId ?? null;
        if (total > 0 && played === total) {
          championId = tableLeader;
        }
        leaderId = championId ?? tableLeader;
      }
      map.set(competition.id, { played, total, championId, leaderId });
    }
    return map;
  }, [allCompetitions, game, season]);

  const handleResetFilters = () => {
    updateParams((next) => {
      next.delete('q');
      next.delete('conf');
      next.delete('country');
      next.delete('category');
    });
  };

  if (!game || !season) return null;

  const competitionsPanel = (
    <div className="space-y-8">
      <Card>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Input
            label="Search competitions"
            type="search"
            value={search}
            placeholder="Search by competition, short name, or country..."
            onChange={(event) => setSearch(event.target.value)}
          />
          <Select
            label="Confederation"
            value={confederation}
            onChange={(event) => {
              const nextConf = event.target.value;
              setConfederation(nextConf);
              if (nextConf !== 'all' && countryId !== 'all') {
                const selectedCountry = game.countries[countryId];
                if (selectedCountry && selectedCountry.confederation !== nextConf) {
                  setCountryId('all');
                }
              }
            }}
          >
            <option value="all">All confederations</option>
            <option value="UEFA">UEFA (Europe)</option>
            <option value="CONMEBOL">CONMEBOL (South America)</option>
            <option value="CONCACAF">CONCACAF (North America)</option>
            <option value="CAF">CAF (Africa)</option>
            <option value="AFC">AFC (Asia)</option>
            <option value="OFC">OFC (Oceania)</option>
          </Select>
          <Combobox
            label="Country"
            value={countryId}
            allOptionLabel="All countries"
            placeholder="Search country..."
            options={countryOptions}
            onChange={setCountryId}
          />
          <Select
            label="Category"
            value={category}
            onChange={(event) => setCategory(event.target.value as CompetitionCategory)}
          >
            <option value="featured">Featured</option>
            <option value="all">All categories</option>
            <option value="top">Top divisions</option>
            <option value="second">Second divisions</option>
            <option value="third">Third divisions</option>
            <option value="domestic_cups">Domestic cups</option>
            <option value="super_cups">Super cups</option>
            <option value="continental">Continental</option>
            <option value="youth">Youth competitions</option>
            <option value="international">International</option>
          </Select>
        </div>

        {activeFilters.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
            <span className="text-xs font-medium text-[var(--muted)]">Active filters:</span>
            {activeFilters.map((filter) => (
              <span
                key={filter.label}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 text-xs text-[var(--text)]"
              >
                <span>{filter.label}</span>
                <button
                  type="button"
                  onClick={filter.onRemove}
                  aria-label={`Remove filter: ${filter.label}`}
                  className="rounded p-0.5 text-[var(--muted)] hover:text-[var(--danger)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={handleResetFilters}
              className="ml-1 text-xs text-[var(--accent)] hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded"
            >
              Clear all
            </button>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-[var(--muted)]">
            {category === 'featured'
              ? `Showing ${filtered.length} featured of ${allCompetitions.length} competitions`
              : `Showing ${filtered.length} of ${allCompetitions.length} competitions`}
          </p>
          {category === 'featured' ? (
            <Button type="button" variant="secondary" size="sm" onClick={() => setCategory('all')}>
              Show all competitions
            </Button>
          ) : null}
        </div>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          title="No competitions match your search"
          description="Try adjusting your keyword, confederation, country, or category filter."
          action={
            <Button type="button" variant="secondary" onClick={handleResetFilters}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Clear filters
            </Button>
          }
        />
      ) : (
        <div className="space-y-8">
          <CompetitionGroup
            title={`Top divisions (${topDivisions.length})`}
            description="First divisions across Europe, South America, North America, Asia, Africa, and Oceania."
            competitions={topDivisions}
            game={game}
            summaries={summaries}
          />

          <CompetitionGroup
            title={`Second divisions (${secondDivisions.length})`}
            description="The second tier feeds promoted clubs into each paired top division."
            competitions={secondDivisions}
            game={game}
            summaries={summaries}
          />

          <CompetitionGroup
            title={`Third divisions (${thirdDivisions.length})`}
            description="The third tier feeds promoted clubs into each paired second division."
            competitions={thirdDivisions}
            game={game}
            summaries={summaries}
          />

          <CompetitionGroup
            title={`Domestic cups (${domesticCups.length})`}
            description="Single-elimination national cups across all 82 active football nations."
            competitions={domesticCups}
            game={game}
            summaries={summaries}
          />

          <CompetitionGroup
            title={`Super cups (${superCups.length})`}
            description="Single-match season curtain-raisers contested by domestic and continental winners."
            competitions={superCups}
            game={game}
            summaries={summaries}
          />

          <CompetitionGroup
            title={`Continental (${continental.length})`}
            description="UEFA, CONMEBOL, CONCACAF, AFC, CAF, and OFC club tournaments (Tier 1, Tier 2, and Tier 3)."
            competitions={continental}
            game={game}
            summaries={summaries}
          />

          <CompetitionGroup
            title={`Youth competitions (${youthCompetitions.length})`}
            description="Continental Under-19 youth knockout leagues across all 6 confederations."
            competitions={youthCompetitions}
            game={game}
            summaries={summaries}
          />
          <CompetitionGroup
            title={`International (${internationalCompetitions.length})`}
            description="FIFA World Cup, U-20 World Cup, Continental & Regional Cups, World Cup Qualifiers, and International Friendlies."
            competitions={internationalCompetitions}
            game={game}
            summaries={summaries}
          />
        </div>
      )}

      <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--muted)]">
        <Badge tone="info">New</Badge>
        Knockout ties are decided without away goals: extra time, then penalties.
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Competitions"
        description="Domestic leagues, national cups, super cups, continental pyramids, and youth leagues across all 6 confederations."
        actions={
          <Link to="/fixtures" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
            Fixtures
          </Link>
        }
      />

      <Tabs
        value={activeTab}
        onChange={setActiveTab}
        ariaLabel="Competitions view"
        items={[
          {
            value: 'competitions',
            label: 'Competitions',
            panel: competitionsPanel,
          },
          {
            value: 'rankings',
            label: 'League rankings',
            panel: <ConfederationRankingsTable game={game} />,
          },
        ]}
      />
    </div>
  );
}
