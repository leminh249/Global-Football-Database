import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { useCareerStore } from '../../store/careerStore';
import type { NationalTeam } from '../../domain/types';
import {
  makeClub, makeCompetition, makeCountry, makeGameState, makeSeason, makeStaff,
} from '../../test/fixtures';
import { StaffMemberPage } from './StaffMemberPage';
import { StaffPage } from './StaffPage';

const competition = makeCompetition({
  id: 'competition:mini', name: 'Mini League', shortName: 'Mini',
  teamCount: 1, tier: 1, type: 'league',
});
const club = makeClub({ id: 'club:a', name: 'Alpha FC', competitionId: competition.id });
const activeCoach = makeStaff({
  id: 'staff:active', clubId: club.id, role: 'head_coach',
  displayName: 'Active Coach', fullName: 'Active Silva Coach', retired: false,
});
const retiredCoach = makeStaff({
  id: 'staff:retired', clubId: null, role: 'head_coach',
  displayName: 'Retired Coach', fullName: 'Retired Coach', retired: true,
});
const season = makeSeason({
  id: 'season:2025-26', year: 2025,
  competitionClubs: { [competition.id]: [club.id] },
});

function makeNationalTeam(overrides: Partial<NationalTeam>): NationalTeam {
  return {
    id: 'nt:eng', countryId: 'country:eng', tier: 'senior', active: true,
    fifaPoints: 1850, fifaRank: 3, previousFifaRank: 4, strengthTier: 'strong',
    headCoachId: null, assistantCoachId: null, squadPlayerIds: [], form: [], honors: [],
    ...overrides,
  };
}

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({
      competitions: { [competition.id]: competition },
      clubs: { [club.id]: club },
      staff: { [activeCoach.id]: activeCoach, [retiredCoach.id]: retiredCoach },
      seasons: [season], currentSeasonId: season.id,
    }),
    status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
  });
});

describe('StaffPage', () => {
  it('excludes retired staff from the active list by default', () => {
    render(<MemoryRouter><StaffPage /></MemoryRouter>);
    expect(screen.getByText('Active Coach')).toBeInTheDocument();
    expect(screen.queryByText('Retired Coach')).not.toBeInTheDocument();
  });

  it('uses the display name on the staff detail page and hides the old known-as line', () => {
    render(
      <MemoryRouter initialEntries={['/staff/staff:active']}>
        <Routes>
          <Route path="/staff/:staffId" element={<StaffMemberPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Active Coach' })).toBeInTheDocument();
    expect(screen.queryByText(/Known as/)).not.toBeInTheDocument();
  });

  it('shows national team history and honors on StaffMemberPage', () => {
    const england = makeCountry({ id: 'country:eng', name: 'England', code: 'ENG', flagCode: 'gb-eng' });
    const ntCoach = makeStaff({
      id: 'staff:nt-head',
      clubId: null,
      nationalTeamId: 'nt:senior:country:eng',
      role: 'head_coach',
      displayName: 'Gareth Manager',
      fullName: 'Gareth Manager',
      nationalityId: england.id,
      clubHistory: [
        { seasonId: 'season:2023-24', clubId: club.id, role: 'head_coach' },
      ],
      nationalTeamHistory: [
        { seasonId: 'season:2024-25', nationalTeamId: 'nt:senior:country:eng', role: 'head_coach' },
        { seasonId: 'season:2025-26', nationalTeamId: 'nt:senior:country:eng', role: 'head_coach' },
      ],
    });

    useCareerStore.setState({
      career: makeGameState({
        countries: { [england.id]: england },
        competitions: { [competition.id]: competition },
        clubs: { [club.id]: club },
        nationalTeams: {
          'nt:senior:country:eng': {
            id: 'nt:senior:country:eng',
            countryId: england.id,
            tier: 'senior',
            active: true,
            fifaPoints: 1850,
            fifaRank: 3,
            previousFifaRank: 4,
            strengthTier: 'strong',
            headCoachId: ntCoach.id,
            assistantCoachId: null,
            squadPlayerIds: [],
            form: ['W'],
            honors: [
              {
                seasonId: 'season:2025-26',
                year: 2026,
                competitionId: 'competition:uefa-euro',
                competitionName: 'UEFA Euro',
                placement: 'winner',
              },
            ],
          },
        },
        staff: { [ntCoach.id]: ntCoach },
        seasons: [season],
        currentSeasonId: season.id,
      }),
    });

    render(
      <MemoryRouter initialEntries={['/staff/staff:nt-head']}>
        <Routes>
          <Route path="/staff/:staffId" element={<StaffMemberPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('UEFA Euro')).toBeInTheDocument();
    expect(screen.getByText('Winner')).toBeInTheDocument();
    expect(screen.getByText('Alpha FC')).toBeInTheDocument();
    expect(screen.getByText('Current')).toBeInTheDocument();
    const ntLinks = screen.getAllByRole('link', { name: /England/i });
    expect(ntLinks.some((link) => link.getAttribute('href') === '/national-teams/nt:senior:country:eng')).toBe(true);
  });

  it('shows national team instead of Free agent on StaffPage, displays honors, and filters by national team', async () => {
    const england = makeCountry({ id: 'country:eng', name: 'England', code: 'ENG', flagCode: 'gb-eng' });
    const ntCoach = makeStaff({
      id: 'staff:nt-head',
      clubId: null,
      nationalTeamId: 'nt:senior:country:eng',
      role: 'head_coach',
      displayName: 'Gareth Manager',
      fullName: 'Gareth Manager',
      nationalityId: england.id,
      nationalTeamHistory: [
        { seasonId: 'season:2025-26', nationalTeamId: 'nt:senior:country:eng', role: 'head_coach' },
      ],
    });
    const freeCoach = makeStaff({
      id: 'staff:free',
      clubId: null,
      nationalTeamId: null,
      role: 'assistant',
      displayName: 'Free Assistant',
      fullName: 'Free Assistant',
      nationalityId: england.id,
    });

    useCareerStore.setState({
      career: makeGameState({
        countries: { [england.id]: england },
        competitions: { [competition.id]: competition },
        clubs: { [club.id]: club },
        nationalTeams: {
          'nt:senior:country:eng': {
            id: 'nt:senior:country:eng',
            countryId: england.id,
            tier: 'senior',
            active: true,
            fifaPoints: 1850,
            fifaRank: 3,
            previousFifaRank: 4,
            strengthTier: 'strong',
            headCoachId: ntCoach.id,
            assistantCoachId: null,
            squadPlayerIds: [],
            form: ['W'],
            honors: [
              {
                seasonId: 'season:2025-26',
                year: 2026,
                competitionId: 'competition:uefa-euro',
                competitionName: 'UEFA Euro',
                placement: 'winner',
              },
            ],
          },
        },
        staff: {
          [activeCoach.id]: activeCoach,
          [ntCoach.id]: ntCoach,
          [freeCoach.id]: freeCoach,
        },
        seasons: [season],
        currentSeasonId: season.id,
      }),
    });

    const user = userEvent.setup();
    render(<MemoryRouter><StaffPage /></MemoryRouter>);

    // Only the true free agent shows "Free agent"
    expect(screen.getAllByText('Free agent')).toHaveLength(1);
    const ntLinks = screen.getAllByRole('link', { name: /England/i });
    expect(ntLinks.some((link) => link.getAttribute('href') === '/national-teams/nt:senior:country:eng')).toBe(true);
    expect(screen.getByLabelText(/1 international honor/i)).toBeInTheDocument();

    // Filter by National team combobox
    const ntInput = screen.getByLabelText('National team');
    await user.click(ntInput);
    await user.type(ntInput, 'England');
    await user.click(screen.getByRole('option', { name: /England/i }));

    expect(screen.getByText('National team: England')).toBeInTheDocument();
    expect(screen.getByText('Gareth Manager')).toBeInTheDocument();
    expect(screen.queryByText('Active Coach')).not.toBeInTheDocument();
    expect(screen.queryByText('Free Assistant')).not.toBeInTheDocument();
  });
});

 describe('current club history after transfers', () => {
  it.each(['head_coach', 'assistant'] as const)('keeps a new national %s appointment in the upcoming season during offseason', (role) => {
    const team = makeNationalTeam({ id: 'nt:eng', headCoachId: role === 'head_coach' ? activeCoach.id : null, assistantCoachId: role === 'assistant' ? activeCoach.id : null });
    const member = makeStaff({
      ...activeCoach, role, clubId: null, nationalTeamId: team.id,
      clubHistory: [{ seasonId: season.id, clubId: club.id, role }],
      nationalTeamHistory: [{ seasonId: 'season:2026-27', nationalTeamId: team.id, role }],
    });
    const game = makeGameState({
      clubs: { [club.id]: club }, staff: { [member.id]: member }, nationalTeams: { [team.id]: team },
      seasons: [makeSeason({ ...season, phase: 'offseason', offseasonWeek: 7 })], currentSeasonId: season.id,
    });
    useCareerStore.setState({ career: game });
    render(<MemoryRouter initialEntries={['/staff/staff:active']}><Routes><Route path="/staff/:staffId" element={<StaffMemberPage />} /></Routes></MemoryRouter>);
    const table = screen.getByRole('table', { name: /Active Coach.*history/i });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('2026/27');
    expect(rows[0]).toHaveTextContent('Current');
    expect(rows[0]).toHaveTextContent(role === 'head_coach' ? 'Head coach' : 'Assistant');
    expect(rows[1]).toHaveTextContent('2025/26');
    expect(rows[1]).not.toHaveTextContent('Current');
  });

  it('marks only the active role current after promotion from national assistant to head coach', () => {
    const team = makeNationalTeam({ id: 'nt:eng', headCoachId: activeCoach.id, assistantCoachId: null });
    const member = makeStaff({
      ...activeCoach, clubId: null, nationalTeamId: team.id, role: 'head_coach', clubHistory: [],
      nationalTeamHistory: [{ seasonId: season.id, nationalTeamId: team.id, role: 'assistant' }],
    });
    useCareerStore.setState({ career: makeGameState({
      staff: { [member.id]: member }, nationalTeams: { [team.id]: team },
      seasons: [makeSeason({ ...season, phase: 'regular', offseasonWeek: 0 })], currentSeasonId: season.id,
    }) });
    render(<MemoryRouter initialEntries={['/staff/staff:active']}><Routes><Route path="/staff/:staffId" element={<StaffMemberPage />} /></Routes></MemoryRouter>);
    const table = screen.getByRole('table', { name: /Active Coach.*history/i });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows.find(row => row.textContent?.includes('Current'))).toHaveTextContent('Head coach');
    expect(rows.find(row => row.textContent?.includes('Assistant'))).not.toHaveTextContent('Current');
  });

  it.each(['midseason', 'offseason'] as const)('shows the destination immediately during %s', (phase) => {
    const game = useCareerStore.getState().career!;
    const nextClub = makeClub({ id: 'club:new', name: 'New FC', competitionId: competition.id });
    game.clubs[nextClub.id] = nextClub;
    game.seasons[0].phase = phase;
    game.seasons[0].offseasonWeek = phase === 'offseason' ? 1 : 0;
    const person = game.staff[activeCoach.id];
    person.clubId = nextClub.id;
    person.clubHistory = [{ seasonId: season.id, clubId: club.id, role: 'head_coach' }];
    useCareerStore.setState({ career: { ...game } });
    render(<MemoryRouter initialEntries={['/staff/staff:active']}><Routes><Route path="/staff/:staffId" element={<StaffMemberPage />} /></Routes></MemoryRouter>);
    const table = screen.getByRole('table', { name: /Active Coach.*history/i });
    const currentRow = Array.from(table.querySelectorAll('tbody tr')).find(row => row.textContent?.includes('Current'));
    expect(currentRow).toHaveTextContent('New FC');
    expect(currentRow).toHaveTextContent(phase === 'offseason' ? '2026/27' : '2025/26');
    expect(table).toHaveTextContent('Alpha FC');
  });

  it('does not show 2026/27 as current on StaffMemberPage or StaffPage after a coach leaves a national team even with a stale nationalTeamId', () => {
    const england = makeCountry({ id: 'country:eng', name: 'England', code: 'ENG', flagCode: 'gb-eng' });
    const formerCoach = makeStaff({
      id: 'staff:former-nt',
      clubId: null,
      nationalTeamId: 'nt:senior:country:eng', // stale pointer from an earlier save/delta
      role: 'head_coach',
      displayName: 'Former Manager',
      fullName: 'Former Manager',
      nationalityId: england.id,
      nationalTeamHistory: [
        { seasonId: 'season:2025-26', nationalTeamId: 'nt:senior:country:eng', role: 'head_coach' },
      ],
    });
    const newCoach = makeStaff({
      id: 'staff:new-nt',
      clubId: null,
      nationalTeamId: 'nt:senior:country:eng',
      role: 'head_coach',
      displayName: 'New Manager',
      fullName: 'New Manager',
      nationalityId: england.id,
      nationalTeamHistory: [
        { seasonId: 'season:2025-26', nationalTeamId: 'nt:senior:country:eng', role: 'head_coach' },
      ],
    });
    const nextSeason = makeSeason({
      id: 'season:2026-27',
      year: 2026,
      competitionClubs: { [competition.id]: [club.id] },
    });

    useCareerStore.setState({
      career: makeGameState({
        countries: { [england.id]: england },
        competitions: { [competition.id]: competition },
        clubs: { [club.id]: club },
        nationalTeams: {
          'nt:senior:country:eng': {
            id: 'nt:senior:country:eng',
            countryId: england.id,
            tier: 'senior',
            active: true,
            fifaPoints: 1850,
            fifaRank: 3,
            previousFifaRank: 4,
            strengthTier: 'strong',
            headCoachId: newCoach.id,
            assistantCoachId: null,
            squadPlayerIds: [],
            form: ['W'],
            honors: [],
          },
        },
        staff: { [formerCoach.id]: formerCoach, [newCoach.id]: newCoach },
        seasons: [season, nextSeason],
        currentSeasonId: nextSeason.id,
      }),
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/staff/staff:former-nt']}>
        <Routes>
          <Route path="/staff/:staffId" element={<StaffMemberPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const table = screen.getByRole('table', { name: /Former Manager.*history/i });
    expect(table).toHaveTextContent('2025/26');
    expect(table).not.toHaveTextContent('2026/27');
    expect(table).not.toHaveTextContent('Current');
    expect(screen.getByText('Free agent')).toBeInTheDocument();

    unmount();
    render(<MemoryRouter><StaffPage /></MemoryRouter>);
    expect(screen.getAllByText('Free agent')).toHaveLength(1);
  });
 });
