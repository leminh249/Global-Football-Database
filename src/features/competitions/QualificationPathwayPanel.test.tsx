import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { makeCountry, makeFixture, makeGameState, makeMatch, makeSeason, makeStanding } from '../../test/fixtures';
import type { NationalTeam } from '../../domain/types';
import { INTERNATIONAL_COMPETITIONS } from '../../sim/international';
import { useCareerStore } from '../../store/careerStore';
import { CompetitionPage } from './CompetitionPage';

function makeNt(countryId: string, rank: number): NationalTeam {
  return {
    id: `nt:senior:${countryId}`,
    countryId,
    tier: 'senior',
    active: true,
    fifaPoints: 1600 - rank * 5,
    fifaRank: rank,
    previousFifaRank: rank,
    strengthTier: 'strong',
    headCoachId: null,
    assistantCoachId: null,
    squadPlayerIds: [],
    form: [],
    honors: [],
  };
}

describe('QualificationPathwayPanel & multi-season WCQ bracket', () => {
  it('renders the Qualification tab on WCQ, World Cup, and Continental Cup pages', () => {
    const jpn = makeCountry({ id: 'country:jpn', name: 'Japan', code: 'JPN', confederation: 'AFC' });
    const fra = makeCountry({ id: 'country:fra', name: 'France', code: 'FRA', confederation: 'UEFA' });
    const season2028 = makeSeason({ id: '2028-29', year: 2028 });
    const season2029 = makeSeason({ id: '2029-30', year: 2029 });

    const ntJpn = makeNt('country:jpn', 15);
    const ntFra = makeNt('country:fra', 2);

    const state = makeGameState({
      countries: { [jpn.id]: jpn, [fra.id]: fra },
      competitions: Object.fromEntries(INTERNATIONAL_COMPETITIONS.map((c) => [c.id, c])),
      nationalTeams: { [ntJpn.id]: ntJpn, [ntFra.id]: ntFra },
      seasons: [season2028, season2029],
      currentSeasonId: season2029.id,
      internationalCycle: {
        targetWorldCupYear: 2030,
        worldCupHostId: ntFra.id,
        worldCupHostIds: [ntFra.id],
        lastHostConfederationIndex: 0,
        qualifierStandings: {},
        qualifierGroups: {},
        qualifierStage: { 'competition:wcq-afc': 'round2', 'competition:wcq-uefa': 'complete' },
        playoffParticipants: [],
        playoffWinners: [],
        completedTournaments: {},
      },
    });

    useCareerStore.setState({
      career: state,
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    // 1. AFC WCQ page -> Qualification tab shows Round 1, Round 2, AFC Play-off, Asian Cup
    const { unmount } = render(
      <MemoryRouter initialEntries={['/competitions/competition:wcq-afc']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Qualification' }));
    expect(screen.getByText(/Road to World Cup 2030 · AFC/i)).toBeInTheDocument();
    expect(screen.getByText(/Round 1 · Group Stage/i)).toBeInTheDocument();
    expect(screen.getByText(/Round 2 · Final Groups/i)).toBeInTheDocument();
    expect(screen.getByText(/Top 24 from Round 1 qualify for Asian Cup/i)).toBeInTheDocument();
    unmount();

    // 2. FIFA World Cup page -> Qualification tab shows 6 confederations
    const wcView = render(
      <MemoryRouter initialEntries={['/competitions/competition:fifa-world-cup']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Qualification' }));
    expect(screen.getByText(/Road to the FIFA World Cup 2030/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open UEFA qualifiers/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open AFC qualifiers/i })).toBeInTheDocument();
    wcView.unmount();

    // 3. UEFA Euro page -> Qualification tab explains UEFA Round 1 -> Euro
    const euroView = render(
      <MemoryRouter initialEntries={['/competitions/competition:uefa-euro']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Qualification' }));
    expect(screen.getByText(/How teams qualify for UEFA European Championship/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View UEFA qualifiers/i })).toBeInTheDocument();
    euroView.unmount();
  });

  it('keeps UEFA Round 2 knockout bracket from Season 2 visible when viewing Season 3', () => {
    const ita = makeCountry({ id: 'country:ita', name: 'Italy', code: 'ITA', confederation: 'UEFA' });
    const por = makeCountry({ id: 'country:por', name: 'Portugal', code: 'POR', confederation: 'UEFA' });
    const ntIta = makeNt('country:ita', 8);
    const ntPor = makeNt('country:por', 6);

    const finalFix = makeFixture({
      id: 'fixture:2028-29:wcq-uefa:r2:final:1',
      seasonId: '2028-29',
      competitionId: 'competition:wcq-uefa',
      week: 14,
      round: 1,
      homeClubId: ntIta.id,
      awayClubId: ntPor.id,
      status: 'completed',
      homeScore: 1,
      awayScore: 2,
      matchId: 'match:uefa-r2-final',
      stage: 'final',
      leg: null,
      wcqRound: 2,
      isInternational: true,
    });
    const finalMatch = makeMatch({
      id: 'match:uefa-r2-final',
      fixtureId: finalFix.id,
      competitionId: 'competition:wcq-uefa',
      homeClubId: ntIta.id,
      awayClubId: ntPor.id,
      homeScore: 1,
      awayScore: 2,
    });

    const season2028 = makeSeason({
      id: '2028-29',
      year: 2028,
      fixtures: [finalFix],
      matches: { [finalMatch.id]: finalMatch },
    });
    const season2029 = makeSeason({
      id: '2029-30',
      year: 2029,
      fixtures: [],
      standings: {
        'competition:wcq-uefa': [
          makeStanding({ competitionId: 'competition:wcq-uefa', clubId: ntIta.id, group: 'A', played: 10, points: 20 }),
          makeStanding({ competitionId: 'competition:wcq-uefa', clubId: ntPor.id, group: 'A', played: 10, points: 22 }),
        ],
      },
    });

    useCareerStore.setState({
      career: makeGameState({
        countries: { [ita.id]: ita, [por.id]: por },
        competitions: Object.fromEntries(INTERNATIONAL_COMPETITIONS.map((c) => [c.id, c])),
        nationalTeams: { [ntIta.id]: ntIta, [ntPor.id]: ntPor },
        seasons: [season2028, season2029],
        currentSeasonId: season2029.id,
        internationalCycle: {
          targetWorldCupYear: 2030,
          worldCupHostId: null,
          worldCupHostIds: [],
          lastHostConfederationIndex: -1,
          qualifierStandings: {},
          qualifierGroups: {},
          qualifierStage: { 'competition:wcq-uefa': 'complete' },
          qualifierDirectQualified: { UEFA: [ntPor.id] },
          playoffParticipants: [],
          playoffWinners: [],
          completedTournaments: {},
        },
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={['/competitions/competition:wcq-uefa']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Knockout bracket')).toBeInTheDocument();
  });

  it('renders U-20 qualification pathways for 48-team FIFA U-20 World Cup, continental U-20 finals, and U-20 qualifiers', () => {
    const jpn = makeCountry({ id: 'country:jpn', name: 'Japan', code: 'JPN', confederation: 'AFC' });
    const nzl = makeCountry({ id: 'country:nzl', name: 'New Zealand', code: 'NZL', confederation: 'OFC' });
    const season = makeSeason({ id: '2026-27', year: 2026 });
    const ntJpnU20: NationalTeam = { ...makeNt('country:jpn', 15), id: 'nt:u20:country:jpn', tier: 'u20' };
    const ntNzlU20: NationalTeam = { ...makeNt('country:nzl', 95), id: 'nt:u20:country:nzl', tier: 'u20' };

    useCareerStore.setState({
      career: makeGameState({
        countries: { [jpn.id]: jpn, [nzl.id]: nzl },
        competitions: Object.fromEntries(INTERNATIONAL_COMPETITIONS.map((c) => [c.id, c])),
        nationalTeams: { [ntJpnU20.id]: ntJpnU20, [ntNzlU20.id]: ntNzlU20 },
        seasons: [season],
        currentSeasonId: season.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    // 1. 48-team FIFA U-20 World Cup pathway (no intercontinental play-offs, 11/10/9/8/7/3 slots)
    const u20WcView = render(
      <MemoryRouter initialEntries={['/competitions/competition:fifa-u20-world-cup']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Qualification' }));
    expect(screen.getByText(/Road to the FIFA U-20 World Cup.*48 Teams/i)).toBeInTheDocument();
    expect(screen.getByText(/no intercontinental play-offs/i)).toBeInTheDocument();
    expect(screen.getByText(/11 berths/i)).toBeInTheDocument();
    expect(screen.getByText(/10 berths/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open UEFA U-19/i })).toBeInTheDocument();
    u20WcView.unmount();

    // 2. Continental U-20 finals pathway (AFC U-20 Asian Cup -> links to AFC U-20 Qualifiers & U-20 WC)
    const afcView = render(
      <MemoryRouter initialEntries={['/competitions/competition:afc-u20-asian-cup']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Qualification' }));
    expect(screen.getByText(/How teams qualify for AFC U-20 Asian Cup/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View AFC U-20 qualifiers/i })).toBeInTheDocument();
    afcView.unmount();

    // 3. OFC U-19 Qualifiers pathway mentions weakest-team preliminary
    const ofcQView = render(
      <MemoryRouter initialEntries={['/competitions/competition:u20q-ofc']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Qualification' }));
    expect(screen.getByText(/OFC U-19 Championship Qualifiers → OFC U-19 Championship/i)).toBeInTheDocument();
    expect(screen.getByText(/weakest/i)).toBeInTheDocument();
    ofcQView.unmount();
  });
});
