import { Database } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { EmptyState, buttonClasses } from '../../components/ui';
import { useCareerStore } from '../../store/careerStore';
import { ErrorBanner } from './ErrorBanner';
import { Sidebar } from './Sidebar';
import { SimulationBar } from './SimulationBar';
import { TopBar } from './TopBar';

function LoadingCareer() {
  return (
    <div className="mx-auto max-w-2xl space-y-4 py-20" aria-busy="true" aria-live="polite">
      <p className="text-sm text-[var(--muted)]">Loading career…</p>
      <div className="h-2 w-full animate-pulse rounded-full bg-[var(--surface-2)]" />
      <div className="h-2 w-4/5 animate-pulse rounded-full bg-[var(--surface-2)]" />
      <div className="h-2 w-2/3 animate-pulse rounded-full bg-[var(--surface-2)]" />
    </div>
  );
}

export function AppLayout() {
  const career = useCareerStore((state) => state.career);
  const status = useCareerStore((state) => state.status);
  const init = useCareerStore((state) => state.init);
  const initialized = useRef(false);
  const location = useLocation();
  const dataRoute = location.pathname === '/data';

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    void init();
  }, [init]);

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[var(--accent)] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#04120c] focus:outline-none"
      >
        Skip to main content
      </a>

      <div className="md:grid md:min-h-screen md:grid-cols-[15rem_minmax(0,1fr)] md:grid-rows-[auto_minmax(0,1fr)]">
        <Sidebar />
        <TopBar />

        <main
          id="main-content"
          tabIndex={-1}
          className="min-w-0 px-4 py-6 focus:outline-none sm:px-6 lg:px-8 lg:py-8"
        >
          <div className="mx-auto w-full max-w-7xl">
            <ErrorBanner />
            {status === 'loading' ? (
              <LoadingCareer />
            ) : (
              <div className={status === 'error' || career === null ? 'mt-6' : undefined}>
                {career ? <SimulationBar /> : null}
                {career || dataRoute ? (
                  <Outlet />
                ) : (
                  <EmptyState
                    className="mx-auto max-w-3xl"
                    icon={<Database className="h-5 w-5" />}
                    title="Create or import a career"
                    description="Start a seeded world or bring back an exported save to unlock competitions, squads, transfers, and match history."
                    action={
                      <div className="flex flex-wrap items-center justify-center gap-3">
                        <Link to="/" className={buttonClasses()}>
                          Career Hub
                        </Link>
                        <Link to="/data" className={buttonClasses({ variant: 'secondary' })}>
                          Open data
                        </Link>
                      </div>
                    }
                  />
                )}
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
