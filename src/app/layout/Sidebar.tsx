import ArrowLeftRight from 'lucide-react/icons/arrow-left-right';
import Award from 'lucide-react/icons/award';
import CalendarDays from 'lucide-react/icons/calendar-days';
import Database from 'lucide-react/icons/database';
import Gavel from 'lucide-react/icons/gavel';
import Globe from 'lucide-react/icons/globe';
import LayoutDashboard from 'lucide-react/icons/layout-dashboard';
import Shield from 'lucide-react/icons/shield';
import Trophy from 'lucide-react/icons/trophy';
import UserCog from 'lucide-react/icons/user-cog';
import Users from 'lucide-react/icons/users';
import type { LucideIcon } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { ProjectLogo } from '../../components/domain';
import { cn } from '../../domain/format';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

const NAV_GROUPS: NavItem[][] = [
  [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/data', label: 'Data', icon: Database },
  ],
  [
    { to: '/competitions', label: 'Competitions', icon: Trophy },
    { to: '/awards', label: 'Awards', icon: Award },
    { to: '/national-teams', label: 'National Teams', icon: Globe },
    { to: '/clubs', label: 'Clubs', icon: Shield },
    { to: '/players', label: 'Players', icon: Users },
    { to: '/staff', label: 'Staff', icon: UserCog },
    { to: '/referees', label: 'Referees', icon: Gavel },
  ],
  [
    { to: '/transfers', label: 'Transfers', icon: ArrowLeftRight },
    { to: '/fixtures', label: 'Fixtures', icon: CalendarDays },
  ],
];

export function Sidebar() {
  return (
    <aside className="app-sidebar border-b border-[var(--border)] bg-[var(--surface)] md:sticky md:top-0 md:row-span-2 md:flex md:h-screen md:flex-col md:border-b-0 md:border-r">
      <div className="flex items-center justify-between px-4 pb-2 pt-3 md:px-5 md:py-6">
        <ProjectLogo size={34} showText={true} />
      </div>

      <nav
        aria-label="Primary"
        className="app-nav flex items-center gap-1.5 overflow-x-auto px-3 pb-3 pt-1 md:flex-1 md:flex-col md:items-stretch md:gap-0 md:overflow-y-auto md:pb-4"
      >
        {NAV_GROUPS.map((group, groupIndex) => (
          <div
            key={group[0].to}
            className={cn(
              'contents md:block md:space-y-1',
              groupIndex > 0 && 'md:mt-3 md:border-t md:border-[var(--border)]/70 md:pt-3',
            )}
          >
            {group.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                aria-label={label}
                title={label}
                className={({ isActive }) =>
                  cn(
                    'group inline-flex min-h-10 shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-inset md:flex md:min-h-0 md:gap-3 md:py-2.5',
                    isActive
                      ? 'bg-[var(--surface-2)] text-[var(--text)] ring-1 ring-inset ring-[var(--accent)]/25'
                      : 'text-[var(--muted)] hover:bg-[var(--surface-2)]/60 hover:text-[var(--text)]',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={cn(
                        'h-4 w-4 shrink-0 transition-colors',
                        isActive ? 'text-[var(--accent)]' : 'text-[var(--muted)] group-hover:text-[var(--text)]',
                      )}
                      aria-hidden="true"
                    />
                    <span className="app-nav-label whitespace-nowrap">{label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      <div className="app-sidebar-foot hidden border-t border-[var(--border)] px-5 py-4 md:block">
        <p className="text-[11px] leading-5 text-[var(--muted)]">
          Local-first simulation.
          <br />
          Saved in this browser.
        </p>
      </div>
    </aside>
  );
}
