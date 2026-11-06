import { createBrowserRouter } from 'react-router-dom';
import type { RouteObject } from 'react-router-dom';
import { PlaceholderPage } from '../features/PlaceholderPage';
import { AppLayout } from './layout/AppLayout';

export const appRoutes: RouteObject[] = [
  {
    path: '/',
    element: <AppLayout />,
    children: [
      { index: true, element: <PlaceholderPage title="Dashboard" /> },
      { path: 'competitions', element: <PlaceholderPage title="Competitions" /> },
      { path: 'competitions/:competitionId', element: <PlaceholderPage title="Competition" /> },
      { path: 'clubs', element: <PlaceholderPage title="Clubs" /> },
      { path: 'clubs/:clubId', element: <PlaceholderPage title="Club" /> },
      { path: 'players', element: <PlaceholderPage title="Players" /> },
      { path: 'players/:playerId', element: <PlaceholderPage title="Player" /> },
      { path: 'staff', element: <PlaceholderPage title="Staff" /> },
      { path: 'staff/:staffId', element: <PlaceholderPage title="Staff member" /> },
      { path: 'referees', element: <PlaceholderPage title="Referees" /> },
      { path: 'referees/:refereeId', element: <PlaceholderPage title="Referee" /> },
      { path: 'fixtures', element: <PlaceholderPage title="Fixtures" /> },
      { path: 'matches/:matchId', element: <PlaceholderPage title="Match" /> },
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
