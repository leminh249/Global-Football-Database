import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { useCareerStore } from '../../store/careerStore';
import { makeCompetition, makeCountry, makeGameState, makeSeason } from '../../test/fixtures';
import { NationalTeamPage } from './NationalTeamPage';

describe('NationalTeamPage Honors filtering and recent limit', () => {
  it('filters honors by year and competition and caps long lists to recent entries with Show all', () => {
    const eng = makeCountry({ id: 'country:eng', name: 'England', code: 'ENG', flagCode: 'gb-eng' });
    const wc = makeCompetition({ id: 'competition:fifa-wc', name: 'FIFA World Cup', type: 'international_tournament', countryId: null });
    const euro = makeCompetition({ id: 'competition:uefa-euro', name: 'UEFA Euro', type: 'international_tournament', countryId: null });
    const season = makeSeason({ id: 'season:2025-26', year: 2025 });

    const honors = Array.from({ length: 10 }, (_, idx) => {
      const year = 2026 + idx * 2;
      const isWc = idx % 2 === 0;
      return {
        seasonId: `season:${year - 1}-${String(year).slice(-2)}`,
        year,
        competitionId: isWc ? wc.id : euro.id,
        competitionName: isWc ? wc.name : euro.name,
        placement: (idx % 3 === 0 ? 'winner' : 'runner_up') as 'winner' | 'runner_up',
      };
    });

    useCareerStore.setState({
      career: makeGameState({
        countries: { [eng.id]: eng },
        competitions: { [wc.id]: wc, [euro.id]: euro },
        nationalTeams: {
          'nt:senior:country:eng': {
            id: 'nt:senior:country:eng',
            countryId: eng.id,
            tier: 'senior',
            active: true,
            fifaPoints: 1900,
            fifaRank: 1,
            previousFifaRank: 1,
            strengthTier: 'strong',
            headCoachId: null,
            assistantCoachId: null,
            squadPlayerIds: [],
            form: ['W'],
            honors,
          },
        },
        seasons: [season],
        currentSeasonId: season.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={['/national-teams/nt:senior:country:eng?tab=honors']}>
        <Routes><Route path="/national-teams/:nationalTeamId" element={<NationalTeamPage />} /></Routes>
      </MemoryRouter>,
    );

    const honorsSection = screen.getByRole('region', { name: 'National team honors' });
    // Sorted newest first and capped to latest 8 (10 total)
    expect(within(honorsSection).getAllByRole('listitem')).toHaveLength(8);
    expect(within(honorsSection).getByRole('button', { name: /Show all \(10\)/i })).toBeInTheDocument();

    // Expand all 10
    fireEvent.click(within(honorsSection).getByRole('button', { name: /Show all \(10\)/i }));
    expect(within(honorsSection).getAllByRole('listitem')).toHaveLength(10);

    // Filter by competition = UEFA Euro (5 entries)
    fireEvent.change(within(honorsSection).getByLabelText(/Filter honors by competition/i), {
      target: { value: euro.id },
    });
    expect(within(honorsSection).getAllByRole('listitem')).toHaveLength(5);

    // Filter by year = 2028
    fireEvent.change(within(honorsSection).getByLabelText(/Filter honors by year/i), {
      target: { value: '2028' },
    });
    expect(within(honorsSection).getAllByRole('listitem')).toHaveLength(1);
    expect(within(honorsSection).getByText('(2028)')).toBeInTheDocument();
  });
});
