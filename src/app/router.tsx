import { createBrowserRouter } from 'react-router-dom';
import type { RouteObject } from 'react-router-dom';
import { CompetitionPage } from '../features/competitions/CompetitionPage';
import { CompetitionsPage } from '../features/competitions/CompetitionsPage';
import { ClubPage } from '../features/clubs/ClubPage';
import { ClubsPage } from '../features/clubs/ClubsPage';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { FixturesPage } from '../features/matches/FixturesPage';
import { MatchPage } from '../features/matches/MatchPage';
import { PlayerPage } from '../features/players/PlayerPage';
import { PlayersPage } from '../features/players/PlayersPage';
import { RefereePage } from '../features/referees/RefereePage';
import { RefereesPage } from '../features/referees/RefereesPage';
import { StaffMemberPage } from '../features/staff/StaffMemberPage';
import { StaffPage } from '../features/staff/StaffPage';
import { PlaceholderPage } from '../features/PlaceholderPage';
import { AppLayout } from './layout/AppLayout';

export const appRoutes: RouteObject[] = [
  {
    path: '/',
    element: <AppLayout />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'competitions', element: <CompetitionsPage /> },
      { path: 'competitions/:competitionId', element: <CompetitionPage /> },
      { path: 'clubs', element: <ClubsPage /> },
      { path: 'clubs/:clubId', element: <ClubPage /> },
      { path: 'players', element: <PlayersPage /> },
      { path: 'players/:playerId', element: <PlayerPage /> },
      { path: 'staff', element: <StaffPage /> },
      { path: 'staff/:staffId', element: <StaffMemberPage /> },
      { path: 'referees', element: <RefereesPage /> },
      { path: 'referees/:refereeId', element: <RefereePage /> },
      { path: 'fixtures', element: <FixturesPage /> },
      { path: 'matches/:matchId', element: <MatchPage /> },
      { path: 'transfers', element: <PlaceholderPage title="Transfers" /> },
      { path: 'search', element: <PlaceholderPage title="Search" /> },
      { path: 'data', element: <PlaceholderPage title="Data" /> },
      { path: '*', element: <PlaceholderPage title="Page not found" /> },
    ],
  },
];

export function createAppRouter() {
  return createBrowserRouter(appRoutes);
}
