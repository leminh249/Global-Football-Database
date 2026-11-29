import type { ComponentType } from 'react';
import { createBrowserRouter } from 'react-router-dom';
import type { RouteObject } from 'react-router-dom';
import { WelcomePage } from '../features/welcome/WelcomePage';
import { PlaceholderPage } from '../features/PlaceholderPage';
import { AppLayout } from './layout/AppLayout';

function routeFallback(label: string) {
  return () => (
    <div className="flex min-h-[40vh] items-center justify-center" aria-busy="true">
      <p className="text-sm text-[var(--muted)]">Loading {label}…</p>
    </div>
  );
}

function lazyRoute(load: () => Promise<ComponentType<Record<string, never>>>, label: string): Pick<RouteObject, 'lazy' | 'HydrateFallback'> {
  return {
    lazy: async () => ({ Component: await load() }),
    HydrateFallback: routeFallback(label),
  };
}

export const appRoutes: RouteObject[] = [
  { path: '/', element: <WelcomePage /> },
  { path: '/welcome', element: <WelcomePage /> },
  {
    path: '/editor',
    ...lazyRoute(async () => (await import('../features/editor/EditorPage')).EditorPage, 'World Editor'),
  },
  {
    element: <AppLayout />,
    children: [
      { path: 'dashboard', ...lazyRoute(async () => (await import('../features/dashboard/DashboardPage')).DashboardPage, 'dashboard') },
      { path: 'competitions', ...lazyRoute(async () => (await import('../features/competitions/CompetitionsPage')).CompetitionsPage, 'competitions') },
      { path: 'competitions/:competitionId', ...lazyRoute(async () => (await import('../features/competitions/CompetitionPage')).CompetitionPage, 'competition') },
      { path: 'awards', ...lazyRoute(async () => (await import('../features/awards/AwardsPage')).AwardsPage, 'awards') },
      { path: 'team-of-tournament', ...lazyRoute(async () => (await import('../features/teamOfTournament/TeamOfTournamentPage')).TeamOfTournamentPage, 'team of the tournament') },
      { path: 'clubs', ...lazyRoute(async () => (await import('../features/clubs/ClubsPage')).ClubsPage, 'clubs') },
      { path: 'clubs/:clubId', ...lazyRoute(async () => (await import('../features/clubs/ClubPage')).ClubPage, 'club') },
      { path: 'national-teams', ...lazyRoute(async () => (await import('../features/nationalTeams/NationalTeamsPage')).NationalTeamsPage, 'national teams') },
      { path: 'national-teams/:nationalTeamId', ...lazyRoute(async () => (await import('../features/nationalTeams/NationalTeamPage')).NationalTeamPage, 'national team') },
      { path: 'players', ...lazyRoute(async () => (await import('../features/players/PlayersPage')).PlayersPage, 'players') },
      { path: 'players/:playerId', ...lazyRoute(async () => (await import('../features/players/PlayerPage')).PlayerPage, 'player') },
      { path: 'staff', ...lazyRoute(async () => (await import('../features/staff/StaffPage')).StaffPage, 'staff') },
      { path: 'staff/:staffId', ...lazyRoute(async () => (await import('../features/staff/StaffMemberPage')).StaffMemberPage, 'staff member') },
      { path: 'referees', ...lazyRoute(async () => (await import('../features/referees/RefereesPage')).RefereesPage, 'referees') },
      { path: 'referees/:refereeId', ...lazyRoute(async () => (await import('../features/referees/RefereePage')).RefereePage, 'referee') },
      { path: 'fixtures', ...lazyRoute(async () => (await import('../features/matches/FixturesPage')).FixturesPage, 'fixtures') },
      { path: 'matches/:matchId', ...lazyRoute(async () => (await import('../features/matches/MatchPage')).MatchPage, 'match') },
      { path: 'transfers', ...lazyRoute(async () => (await import('../features/transfers/TransfersPage')).TransfersPage, 'transfers') },
      { path: 'search', ...lazyRoute(async () => (await import('../features/search/SearchPage')).SearchPage, 'search') },
      { path: 'data', ...lazyRoute(async () => (await import('../features/data/DataPage')).DataPage, 'data') },
      { path: '*', element: <PlaceholderPage title="Page not found" /> },
    ],
  },
];

export function createAppRouter() {
  return createBrowserRouter(appRoutes);
}
