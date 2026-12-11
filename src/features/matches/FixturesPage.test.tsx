import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import userEvent from '@testing-library/user-event';
import {
  makeClub, makeCompetition, makeCountry, makeFixture, makeGameState, makeMatch, makeSeason,
} from '../../test/fixtures';
import type { NationalTeam } from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import { FixturesPage } from './FixturesPage';

const competition = makeCompetition({
  id: 'competition:mini', name: 'Mini League', shortName: 'Mini',
  teamCount: 2, tier: 1, type: 'league',
});
const a = makeClub({ id: 'club:a', name: 'Alpha', competitionId: competition.id });
const b = makeClub({ id: 'club:b', name: 'Beta', competitionId: competition.id });
const fixture = makeFixture({
  id: 'fixture:1', seasonId: 'season:2025-26', competitionId: competition.id,
  week: 1, date: '2025-08-09', homeClubId: a.id, awayClubId: b.id,
  status: 'completed', homeScore: 2, awayScore: 1, matchId: 'match:1',
});
const match = makeMatch({
  id: 'match:1', fixtureId: fixture.id, competitionId: competition.id, week: 1,
  date: fixture.date, homeClubId: a.id, awayClubId: b.id, homeScore: 2, awayScore: 1,
});
const season = makeSeason({
  id: 'season:2025-26', year: 2025, currentWeek: 1,
  competitionClubs: { [competition.id]: [a.id, b.id] },
  fixtures: [fixture], matches: { [match.id]: match },
});

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({
      competitions: { [competition.id]: competition },
      clubs: { [a.id]: a, [b.id]: b },
      seasons: [season], currentSeasonId: season.id,
    }),
    status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
  });
});

describe('FixturesPage', () => {
  it('filters participating teams across weeks and clears the team', async () => {
    const c = makeClub({ id: 'club:c', name: 'Gamma' });
    const career = useCareerStore.getState().career!;
    useCareerStore.setState({ career: {
      ...career, clubs: { ...career.clubs, [c.id]: c },
      seasons: [makeSeason({ ...season, fixtures: [
        makeFixture({ ...fixture, id: 'fixture:r16', stage: 'round_of_16', week: 20 }),
        makeFixture({ ...fixture, id: 'fixture:final', homeClubId: b.id, awayClubId: c.id, week: 30, date: '2026-05-01' }),
      ] })],
    } });
    render(<MemoryRouter><FixturesPage /></MemoryRouter>);
    const user = userEvent.setup();
    expect(screen.queryByRole('combobox', { name: 'Round' })).not.toBeInTheDocument();
    await user.type(screen.getByRole('combobox', { name: 'Team' }), 'Alpha');
    await user.click(screen.getByRole('option', { name: 'Alpha' }));
    expect(screen.getByRole('list', { name: 'Fixtures for 09 Aug 2025' })).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Fixtures for 09 Aug 2025' })).queryByText(/Round/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Fixtures for 01 May 2026' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(screen.getByRole('list', { name: 'Fixtures for 01 May 2026' })).toBeInTheDocument();
  });
  it('lists fixtures and links completed matches', () => {
    render(<MemoryRouter><FixturesPage /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Fixtures' })).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Fixtures for 09 Aug 2025' });
    expect(within(list).getByText('Alpha')).toBeInTheDocument();
    expect(within(list).getByText('Beta')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /2\s*[–-]\s*1|view match/i }))
      .toHaveAttribute('href', '/matches/match:1');
  });

  it('shows the round label on international cup fixtures', () => {
    const cup = makeCompetition({
      id: 'competition:test-cup', name: 'Test Cup', shortName: 'Test Cup',
      type: 'international_tournament', teamCount: 2,
    });
    const koFixture = makeFixture({
      id: 'fixture:ko', seasonId: 'season:2025-26', competitionId: cup.id,
      week: 1, date: '2025-08-09', homeClubId: a.id, awayClubId: b.id,
      stage: 'round_of_16', isInternational: true,
    });
    const cupSeason = makeSeason({
      ...season, competitionClubs: { [cup.id]: [a.id, b.id] }, fixtures: [koFixture], matches: {},
    });
    useCareerStore.setState({
      career: makeGameState({
        competitions: { [cup.id]: cup }, clubs: { [a.id]: a, [b.id]: b },
        seasons: [cupSeason], currentSeasonId: cupSeason.id,
      }),
      status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
    });

    render(<MemoryRouter><FixturesPage /></MemoryRouter>);
    const list = screen.getByRole('list', { name: 'Fixtures for 09 Aug 2025' });
    expect(within(list).getByText(/Round of 16/)).toBeInTheDocument();
  });

  it('filters fixtures by round and free-text search', () => {
    const groupFixture = makeFixture({
      id: 'fixture:search-group', seasonId: 'season:2025-26', competitionId: competition.id,
      week: 1, date: '2025-08-09', homeClubId: a.id, awayClubId: b.id, stage: 'group_stage',
    });
    const koFixture = makeFixture({
      id: 'fixture:search-ko', seasonId: 'season:2025-26', competitionId: competition.id,
      week: 2, date: '2025-08-16', homeClubId: a.id, awayClubId: b.id, stage: 'round_of_16',
    });
    const searchSeason = makeSeason({ ...season, fixtures: [groupFixture, koFixture] });
    useCareerStore.setState({
      career: makeGameState({
        competitions: { [competition.id]: competition }, clubs: { [a.id]: a, [b.id]: b },
        seasons: [searchSeason], currentSeasonId: searchSeason.id,
      }),
      status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
    });

    render(<MemoryRouter><FixturesPage /></MemoryRouter>);
    expect(screen.getByText('Alpha')).toBeInTheDocument();

    const stageSelect = screen.getByLabelText('Stage / round');
    expect(screen.getByRole('option', { name: 'Round of 16' })).toBeInTheDocument();

    fireEvent.change(stageSelect, { target: { value: 'group_stage' } });
    expect(screen.getByRole('list', { name: 'Fixtures for 09 Aug 2025' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Fixtures for 16 Aug 2025' })).toBeNull();

    fireEvent.change(stageSelect, { target: { value: 'all' } });
    fireEvent.change(screen.getByLabelText('Week'), { target: { value: 'all' } });
    fireEvent.change(screen.getByLabelText('Search fixtures'), { target: { value: 'round of 16' } });
    expect(screen.queryByRole('list', { name: 'Fixtures for 09 Aug 2025' })).toBeNull();
    expect(screen.getByRole('list', { name: 'Fixtures for 16 Aug 2025' })).toBeInTheDocument();
  });

  it('includes off-season play-off weeks in the week selector and defaults off-season to all weeks', () => {
    const playoffFixture = makeFixture({
      id: 'fixture:playoff', seasonId: 'season:2025-26', competitionId: competition.id,
      week: 35, stage: 'playoff', date: '2026-04-04', homeClubId: b.id, awayClubId: a.id,
      status: 'completed', homeScore: 1, awayScore: 0, matchId: 'match:2',
    });
    const offseason = makeSeason({
      ...season,
      phase: 'offseason',
      currentWeek: 34,
      offseasonWeek: 2,
      fixtures: [fixture, playoffFixture],
    });
    useCareerStore.setState({
      career: makeGameState({
        competitions: { [competition.id]: competition },
        clubs: { [a.id]: a, [b.id]: b },
        seasons: [offseason], currentSeasonId: offseason.id,
      }),
    });

    render(<MemoryRouter><FixturesPage /></MemoryRouter>);
    expect(screen.getByRole('option', { name: 'Week 35' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Fixtures for 09 Aug 2025' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Fixtures for 04 Apr 2026' })).toBeInTheDocument();
  });

  it('searches national teams within the selected competition and links their fixtures', async () => {
    const arg = makeCountry({
      id: 'country:arg', name: 'Argentina', code: 'ARG', flagCode: 'ar', confederation: 'CONMEBOL',
    });
    const bra = makeCountry({
      id: 'country:bra', name: 'Brazil', code: 'BRA', flagCode: 'br', confederation: 'CONMEBOL',
    });
    const argTeam: NationalTeam = {
      id: 'nt:senior:country:arg', countryId: arg.id, tier: 'senior', active: true,
      fifaPoints: 1860, fifaRank: 1, previousFifaRank: 1, strengthTier: 'strong',
      headCoachId: null, assistantCoachId: null, squadPlayerIds: [], form: [], honors: [],
    };
    const braTeam: NationalTeam = {
      ...argTeam, id: 'nt:senior:country:bra', countryId: bra.id, fifaRank: 5,
    };
    const friendly = makeCompetition({
      id: 'competition:international-friendlies', name: 'International Friendlies',
      shortName: 'Friendlies', type: 'international_friendly', countryId: null, teamCount: 2,
    });
    const ntFixture = makeFixture({
      id: 'fixture:nt', seasonId: 'season:2025-26', competitionId: friendly.id,
      week: 1, date: '2025-08-09', homeClubId: argTeam.id, awayClubId: braTeam.id,
      isInternational: true,
    });
    const ntSeason = makeSeason({
      ...season,
      competitionClubs: { [friendly.id]: [argTeam.id, braTeam.id] },
      fixtures: [ntFixture],
      matches: {},
    });
    useCareerStore.setState({
      career: makeGameState({
        countries: { [arg.id]: arg, [bra.id]: bra },
        competitions: { [friendly.id]: friendly, [competition.id]: competition },
        clubs: { [a.id]: a, [b.id]: b },
        nationalTeams: { [argTeam.id]: argTeam, [braTeam.id]: braTeam },
        seasons: [ntSeason], currentSeasonId: ntSeason.id,
      }),
      status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
    });

    render(<MemoryRouter><FixturesPage /></MemoryRouter>);

    expect(screen.getByRole('link', { name: 'Argentina' }))
      .toHaveAttribute('href', '/national-teams/nt:senior:country:arg');
    expect(screen.getByRole('link', { name: 'Brazil' }))
      .toHaveAttribute('href', '/national-teams/nt:senior:country:bra');
    const user = userEvent.setup();
    await user.type(screen.getByRole('combobox', { name: 'Competition' }), 'Friendlies');
    await user.click(screen.getByRole('option', { name: 'International Friendlies' }));
    await user.click(screen.getByRole('combobox', { name: 'Team' }));
    expect(screen.queryByRole('option', { name: 'Alpha' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: 'Brazil' }));
    expect(screen.getByText('Team: Brazil')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Argentina' })).toBeInTheDocument();
  });

  it('defaults to the 24 featured matches of the week and shows everything under All fixtures', async () => {
    const strongHome = makeClub({ id: 'club:strong-home', name: 'StrongAlpha', competitionId: competition.id, reputation: 95 });
    const strongAway = makeClub({ id: 'club:strong-away', name: 'StrongBeta', competitionId: competition.id, reputation: 94 });
    const weakClubs = Array.from({ length: 50 }, (_, index) => makeClub({
      id: `club:weak-${index}`,
      name: index % 2 === 0 ? `WeakHome${index / 2}` : `WeakAway${(index - 1) / 2}`,
      competitionId: competition.id,
      reputation: 40 - Math.floor(index / 2),
    }));
    const weakFixtures = Array.from({ length: 25 }, (_, index) => makeFixture({
      id: `fixture:weak-${index}`,
      seasonId: season.id,
      competitionId: competition.id,
      week: 1,
      date: '2025-08-09',
      homeClubId: weakClubs[index * 2].id,
      awayClubId: weakClubs[index * 2 + 1].id,
    }));
    const allFixtures = [
      makeFixture({
        id: 'fixture:strong', seasonId: season.id, competitionId: competition.id,
        week: 1, date: '2025-08-09', homeClubId: strongHome.id, awayClubId: strongAway.id,
      }),
      ...weakFixtures,
    ];
    const featuredSeason = makeSeason({
      ...season,
      competitionClubs: {
        [competition.id]: [strongHome.id, strongAway.id, ...weakClubs.map((club) => club.id)],
      },
      fixtures: allFixtures,
      matches: {},
    });
    useCareerStore.setState({
      career: makeGameState({
        competitions: { [competition.id]: competition },
        clubs: {
          [strongHome.id]: strongHome,
          [strongAway.id]: strongAway,
          ...Object.fromEntries(weakClubs.map((club) => [club.id, club])),
        },
        seasons: [featuredSeason],
        currentSeasonId: featuredSeason.id,
      }),
    });

    render(<MemoryRouter><FixturesPage /></MemoryRouter>);

    expect(screen.getByText('StrongAlpha')).toBeInTheDocument();
    expect(screen.getByText(/featured of 26 fixtures/)).toBeInTheDocument();
    expect(screen.queryByText('WeakHome24')).not.toBeInTheDocument();
    expect(screen.queryByText('WeakAway24')).not.toBeInTheDocument();

    await userEvent.setup().click(screen.getByRole('button', { name: 'All fixtures' }));

    expect(screen.getByText('WeakHome24')).toBeInTheDocument();
    expect(screen.getByText('WeakAway24')).toBeInTheDocument();
  });
});
