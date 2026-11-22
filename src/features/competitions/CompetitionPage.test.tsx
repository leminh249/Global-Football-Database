import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  makeClub, makeCompetition, makeCountry, makeFixture, makeGameState, makeMatch, makePlayer, makeSeason, makeStanding,
} from '../../test/fixtures';
import type { NationalTeam } from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import { CompetitionPage } from './CompetitionPage';

const england = makeCountry({ id: 'country:eng', name: 'England', code: 'ENG', flagCode: 'gb-eng' });
const competition = makeCompetition({
  id: 'competition:mini', name: 'Mini League', shortName: 'Mini',
  teamCount: 2, tier: 1, type: 'league',
});
const a = makeClub({ id: 'club:a', name: 'Alpha', competitionId: competition.id });
const b = makeClub({ id: 'club:b', name: 'Beta', competitionId: competition.id });
const scorer = makePlayer({
  id: 'player:1', clubId: a.id, displayName: 'Star Striker', nationalityId: england.id,
  seasonStats: { appearances: 1, goals: 2, assists: 1, yellowCards: 0, redCards: 0, minutes: 90, ratingSum: 8.2 },
});
const match = makeMatch({
  id: 'match:1', fixtureId: 'fixture:1', competitionId: competition.id,
  homeClubId: a.id, awayClubId: b.id, homeScore: 2, awayScore: 1,
  events: [
    { id: 'ev:1', minute: 10, type: 'goal', clubId: a.id, playerId: scorer.id, scoreAfter: { home: 1, away: 0 } },
    { id: 'ev:2', minute: 40, type: 'goal', clubId: a.id, playerId: scorer.id, scoreAfter: { home: 2, away: 0 } },
  ],
  playerRatings: { [scorer.id]: 8.2 },
});
const season = makeSeason({
  id: 'season:2025-26', year: 2025,
  competitionClubs: { [competition.id]: [a.id, b.id] },
  standings: {
    [competition.id]: [
      makeStanding({ competitionId: competition.id, clubId: a.id, points: 3, played: 1, goalsFor: 2, goalsAgainst: 1 }),
      makeStanding({ competitionId: competition.id, clubId: b.id, points: 0, played: 1, goalsFor: 1, goalsAgainst: 2 }),
    ],
  },
  matches: { [match.id]: match },
});

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({
      countries: { [england.id]: england },
      competitions: { [competition.id]: competition },
      clubs: { [a.id]: a, [b.id]: b },
      players: { [scorer.id]: scorer },
      seasons: [season],
      currentSeasonId: season.id,
    }),
    status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
  });
});

describe('CompetitionPage', () => {
  it('shows the league table, stats with flags and club logos, and switches to the clubs tab', () => {
    render(
      <MemoryRouter initialEntries={['/competitions/competition:mini']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Mini League' })).toBeInTheDocument();
    expect(screen.getByText('Alpha')).toBeInTheDocument();
    expect(screen.getByText('Beta')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Stats' }));
    expect(screen.getAllByText('Star Striker').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByAltText('England').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByLabelText('Alpha badge').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('tab', { name: 'Clubs' }));
    expect(screen.getByRole('link', { name: /Alpha/ })).toBeInTheDocument();
  });

  it('shows AET on a drawn knockout fixture decided in extra time', () => {
    const cup = makeCompetition({
      id: 'competition:fifa-world-cup', name: 'FIFA World Cup', shortName: 'World Cup',
      type: 'international_tournament', teamCount: 32,
    });
    const final = makeFixture({
      id: 'fixture:wc-final', competitionId: cup.id, stage: 'final', leg: null,
      homeClubId: a.id, awayClubId: b.id, status: 'completed',
      homeScore: 2, awayScore: 2, matchId: 'match:wc-final',
    });
    const finalMatch = makeMatch({
      id: 'match:wc-final', fixtureId: final.id, competitionId: cup.id,
      homeClubId: a.id, awayClubId: b.id, homeScore: 2, awayScore: 2, duration: 120,
    });
    const cupSeason = makeSeason({
      id: 'season:2025-26', fixtures: [final], matches: { [finalMatch.id]: finalMatch },
      competitionClubs: { [cup.id]: [a.id, b.id] },
    });
    useCareerStore.setState({
      career: makeGameState({
        competitions: { [cup.id]: cup }, clubs: { [a.id]: a, [b.id]: b },
        seasons: [cupSeason], currentSeasonId: cupSeason.id,
      }),
      status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={['/competitions/competition:fifa-world-cup']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Fixtures' }));

    expect(screen.getByText('AET')).toBeInTheDocument();
  });

  it('shows the shootout score on a knockout fixture decided by penalties', () => {
    const cup = makeCompetition({
      id: 'competition:test-cup', name: 'Test Cup', shortName: 'Test Cup',
      type: 'international_tournament', teamCount: 2,
    });
    const final = makeFixture({
      id: 'fixture:cup-final', competitionId: cup.id, stage: 'final', leg: null,
      homeClubId: a.id, awayClubId: b.id, status: 'completed',
      homeScore: 1, awayScore: 1, matchId: 'match:cup-final',
    });
    const finalMatch = makeMatch({
      id: 'match:cup-final', fixtureId: final.id, competitionId: cup.id,
      homeClubId: a.id, awayClubId: b.id, homeScore: 1, awayScore: 1,
      duration: 120, homePenaltyScore: 4, awayPenaltyScore: 3,
    });
    const cupSeason = makeSeason({
      id: 'season:2025-26', fixtures: [final], matches: { [finalMatch.id]: finalMatch },
      competitionClubs: { [cup.id]: [a.id, b.id] },
    });
    useCareerStore.setState({
      career: makeGameState({
        competitions: { [cup.id]: cup }, clubs: { [a.id]: a, [b.id]: b },
        seasons: [cupSeason], currentSeasonId: cupSeason.id,
      }),
      status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={['/competitions/competition:test-cup']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Fixtures' }));

    expect(screen.getByText('4–3 pens')).toBeInTheDocument();
  });

  it('shows group tables and knockout bracket for youth competitions', () => {
    const youthComp = makeCompetition({
      id: 'competition:uefa-youth-league',
      name: 'UEFA Youth League',
      shortName: 'Youth League',
      type: 'youth',
      teamCount: 32,
    });
    const youthSeason = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      competitionClubs: { [youthComp.id]: [a.id, b.id] },
      continentalStages: { [youthComp.id]: 'group_stage' },
      standings: {
        [youthComp.id]: [
          makeStanding({ competitionId: youthComp.id, clubId: a.id, group: 'A', points: 3, played: 1 }),
          makeStanding({ competitionId: youthComp.id, clubId: b.id, group: 'A', points: 0, played: 1 }),
        ],
      },
      fixtures: [],
    });
    useCareerStore.setState({
      career: makeGameState({
        countries: { [england.id]: england },
        competitions: { [youthComp.id]: youthComp },
        clubs: { [a.id]: a, [b.id]: b },
        players: {},
        seasons: [youthSeason],
        currentSeasonId: youthSeason.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={['/competitions/competition:uefa-youth-league']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'UEFA Youth League' })).toBeInTheDocument();
    expect(screen.getByText('Group A')).toBeInTheDocument();
    expect(screen.getByText('Knockout bracket')).toBeInTheDocument();
  });

  it('shows no promotion/relegation hints for an unpaired league', () => {
    render(
      <MemoryRouter initialEntries={['/competitions/competition:mini']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText(/No automatic promotion or relegation/i)).toBeInTheDocument();
    expect(screen.queryByText('Promotion play-offs')).not.toBeInTheDocument();
  });

  it('shows promotion to tier 2 for a tier 3 league and no continental hints for custom tier 1', () => {
    const makeLeagueClubs = (compId: string, prefix: string, count: number) =>
      Array.from({ length: count }, (_, i) =>
        makeClub({ id: `club:${prefix}-${i}`, name: `${prefix} ${i + 1}`, competitionId: compId }),
      );

    const t1 = makeCompetition({
      id: 'competition:custom-t1',
      name: 'Custom Premier',
      shortName: 'C1',
      type: 'league',
      tier: 1,
      countryId: england.id,
      teamCount: 12,
      createdSeasonId: 'season:2025-26',
    });
    const t2 = makeCompetition({
      id: 'competition:custom-t2',
      name: 'Custom Second',
      shortName: 'C2',
      type: 'league',
      tier: 2,
      countryId: england.id,
      teamCount: 6,
      createdSeasonId: 'season:2025-26',
    });
    const t3 = makeCompetition({
      id: 'competition:custom-t3',
      name: 'Custom Third',
      shortName: 'C3',
      type: 'league',
      tier: 3,
      countryId: england.id,
      teamCount: 6,
      createdSeasonId: 'season:2025-26',
    });

    const t1Clubs = makeLeagueClubs(t1.id, 'T1', 12);
    const t2Clubs = makeLeagueClubs(t2.id, 'T2', 6);
    const t3Clubs = makeLeagueClubs(t3.id, 'T3', 6);
    const allClubs = [...t1Clubs, ...t2Clubs, ...t3Clubs];

    const customSeason = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      currentWeek: 34,
      competitionClubs: {
        [t1.id]: t1Clubs.map((c) => c.id),
        [t2.id]: t2Clubs.map((c) => c.id),
        [t3.id]: t3Clubs.map((c) => c.id),
      },
      standings: {
        [t1.id]: t1Clubs.map((c, idx) => makeStanding({ competitionId: t1.id, clubId: c.id, points: 30 - idx })),
        [t2.id]: t2Clubs.map((c, idx) => makeStanding({ competitionId: t2.id, clubId: c.id, points: 20 - idx })),
        [t3.id]: t3Clubs.map((c, idx) => makeStanding({ competitionId: t3.id, clubId: c.id, points: 20 - idx })),
      },
    });

    useCareerStore.setState({
      career: makeGameState({
        countries: { [england.id]: england },
        competitions: { [t1.id]: t1, [t2.id]: t2, [t3.id]: t3 },
        clubs: Object.fromEntries(allClubs.map((c) => [c.id, c])),
        seasons: [customSeason],
        currentSeasonId: customSeason.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={[`/competitions/${t1.id}`]}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.queryByText('Continental places')).not.toBeInTheDocument();
    expect(screen.getByText(/Top 3 promoted \/ bottom 3 relegated/i)).toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter initialEntries={[`/competitions/${t3.id}`]}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText(/Top 3 promoted \/ bottom 3 relegated/i)).toBeInTheDocument();
    expect(screen.queryByText('Promotion play-offs')).not.toBeInTheDocument();
  });

  it('keeps play-off bracket for active seeded tier 2 pair', () => {
    const makeLeagueClubs = (compId: string, prefix: string, count: number) =>
      Array.from({ length: count }, (_, i) =>
        makeClub({ id: `club:${prefix}-${i}`, name: `${prefix} ${i + 1}`, competitionId: compId }),
      );

    const t1 = makeCompetition({
      id: 'competition:eng-pl',
      name: 'Premier League',
      shortName: 'PL',
      type: 'league',
      tier: 1,
      countryId: england.id,
      teamCount: 12,
    });
    const t2 = makeCompetition({
      id: 'competition:eng-champ',
      name: 'Championship',
      shortName: 'Champ',
      type: 'league',
      tier: 2,
      countryId: england.id,
      teamCount: 8,
    });

    const t1Clubs = makeLeagueClubs(t1.id, 'PL', 12);
    const t2Clubs = makeLeagueClubs(t2.id, 'CH', 8);
    const allClubs = [...t1Clubs, ...t2Clubs];

    const seededSeason = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      currentWeek: 34,
      competitionClubs: {
        [t1.id]: t1Clubs.map((c) => c.id),
        [t2.id]: t2Clubs.map((c) => c.id),
      },
      standings: {
        [t1.id]: t1Clubs.map((c, idx) => makeStanding({ competitionId: t1.id, clubId: c.id, points: 30 - idx })),
        [t2.id]: t2Clubs.map((c, idx) => makeStanding({ competitionId: t2.id, clubId: c.id, points: 20 - idx })),
      },
    });

    useCareerStore.setState({
      career: makeGameState({
        countries: { [england.id]: england },
        competitions: { [t1.id]: t1, [t2.id]: t2 },
        clubs: Object.fromEntries(allClubs.map((c) => [c.id, c])),
        seasons: [seededSeason],
        currentSeasonId: seededSeason.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={[`/competitions/${t2.id}`]}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Promotion play-offs')).toBeInTheDocument();
  });

  it('displays the Qualification preliminary stage description and knockout bracket for continental competitions', () => {
    const ucl = makeCompetition({
      id: 'competition:uefa-champions-league',
      name: 'UEFA Champions League',
      shortName: 'UCL',
      type: 'continental',
      teamCount: 36,
    });
    const uclSeason = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      currentWeek: 1,
      competitionClubs: { [ucl.id]: [a.id, b.id] },
      continentalStages: { [ucl.id]: 'preliminary' },
      standings: {
        [ucl.id]: [
          makeStanding({ competitionId: ucl.id, clubId: a.id, points: 0, played: 0 }),
          makeStanding({ competitionId: ucl.id, clubId: b.id, points: 0, played: 0 }),
        ],
      },
      fixtures: [],
    });
    useCareerStore.setState({
      career: makeGameState({
        countries: { [england.id]: england },
        competitions: { [ucl.id]: ucl },
        clubs: { [a.id]: a, [b.id]: b },
        players: {},
        seasons: [uclSeason],
        currentSeasonId: uclSeason.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={['/competitions/competition:uefa-champions-league']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Two-legged Qualification ties in Weeks 1–2/i)).toBeInTheDocument();
    expect(screen.getByText('Knockout bracket')).toBeInTheDocument();
  });

  it('links national teams in international competitions and labels the World Cup as World', () => {
    const arg = makeCountry({
      id: 'country:arg', name: 'Argentina', code: 'ARG', flagCode: 'ar', confederation: 'CONMEBOL',
    });
    const bra = makeCountry({
      id: 'country:bra', name: 'Brazil', code: 'BRA', flagCode: 'br', confederation: 'CONMEBOL',
    });
    const wc = makeCompetition({
      id: 'competition:fifa-world-cup', name: 'FIFA World Cup', shortName: 'World Cup',
      type: 'international_tournament', countryId: null, teamCount: 2,
    });
    const argTeam: NationalTeam = {
      id: 'nt:senior:country:arg', countryId: arg.id, tier: 'senior', active: true,
      fifaPoints: 1860, fifaRank: 1, previousFifaRank: 1, strengthTier: 'strong',
      headCoachId: null, assistantCoachId: null, squadPlayerIds: [], form: [], honors: [],
    };
    const braTeam: NationalTeam = {
      ...argTeam, id: 'nt:senior:country:bra', countryId: bra.id, fifaRank: 5,
    };
    const wcSeason = makeSeason({
      id: 'season:2025-26', year: 2025,
      competitionClubs: { [wc.id]: [argTeam.id, braTeam.id] },
      tournamentHosts: { [wc.id]: [argTeam.id] },
      standings: {},
      fixtures: [],
    });
    useCareerStore.setState({
      career: makeGameState({
        countries: { [arg.id]: arg, [bra.id]: bra },
        competitions: { [wc.id]: wc },
        clubs: {},
        nationalTeams: { [argTeam.id]: argTeam, [braTeam.id]: braTeam },
        players: {},
        seasons: [wcSeason], currentSeasonId: wcSeason.id,
      }),
      status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={['/competitions/competition:fifa-world-cup']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Host: Argentina/)).toBeInTheDocument();
    expect(screen.getByText(/World · International tournament/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Clubs' }));
    expect(screen.getByRole('link', { name: /Argentina/ }))
      .toHaveAttribute('href', '/national-teams/nt:senior:country:arg');
    expect(screen.getByRole('link', { name: /Brazil/ }))
      .toHaveAttribute('href', '/national-teams/nt:senior:country:bra');
  });
});
