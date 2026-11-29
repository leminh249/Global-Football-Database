import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import type { PlayerAttributes } from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import {
  makeClub, makeCompetition, makeFixture, makeGameState, makeMatch, makePlayer,
  makeSeason, makeStaff, makeStanding,
} from '../../test/fixtures';
import { ClubPage } from './ClubPage';

const competition = makeCompetition({
  id: 'competition:mini', name: 'Mini League', shortName: 'Mini',
  teamCount: 2, tier: 1, type: 'league',
});
const club = makeClub({
  id: 'club:a', name: 'Honor Alpha', shortName: 'Alpha',
  competitionId: competition.id, city: 'Alpha City', stadium: 'Alpha Arena',
  capacity: 50_000, founded: 1900, reputation: 70,
  transferBudget: 10_000_000, wageBudget: 1_000_000,
});
const opponent = makeClub({
  id: 'club:b', name: 'Honor Beta', shortName: 'Beta',
  competitionId: competition.id,
});
const keeperAttributes: PlayerAttributes = {
  pace: 50, shooting: 20, passing: 75, dribbling: 40,
  defending: 30, physical: 74, goalkeeping: 90, potential: 88,
};
const keeper = makePlayer({
  id: 'player:gk', clubId: club.id, displayName: 'G. Keeper',
  fullName: 'Gareth Keeper', position: 'GK', salary: 100_000,
  attributes: keeperAttributes,
});
const striker = makePlayer({
  id: 'player:st', clubId: club.id, displayName: 'S. Triker',
  fullName: 'Sam Triker', position: 'ST', salary: 200_000,
});
const youthMidfielder = makePlayer({
  id: 'player:youth-mid', clubId: club.id, displayName: 'Y. Midfield',
  fullName: 'Yuki Midfield', position: 'CM', squad: 'u19',
  attributes: { ...keeperAttributes, potential: 92 },
});
const headCoach = makeStaff({
  id: 'staff:head', clubId: club.id, displayName: 'H. Coach', role: 'head_coach',
});
const assistant = makeStaff({
  id: 'staff:assistant', clubId: club.id, displayName: 'A. Coach', role: 'assistant',
});
const match = makeMatch({
  id: 'match:a', fixtureId: 'fixture:a', competitionId: competition.id,
  homeClubId: club.id, awayClubId: opponent.id, homeScore: 2, awayScore: 0,
});
const fixture = makeFixture({
  id: 'fixture:a', competitionId: competition.id, week: 1,
  homeClubId: club.id, awayClubId: opponent.id, status: 'completed',
  homeScore: 2, awayScore: 0, matchId: match.id,
});
const season = makeSeason({
  id: 'season:2025-26',
  year: 2025,
  competitionClubs: { [competition.id]: [club.id, opponent.id] },
  fixtures: [fixture],
  standings: {
    [competition.id]: [
      makeStanding({ competitionId: competition.id, clubId: club.id, points: 3, played: 1 }),
      makeStanding({ competitionId: competition.id, clubId: opponent.id, points: 0, played: 1 }),
    ],
  },
  matches: { [match.id]: match },
});

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({
      competitions: { [competition.id]: competition },
      clubs: { [club.id]: club, [opponent.id]: opponent },
      players: { [keeper.id]: keeper, [striker.id]: striker, [youthMidfielder.id]: youthMidfielder },
      staff: { [headCoach.id]: headCoach, [assistant.id]: assistant },
      seasons: [season],
      currentSeasonId: season.id,
    }),
    status: 'ready',
    error: null,
    restoredFromBackup: false,
    init: async () => undefined,
  });
});

describe('ClubPage', () => {
  it('shows the squad, staff, payroll, and season history', () => {
    render(
      <MemoryRouter initialEntries={['/clubs/club:a']}>
        <Routes><Route path="/clubs/:clubId" element={<ClubPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Honor Alpha' })).toBeInTheDocument();
    expect(screen.getByText('Goalkeepers')).toBeInTheDocument();
    expect(screen.getByText('Forwards')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /G\. Keeper/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /S\. Triker/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /H\. Coach/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /A\. Coach/ })).toBeInTheDocument();
    expect(screen.getByText(/300k/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'History' }));
    const history = screen.getByRole('table', { name: 'Honor Alpha season history' });
    expect(within(history).getByText('2025/26')).toBeInTheDocument();
    expect(within(history).getByText('Mini League')).toBeInTheDocument();
    const cells = within(history).getAllByRole('cell');
    expect(cells[2]).toHaveTextContent('1');
    expect(cells[3]).toHaveTextContent('3');
    expect(screen.getByText('2025/26 · Mini League')).toBeInTheDocument();
  });

  it('shows the wage room left after payroll', () => {
    render(
      <MemoryRouter initialEntries={['/clubs/club:a']}>
        <Routes><Route path="/clubs/:clubId" element={<ClubPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Wage room')).toBeInTheDocument();
    expect(screen.getByText('€700k')).toBeInTheDocument();
  });

  it('allows switching between senior squad and U19 academy tabs', () => {
    render(
      <MemoryRouter initialEntries={['/clubs/club:a']}>
        <Routes><Route path="/clubs/:clubId" element={<ClubPage />} /></Routes>
      </MemoryRouter>,
    );

    // Initial state shows senior squad
    expect(screen.getByRole('tab', { name: /Senior squad/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /U19 Academy/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /G\. Keeper/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Y\. Midfield/ })).not.toBeInTheDocument();

    // Click U19 academy tab
    fireEvent.click(screen.getByRole('tab', { name: /U19 Academy/i }));
    expect(screen.getByRole('link', { name: /Y\. Midfield/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /G\. Keeper/ })).not.toBeInTheDocument();
  });

  it('redirects national-team ids to the national-team page', () => {
    render(
      <MemoryRouter initialEntries={['/clubs/nt:senior:country:eng']}>
        <Routes>
          <Route path="/clubs/:clubId" element={<ClubPage />} />
          <Route path="/national-teams/:teamId" element={<div>National team page</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('National team page')).toBeInTheDocument();
  });

  it('displays strength badge, league tier, reputation, and pending move when nextCompetitionId is set', () => {
    const nextComp = makeCompetition({
      id: 'competition:second',
      name: 'Second League',
      shortName: 'Second',
      teamCount: 2,
      tier: 2,
      type: 'league',
    });
    const currentState = useCareerStore.getState().career!;
    useCareerStore.setState({
      career: {
        ...currentState,
        competitions: {
          ...currentState.competitions,
          [nextComp.id]: nextComp,
        },
        clubs: {
          ...currentState.clubs,
          [club.id]: {
            ...club,
            strength: 'average',
            nextCompetitionId: nextComp.id,
          },
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/clubs/club:a']}>
        <Routes><Route path="/clubs/:clubId" element={<ClubPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Strength')).toBeInTheDocument();
    expect(screen.getByText('Average')).toBeInTheDocument();
    expect(screen.getByText(/Tier 1 · Reputation 70/)).toBeInTheDocument();
    expect(screen.getByText(/Mini League\s*→\s*Second League/)).toBeInTheDocument();
  });

  it('shows a season prize estimate with a breakdown per competition and a total', () => {
    const cup = makeCompetition({
      id: 'competition:mini-cup', name: 'Mini Cup', shortName: 'Mini Cup',
      type: 'domestic_cup', tier: null, countryId: 'country:eng', teamCount: 2,
    });
    const cupFixture = makeFixture({
      id: 'fixture:mini-cup', competitionId: cup.id, week: 2,
      homeClubId: club.id, awayClubId: opponent.id, status: 'completed',
      homeScore: 1, awayScore: 0, stage: 'quarter_final',
    });
    const currentState = useCareerStore.getState().career!;
    useCareerStore.setState({
      career: {
        ...currentState,
        competitions: { ...currentState.competitions, [cup.id]: cup },
        seasons: [{
          ...season,
          competitionClubs: { ...season.competitionClubs, [cup.id]: [club.id] },
          fixtures: [...season.fixtures, cupFixture],
        }],
      },
    });

    render(
      <MemoryRouter initialEntries={['/clubs/club:a']}>
        <Routes><Route path="/clubs/:clubId" element={<ClubPage />} /></Routes>
      </MemoryRouter>,
    );

    const table = screen.getByRole('table', { name: 'Honor Alpha season prize estimate' });
    expect(within(table).getByText('Mini League')).toBeInTheDocument();
    expect(within(table).getByText('Mini Cup')).toBeInTheDocument();
    expect(within(table).getByText('€25.0m')).toBeInTheDocument();
    expect(within(table).getByText('€5.5m')).toBeInTheDocument();
    expect(screen.getByText('€30.5m')).toBeInTheDocument();
  });

  it('shows injury and club suspension badges in the club squad tables', () => {
    const currentState = useCareerStore.getState().career!;
    useCareerStore.setState({
      career: {
        ...currentState,
        players: {
          ...currentState.players,
          [keeper.id]: { ...keeper, injury: { type: 'Shoulder', weeksOut: 3, occurredWeek: 1 } },
          [striker.id]: { ...striker, suspensionMatches: 1 },
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/clubs/club:a']}>
        <Routes><Route path="/clubs/:clubId" element={<ClubPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Injured \(3w\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Suspended \(1m\)/i)).toBeInTheDocument();
  });
});
