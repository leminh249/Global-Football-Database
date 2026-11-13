import {
  ArrowLeftRight,
  CalendarDays,
  Database,
  Gavel,
  LayoutDashboard,
  Shield,
  Trophy,
  UserCog,
  Users,
} from 'lucide-react';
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

const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/competitions', label: 'Competitions', icon: Trophy },
  { to: '/clubs', label: 'Clubs', icon: Shield },
  { to: '/players', label: 'Players', icon: Users },
  { to: '/staff', label: 'Staff', icon: UserCog },
  { to: '/referees', label: 'Referees', icon: Gavel },
  { to: '/transfers', label: 'Transfers', icon: ArrowLeftRight },
  { to: '/fixtures', label: 'Fixtures', icon: CalendarDays },
  { to: '/data', label: 'Data', icon: Database },
];

export function Sidebar() {
  return (
    <aside className="border-b border-[var(--border)] bg-[var(--surface)] md:sticky md:top-0 md:row-span-2 md:flex md:h-screen md:flex-col md:border-b-0 md:border-r">
      <div className="hidden items-center px-5 py-6 md:flex">
        <ProjectLogo size={36} showText={true} />
      </div>

      <nav
        aria-label="Primary"
        className="flex gap-1 overflow-x-auto px-2 py-2 md:flex-1 md:flex-col md:overflow-visible md:px-3"
      >
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cn(
                'group flex shrink-0 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-inset',
                isActive
                  ? 'bg-[var(--surface-2)] text-[var(--text)]'
                  : 'text-[var(--muted)] hover:bg-[var(--surface-2)]/60 hover:text-[var(--text)]',
              )
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  className={cn(
                    'h-4 w-4 shrink-0',
                    isActive ? 'text-[var(--accent)]' : 'text-[var(--muted)] group-hover:text-[var(--text)]',
                  )}
                  aria-hidden="true"
                />
                <span className="whitespace-nowrap">{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="hidden border-t border-[var(--border)] px-5 py-4 md:block">
        <p className="text-[11px] leading-5 text-[var(--muted)]">
          Local-first simulation.
          <br />
          Saved in this browser.
        </p>
      </div>
    </aside>
  );
}
