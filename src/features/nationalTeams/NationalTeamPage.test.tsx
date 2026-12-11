import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { useCareerStore } from '../../store/careerStore';
import { makeCompetition, makeCountry, makeFixture, makeGameState, makeMatch, makeSeason } from '../../test/fixtures';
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

describe('NationalTeamPage match history filters', () => {
  const ENG = 'nt:senior:country:eng';

  function ntRecord(id: string, countryId: string) {
    return {
      id,
      countryId,
      tier: 'senior' as const,
      active: true,
      fifaPoints: 1500,
      fifaRank: 10,
      previousFifaRank: 10,
      strengthTier: 'average' as const,
      headCoachId: null,
      assistantCoachId: null,
      squadPlayerIds: [],
      form: [],
      honors: [],
    };
  }

  it('filters match history by competition and then by round when the competition has rounds', () => {
    const eng = makeCountry({ id: 'country:eng', name: 'England', code: 'ENG', flagCode: 'gb-eng' });
    const fra = makeCountry({ id: 'country:fra', name: 'France', code: 'FRA' });
    const ger = makeCountry({ id: 'country:ger', name: 'Germany', code: 'GER' });
    const esp = makeCountry({ id: 'country:esp', name: 'Spain', code: 'ESP' });
    const ita = makeCountry({ id: 'country:ita', name: 'Italy', code: 'ITA' });
    const bra = makeCountry({ id: 'country:bra', name: 'Brazil', code: 'BRA' });
    const wc = makeCompetition({ id: 'competition:fifa-world-cup', name: 'FIFA World Cup', shortName: 'World Cup', type: 'international_tournament', countryId: null });
    const euro = makeCompetition({ id: 'competition:uefa-euro', name: 'UEFA Euro', shortName: 'Euro', type: 'international_tournament', countryId: null });
    const friendly = makeCompetition({ id: 'competition:friendly', name: 'International Friendlies', shortName: 'Friendlies', type: 'international_friendly', countryId: null });

    const mk = (id: string, competitionId: string, opp: string, stage: string, round: number, week: number) => {
      const fixture = makeFixture({
        id: `fixture:${id}`, competitionId, homeClubId: ENG, awayClubId: opp,
        stage: stage as never, round, week, date: '2026-06-01', status: 'completed',
        homeScore: 2, awayScore: 1, matchId: `match:${id}`,
      });
      const match = makeMatch({
        id: `match:${id}`, fixtureId: fixture.id, competitionId,
        homeClubId: ENG, awayClubId: opp, homeScore: 2, awayScore: 1, week,
      });
      return { fixture, match };
    };
    const played = [
      mk('wc-g1', wc.id, 'nt:senior:country:fra', 'group_stage', 1, 35),
      mk('wc-g2', wc.id, 'nt:senior:country:ger', 'group_stage', 2, 36),
      mk('wc-qf', wc.id, 'nt:senior:country:esp', 'quarter_final', 1, 37),
      mk('euro-g1', euro.id, 'nt:senior:country:ita', 'group_stage', 1, 35),
      mk('fr1', friendly.id, 'nt:senior:country:bra', 'group_stage', 1, 33),
    ];
    const season = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      fixtures: played.map((p) => p.fixture),
      matches: Object.fromEntries(played.map((p) => [p.match.id, p.match])),
    });

    useCareerStore.setState({
      career: makeGameState({
        countries: Object.fromEntries([eng, fra, ger, esp, ita, bra].map((c) => [c.id, c])),
        competitions: { [wc.id]: wc, [euro.id]: euro, [friendly.id]: friendly },
        nationalTeams: {
          [ENG]: ntRecord(ENG, eng.id),
          'nt:senior:country:fra': ntRecord('nt:senior:country:fra', fra.id),
          'nt:senior:country:ger': ntRecord('nt:senior:country:ger', ger.id),
          'nt:senior:country:esp': ntRecord('nt:senior:country:esp', esp.id),
          'nt:senior:country:ita': ntRecord('nt:senior:country:ita', ita.id),
          'nt:senior:country:bra': ntRecord('nt:senior:country:bra', bra.id),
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
      <MemoryRouter initialEntries={[`/national-teams/${ENG}?tab=fixtures`]}>
        <Routes><Route path="/national-teams/:nationalTeamId" element={<NationalTeamPage />} /></Routes>
      </MemoryRouter>,
    );

    const matchups = () => screen.getAllByTestId('nt-fixture-matchup');
    expect(matchups()).toHaveLength(5);
    // No competition chosen yet: no Round filter.
    expect(screen.queryByLabelText(/^Round$/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Competition$/i), { target: { value: wc.id } });
    expect(matchups()).toHaveLength(3);

    const roundSelect = screen.getByLabelText(/^Round$/i);
    fireEvent.change(roundSelect, { target: { value: '2' } });
    expect(matchups()).toHaveLength(1);
    expect(screen.getByText('Germany')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Round$/i), { target: { value: 'quarter_final' } });
    expect(matchups()).toHaveLength(1);
    expect(screen.getByText('Spain')).toBeInTheDocument();

    // Friendlies have a single round: the Round filter disappears again.
    fireEvent.change(screen.getByLabelText(/^Competition$/i), { target: { value: friendly.id } });
    expect(matchups()).toHaveLength(1);
    expect(screen.getByText('Brazil')).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Round$/i)).not.toBeInTheDocument();
  });
});
