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
    const history = screen.getByRole('table', { name: 'Honor Alpha competition history' });
    expect(within(history).getByText('2025/26')).toBeInTheDocument();
    expect(within(history).getByText('Mini League')).toBeInTheDocument();
    expect(within(history).getByText('Winner')).toBeInTheDocument();
    expect(within(history).getByText(/3 pts/)).toBeInTheDocument();
    const honorsCard = screen.getByRole('heading', { name: 'Honors' }).closest('section')!;
    expect(within(honorsCard).getByText('Mini League')).toBeInTheDocument();
    expect(within(honorsCard).getByText('2025/26')).toBeInTheDocument();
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

  it('shows grouped Trophy Cabinet honors and filterable all-competitions history across leagues, cups, and continental competitions', () => {
    const cup = makeCompetition({
      id: 'competition:fa-cup', name: 'FA Cup', shortName: 'FAC',
      type: 'domestic_cup', tier: null, countryId: 'country:eng', teamCount: 4, format: 'domestic_knockout',
    });
    const ucl = makeCompetition({
      id: 'competition:uefa-cl', name: 'UEFA Champions League', shortName: 'UCL',
      type: 'continental', tier: null, countryId: null, teamCount: 16, format: 'continental_league_phase',
    });
    const cupFinalMatch = makeMatch({
      id: 'match:cup-final', fixtureId: 'fixture:cup-final', competitionId: cup.id,
      homeClubId: opponent.id, awayClubId: club.id, homeScore: 2, awayScore: 1,
    });
    const uclSemiMatch = makeMatch({
      id: 'match:ucl-semi', fixtureId: 'fixture:ucl-semi', competitionId: ucl.id,
      homeClubId: club.id, awayClubId: opponent.id, homeScore: 1, awayScore: 3,
    });
    const currentState = useCareerStore.getState().career!;
    useCareerStore.setState({
      career: {
        ...currentState,
        updatedAt: '2026-06-01T00:00:00Z',
        competitions: {
          ...currentState.competitions,
          [cup.id]: cup,
          [ucl.id]: ucl,
        },
        seasons: [{
          ...season,
          competitionClubs: {
            ...season.competitionClubs,
            [cup.id]: [club.id, opponent.id],
            [ucl.id]: [club.id, opponent.id],
          },
          continentalStages: { [cup.id]: 'complete', [ucl.id]: 'complete' },
          fixtures: [
            ...season.fixtures,
            makeFixture({
              id: 'fixture:cup-final', seasonId: season.id, competitionId: cup.id, stage: 'final',
              homeClubId: opponent.id, awayClubId: club.id, status: 'completed', homeScore: 2, awayScore: 1, matchId: cupFinalMatch.id,
            }),
            makeFixture({
              id: 'fixture:ucl-semi', seasonId: season.id, competitionId: ucl.id, stage: 'semi_final',
              homeClubId: club.id, awayClubId: opponent.id, status: 'completed', homeScore: 1, awayScore: 3, matchId: uclSemiMatch.id,
            }),
          ],
          matches: {
            ...season.matches,
            [cupFinalMatch.id]: cupFinalMatch,
            [uclSemiMatch.id]: uclSemiMatch,
          },
        }],
      },
    });

    render(
      <MemoryRouter initialEntries={['/clubs/club:a?tab=history']}>
        <Routes><Route path="/clubs/:clubId" element={<ClubPage />} /></Routes>
      </MemoryRouter>,
    );

    // Honors card shows League Winner AND FA Cup Runner-up, not UCL Semi-final
    const honorsCard = screen.getByRole('heading', { name: 'Honors' }).closest('section')!;
    expect(within(honorsCard).getByText('Mini League')).toBeInTheDocument();
    expect(within(honorsCard).getByText('FA Cup')).toBeInTheDocument();
    expect(within(honorsCard).queryByText('UEFA Champions League')).not.toBeInTheDocument();

    // Competition history table shows all 3 competitions with exact achievements
    const table = screen.getByRole('table', { name: 'Honor Alpha competition history' });
    expect(within(table).getByText('Mini League')).toBeInTheDocument();
    expect(within(table).getByText('FA Cup')).toBeInTheDocument();
    expect(within(table).getByText('UEFA Champions League')).toBeInTheDocument();
    expect(within(table).getByText('Winner')).toBeInTheDocument();
    expect(within(table).getByText('Runner-up')).toBeInTheDocument();
    expect(within(table).getByText('Semi-final')).toBeInTheDocument();

    // Filter to Continental & World
    fireEvent.click(screen.getByRole('button', { name: 'Continental & World' }));
    expect(within(table).getByText('UEFA Champions League')).toBeInTheDocument();
    expect(within(table).queryByText('Mini League')).not.toBeInTheDocument();
    expect(within(table).queryByText('FA Cup')).not.toBeInTheDocument();
  });
});
