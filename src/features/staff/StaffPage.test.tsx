import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { useCareerStore } from '../../store/careerStore';
import {
  makeClub, makeCompetition, makeGameState, makeSeason, makeStaff,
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
});
