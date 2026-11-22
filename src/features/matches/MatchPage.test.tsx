import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  makeClub, makeCompetition, makeGameState, makeMatch, makePlayer, makeReferee,
  makeSeason, makeStaff,
} from '../../test/fixtures';
import { useCareerStore } from '../../store/careerStore';
import { MatchPage } from './MatchPage';

const competition = makeCompetition({
  id: 'competition:mini', name: 'Mini League', shortName: 'Mini',
  teamCount: 2, tier: 1, type: 'league',
});
const home = makeClub({ id: 'club:a', name: 'Alpha', competitionId: competition.id });
const away = makeClub({ id: 'club:b', name: 'Beta', competitionId: competition.id });
const homePlayers = ['GK', 'ST', 'CM'].map((position, index) => makePlayer({
  id: `player:h${index}`, clubId: home.id, position: position as never,
  displayName: `Home ${index}`, firstName: 'Home', lastName: String(index),
}));
const awayPlayers = ['GK', 'ST', 'CM'].map((position, index) => makePlayer({
  id: `player:a${index}`, clubId: away.id, position: position as never,
  displayName: `Away ${index}`, firstName: 'Away', lastName: String(index),
}));
const players = Object.fromEntries(
  [...homePlayers, ...awayPlayers].map((player) => [player.id, player]),
);
const referee = makeReferee({ id: 'referee:1', displayName: 'Ref One' });
const homeCoach = makeStaff({
  id: 'staff:h', clubId: home.id, role: 'head_coach', displayName: 'Coach Home',
});
const awayCoach = makeStaff({
  id: 'staff:a', clubId: away.id, role: 'head_coach', displayName: 'Coach Away',
});
const match = makeMatch({
  id: 'match:1', fixtureId: 'fixture:1', competitionId: competition.id, week: 1,
  date: '2025-08-09',
  homeClubId: home.id, awayClubId: away.id, homeScore: 2, awayScore: 1,
  homeLineup: {
    formation: '4-3-3', starters: homePlayers.map((player) => player.id),
    bench: [], captainId: homePlayers[1].id,
  },
  awayLineup: {
    formation: '4-4-2', starters: awayPlayers.map((player) => player.id),
    bench: [], captainId: awayPlayers[1].id,
  },
  homeCoachId: homeCoach.id, awayCoachId: awayCoach.id, refereeId: referee.id,
  events: [
    {
      id: 'event:1', minute: 12, type: 'goal', clubId: home.id,
      playerId: homePlayers[1].id, relatedPlayerId: homePlayers[2].id,
      scoreAfter: { home: 1, away: 0 },
    },
    { id: 'event:2', minute: 45, type: 'half_time', scoreAfter: { home: 1, away: 0 } },
    {
      id: 'event:3', minute: 67, type: 'yellow_card', clubId: away.id,
      playerId: awayPlayers[2].id,
    },
    { id: 'event:4', minute: 90, type: 'full_time', scoreAfter: { home: 2, away: 1 } },
  ],
  stats: {
    home: {
      possession: 55, shots: 12, shotsOnTarget: 5, corners: 4, fouls: 10,
      offsides: 2, yellowCards: 1, redCards: 0, xg: 1.7,
    },
    away: {
      possession: 45, shots: 8, shotsOnTarget: 3, corners: 2, fouls: 12,
      offsides: 1, yellowCards: 2, redCards: 0, xg: 1.1,
    },
  },
  playerRatings: Object.fromEntries(
    [...homePlayers, ...awayPlayers].map((player) => [player.id, 7.1]),
  ),
});
const season = makeSeason({
  id: 'season:2025-26', year: 2025,
  competitionClubs: { [competition.id]: [home.id, away.id] },
  matches: { [match.id]: match },
});

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({
      competitions: { [competition.id]: competition },
      clubs: { [home.id]: home, [away.id]: away },
      players, staff: { [homeCoach.id]: homeCoach, [awayCoach.id]: awayCoach },
      referees: { [referee.id]: referee }, seasons: [season], currentSeasonId: season.id,
    }),
    status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
  });
});

describe('MatchPage', () => {
  it('shows the score, timeline tabs, lineups, and statistics', () => {
    render(
      <MemoryRouter initialEntries={['/matches/match:1']}>
        <Routes><Route path="/matches/:matchId" element={<MatchPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('Ref One')).toBeInTheDocument();
    expect(screen.getByLabelText('Match score')).toHaveTextContent('2–1');
    expect(screen.getByText(/Home 1/)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Timeline' })).toHaveAttribute('aria-selected', 'true');

    fireEvent.click(screen.getByRole('tab', { name: 'Lineups' }));
    expect(screen.getByText('Home 0')).toBeInTheDocument();
    expect(screen.getByText('Formation: 4-3-3')).toBeInTheDocument();
    expect(screen.getAllByText('7.1').length).toBeGreaterThanOrEqual(6);
    expect(screen.getByLabelText('1 goal')).toBeInTheDocument();
    expect(screen.getByLabelText('1 assist')).toBeInTheDocument();
    expect(screen.getByLabelText('Yellow card')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Statistics' }));
    expect(screen.getByText('Possession')).toBeInTheDocument();
    expect(screen.getByText('55%')).toBeInTheDocument();
  });

  it('renders VAR badge and football event timeline entries including penalties and VAR reviews', () => {
    const varMatch = makeMatch({
      ...match,
      id: 'match:var',
      events: [
        { id: 'ev:1', minute: 14, type: 'penalty_miss', clubId: home.id, playerId: homePlayers[1].id },
        { id: 'ev:2', minute: 29, type: 'own_goal', clubId: away.id, playerId: awayPlayers[2].id, scoreAfter: { home: 1, away: 0 } },
        { id: 'ev:3', minute: 41, type: 'var_goal_disallowed', clubId: away.id, playerId: awayPlayers[1].id, detail: 'Offside', scoreAfter: { home: 1, away: 0 } },
        { id: 'ev:4', minute: 58, type: 'var_penalty_awarded', clubId: home.id, detail: 'Handball in the box' },
        { id: 'ev:5', minute: 59, type: 'penalty_goal', clubId: home.id, playerId: homePlayers[1].id, scoreAfter: { home: 2, away: 0 } },
        { id: 'ev:6', minute: 72, type: 'second_yellow', clubId: away.id, playerId: awayPlayers[2].id },
        { id: 'ev:7', minute: 80, type: 'injury', clubId: home.id, playerId: homePlayers[2].id, detail: 'Hamstring' },
        { id: 'ev:8', minute: 90, type: 'full_time', scoreAfter: { home: 2, away: 0 } },
      ],
    });
    const varSeason = makeSeason({
      ...season,
      matches: { [varMatch.id]: varMatch },
    });
    useCareerStore.setState({
      career: makeGameState({
        competitions: { [competition.id]: competition },
        clubs: { [home.id]: home, [away.id]: away },
        players,
        staff: { [homeCoach.id]: homeCoach, [awayCoach.id]: awayCoach },
        referees: { [referee.id]: referee },
        seasons: [varSeason],
        currentSeasonId: varSeason.id,
      }),
    });

    render(
      <MemoryRouter initialEntries={['/matches/match:var']}>
        <Routes><Route path="/matches/:matchId" element={<MatchPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.getAllByText('VAR').length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText(/misses a penalty/i)).toBeInTheDocument();
    expect(screen.getByText(/scores an own goal/i)).toBeInTheDocument();
    expect(screen.getByText(/Goal by Away 1 disallowed \(Offside\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Penalty awarded to Alpha \(Handball in the box\)/i)).toBeInTheDocument();
    expect(screen.getByText(/scores from the penalty spot/i)).toBeInTheDocument();
    expect(screen.getByText(/sent off for a second yellow card/i)).toBeInTheDocument();
    expect(screen.getByText(/is injured \(Hamstring\)/i)).toBeInTheDocument();
  });
});
