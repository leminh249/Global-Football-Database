import { useEffect, useRef, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useCareerStore } from '../../store/careerStore';
import { ErrorBanner } from './ErrorBanner';
import { LoadingCareer } from './LoadingCareer';
import { Sidebar } from './Sidebar';
import { SimulationBar } from './SimulationBar';
import { TopBar } from './TopBar';

export function AppLayout() {
  const career = useCareerStore((state) => state.career);
  const status = useCareerStore((state) => state.status);
  const init = useCareerStore((state) => state.init);
  const initialized = useRef(false);
  const [initializing, setInitializing] = useState(!career);
  const location = useLocation();
  const dataRoute = location.pathname === '/data';

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    void init().finally(() => setInitializing(false));
  }, [init]);

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[var(--accent)] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#04120c] focus:outline-none"
      >
        Skip to main content
      </a>

      <div className="app-shell-grid md:grid md:min-h-screen md:grid-cols-[15rem_minmax(0,1fr)] md:grid-rows-[auto_minmax(0,1fr)]">
        <Sidebar />
        <TopBar />

        <main
          id="main-content"
          tabIndex={-1}
          className="app-main min-w-0 px-4 py-6 focus:outline-none sm:px-6 lg:px-8 lg:py-8"
        >
          <div className="mx-auto w-full max-w-7xl">
            <ErrorBanner />
            {status === 'loading' || initializing ? (
              <LoadingCareer />
            ) : !career && !dataRoute && status !== 'error' ? (
              <Navigate to="/" replace />
            ) : (
              <div className={status === 'error' || career === null ? 'mt-6' : undefined}>
                {career ? <SimulationBar /> : null}
                {career || dataRoute ? <Outlet /> : null}
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
