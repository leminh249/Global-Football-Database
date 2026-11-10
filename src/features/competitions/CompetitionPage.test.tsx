import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  makeClub, makeCompetition, makeCountry, makeGameState, makeMatch, makePlayer, makeSeason, makeStanding,
} from '../../test/fixtures';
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
});
