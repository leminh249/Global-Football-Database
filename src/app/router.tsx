import { createBrowserRouter } from 'react-router-dom';
import type { RouteObject } from 'react-router-dom';
import { CompetitionPage } from '../features/competitions/CompetitionPage';
import { CompetitionsPage } from '../features/competitions/CompetitionsPage';
import { ClubPage } from '../features/clubs/ClubPage';
import { ClubsPage } from '../features/clubs/ClubsPage';
import { NationalTeamPage } from '../features/nationalTeams/NationalTeamPage';
import { NationalTeamsPage } from '../features/nationalTeams/NationalTeamsPage';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { DataPage } from '../features/data/DataPage';
import { FixturesPage } from '../features/matches/FixturesPage';
import { MatchPage } from '../features/matches/MatchPage';
import { PlayerPage } from '../features/players/PlayerPage';
import { PlayersPage } from '../features/players/PlayersPage';
import { RefereePage } from '../features/referees/RefereePage';
import { RefereesPage } from '../features/referees/RefereesPage';
import { SearchPage } from '../features/search/SearchPage';
import { StaffMemberPage } from '../features/staff/StaffMemberPage';
import { StaffPage } from '../features/staff/StaffPage';
import { TransfersPage } from '../features/transfers/TransfersPage';
import { WelcomePage } from '../features/welcome/WelcomePage';
import { PlaceholderPage } from '../features/PlaceholderPage';
import { AppLayout } from './layout/AppLayout';

export const appRoutes: RouteObject[] = [
  {
    path: '/',
    element: <WelcomePage />,
  },
  {
    path: '/welcome',
    element: <WelcomePage />,
  },
  {
    path: '/editor',
    HydrateFallback: () => (
      <div className="min-h-screen bg-[var(--bg)] px-4 py-8 sm:px-6 lg:px-8" aria-busy="true">
        <div className="mx-auto max-w-2xl space-y-4 py-20">
          <p className="text-sm text-[var(--muted)]">Loading World Editor…</p>
          <div className="h-2 w-full animate-pulse rounded-full bg-[var(--surface-2)]" />
        </div>
      </div>
    ),
    lazy: async () => {
      const { EditorPage } = await import('../features/editor/EditorPage');
      return { Component: EditorPage };
    },
  },
  {
    element: <AppLayout />,
    children: [
      { path: 'dashboard', element: <DashboardPage /> },
      { path: 'competitions', element: <CompetitionsPage /> },
      { path: 'competitions/:competitionId', element: <CompetitionPage /> },
      { path: 'clubs', element: <ClubsPage /> },
      { path: 'clubs/:clubId', element: <ClubPage /> },
      { path: 'national-teams', element: <NationalTeamsPage /> },
      { path: 'national-teams/:nationalTeamId', element: <NationalTeamPage /> },
      { path: 'players', element: <PlayersPage /> },
      { path: 'players/:playerId', element: <PlayerPage /> },
      { path: 'staff', element: <StaffPage /> },
      { path: 'staff/:staffId', element: <StaffMemberPage /> },
      { path: 'referees', element: <RefereesPage /> },
      { path: 'referees/:refereeId', element: <RefereePage /> },
      { path: 'fixtures', element: <FixturesPage /> },
      { path: 'matches/:matchId', element: <MatchPage /> },
      { path: 'transfers', element: <TransfersPage /> },
      { path: 'search', element: <SearchPage /> },
      { path: 'data', element: <DataPage /> },
      { path: '*', element: <PlaceholderPage title="Page not found" /> },
    ],
  },
];

export function createAppRouter() {
  return createBrowserRouter(appRoutes);
}
