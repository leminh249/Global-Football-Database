import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { useCareerStore } from '../../store/careerStore';
import { makeGameState, makeReferee } from '../../test/fixtures';
import { RefereePage } from './RefereePage';

const referee = makeReferee({
  id: 'referee:detail',
  displayName: 'Mark Cole',
  fullName: 'Mark Anthony Cole',
});

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({ referees: { [referee.id]: referee } }),
    status: 'ready',
    error: null,
    restoredFromBackup: false,
    init: async () => undefined,
  });
});

describe('RefereePage', () => {
  it('uses the display name as the title and hides the old known-as line', () => {
    render(
      <MemoryRouter initialEntries={['/referees/referee:detail']}>
        <Routes>
          <Route path="/referees/:refereeId" element={<RefereePage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Mark Cole' })).toBeInTheDocument();
    expect(screen.queryByText(/Known as/)).not.toBeInTheDocument();
    expect(screen.queryByText('Mark Anthony Cole')).not.toBeInTheDocument();
  });
});
