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

    // 1. AFC WCQ page -> Qualification tab shows Round 1 Prelim, Round 2 Groups, Round 3 Final Groups, Asian Cup
    const { unmount } = render(
      <MemoryRouter initialEntries={['/competitions/competition:wcq-afc']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Qualification' }));
    expect(screen.getByText(/Road to World Cup 2030 · AFC/i)).toBeInTheDocument();
    expect(screen.getByText(/Round 1 · Preliminary/i)).toBeInTheDocument();
    expect(screen.getByText(/Round 2 · Group Stage/i)).toBeInTheDocument();
    expect(screen.getByText(/Round 3 · Final Groups/i)).toBeInTheDocument();
    expect(screen.queryByText(/Top 24 from Round 1 qualify for Asian Cup/i)).not.toBeInTheDocument();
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

    // 3. UEFA Euro page -> Qualification tab explains UEFA Nations League -> Euro
    const euroView = render(
      <MemoryRouter initialEntries={['/competitions/competition:uefa-euro']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Qualification' }));
    expect(screen.getByText(/How teams qualify for UEFA European Championship/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View UEFA Nations League/i })).toBeInTheDocument();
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

  it('shows the Round 1 Group Leaders comparison table with Qualified vs Play-off badges and keeps Copa America copy accurate', () => {
    const jpn = makeCountry({ id: 'country:jpn', name: 'Japan', code: 'JPN', confederation: 'AFC' });
    const kor = makeCountry({ id: 'country:kor', name: 'South Korea', code: 'KOR', confederation: 'AFC' });
    const irn = makeCountry({ id: 'country:irn', name: 'Iran', code: 'IRN', confederation: 'AFC' });
    const aus = makeCountry({ id: 'country:aus', name: 'Australia', code: 'AUS', confederation: 'AFC' });
    const ksa = makeCountry({ id: 'country:ksa', name: 'Saudi Arabia', code: 'KSA', confederation: 'AFC' });
    const vie = makeCountry({ id: 'country:vie', name: 'Vietnam', code: 'VIE', confederation: 'AFC' });
    const fra = makeCountry({ id: 'country:fra', name: 'France', code: 'FRA', confederation: 'UEFA' });
    const allCountries = [jpn, kor, irn, aus, ksa, vie, fra];
    const nationalTeams = Object.fromEntries(allCountries.map((c, idx) => {
      const nt = makeNt(c.id, idx + 1);
      return [nt.id, nt];
    }));
    const afcIds = allCountries.slice(0, 6).map((c) => `nt:senior:${c.id}`);
    const groups: Record<string, string[]> = {
      A: [afcIds[0]], B: [afcIds[1]], C: [afcIds[2]], D: [afcIds[3]], E: [afcIds[4]], F: [afcIds[5]],
    };
    const standings = afcIds.map((id, idx) => makeStanding({
      competitionId: 'competition:wcq-afc',
      clubId: id,
      group: String.fromCharCode(65 + idx),
      played: 2,
      points: 6 - idx,
      goalsFor: 6 - idx,
      goalsAgainst: 1,
    }));
    const season = makeSeason({
      id: '2025-26',
      year: 2025,
      standings: { 'competition:wcq-afc': standings },
    });

    useCareerStore.setState({
      career: makeGameState({
        countries: Object.fromEntries(allCountries.map((c) => [c.id, c])),
        competitions: Object.fromEntries(INTERNATIONAL_COMPETITIONS.map((c) => [c.id, c])),
        nationalTeams,
        seasons: [season],
        currentSeasonId: season.id,
        internationalCycle: {
          targetWorldCupYear: 2026,
          worldCupHostId: `nt:senior:${fra.id}`,
          worldCupHostIds: [`nt:senior:${fra.id}`],
          lastHostConfederationIndex: 0,
          qualifierStandings: { 'competition:wcq-afc': standings },
          qualifierGroups: { 'competition:wcq-afc': groups },
          qualifierRound1Groups: { 'competition:wcq-afc': groups },
          qualifierRound1Standings: { 'competition:wcq-afc': standings },
          qualifierStage: { 'competition:wcq-afc': 'round1' },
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

    const afcView = render(
      <MemoryRouter initialEntries={['/competitions/competition:wcq-afc']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    // 5th-placed group winner (Saudi Arabia) must show Play-off badge in the comparison table
    const comparisonTable = screen.getByRole('table', { name: /group winners/i });
    expect(comparisonTable).toHaveTextContent('Qualified');
    expect(comparisonTable).toHaveTextContent('Play-off');
    afcView.unmount();

    // Copa America Qualification tab must describe 10 CONMEBOL teams only (no stale 16-team guest copy)
    const copaView = render(
      <MemoryRouter initialEntries={['/competitions/competition:conmebol-copa-america']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Qualification' }));
    expect(screen.queryByText(/16 teams/i)).not.toBeInTheDocument();
    expect(screen.getByText(/2 groups of 5/i)).toBeInTheDocument();
    copaView.unmount();
  });

  it('does not bleed active 2030 cycle Round 2 standings onto a historical 2025-26 WCQ season', () => {
    const jpn = makeCountry({ id: 'country:jpn', name: 'Japan', code: 'JPN', confederation: 'AFC' });
    const vie = makeCountry({ id: 'country:vie', name: 'Vietnam', code: 'VIE', confederation: 'AFC' });
    const ntJpn = makeNt('country:jpn', 15);
    const ntVie = makeNt('country:vie', 95);
    const oldSeason = makeSeason({
      id: '2025-26',
      year: 2025,
      standings: {
        'competition:wcq-afc': [
          makeStanding({ competitionId: 'competition:wcq-afc', clubId: ntVie.id, group: 'A', played: 6, points: 15 }),
        ],
      },
    });
    const activeSeason = makeSeason({
      id: '2028-29',
      year: 2028,
      standings: {
        'competition:wcq-afc': [
          makeStanding({ competitionId: 'competition:wcq-afc', clubId: ntJpn.id, group: 'A', played: 4, points: 12 }),
        ],
      },
    });

    useCareerStore.setState({
      career: makeGameState({
        countries: { [jpn.id]: jpn, [vie.id]: vie },
        competitions: Object.fromEntries(INTERNATIONAL_COMPETITIONS.map((c) => [c.id, c])),
        nationalTeams: { [ntJpn.id]: ntJpn, [ntVie.id]: ntVie },
        seasons: [oldSeason, activeSeason],
        currentSeasonId: activeSeason.id,
        internationalCycle: {
          targetWorldCupYear: 2030,
          worldCupHostId: null,
          worldCupHostIds: [],
          lastHostConfederationIndex: -1,
          qualifierStandings: {},
          qualifierGroups: {},
          qualifierStage: { 'competition:wcq-afc': 'round2' },
          qualifierRound2Groups: { 'competition:wcq-afc': { A: [ntJpn.id] } },
          qualifierRound2Standings: {
            'competition:wcq-afc': [
              makeStanding({ competitionId: 'competition:wcq-afc', clubId: ntJpn.id, group: 'A', played: 4, points: 12 }),
            ],
          },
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
      <MemoryRouter initialEntries={['/competitions/competition:wcq-afc?season=2025-26']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('Vietnam')).toBeInTheDocument();
    expect(screen.queryByText('Japan')).not.toBeInTheDocument();
  });

  it('describes 2022 multi-round preliminary and Top-5 bye pathways for AFC, CAF, CONCACAF, and OFC in full cycles', () => {
    const fra = makeCountry({ id: 'country:fra', name: 'France', code: 'FRA', confederation: 'UEFA' });
    const ntFra = makeNt('country:fra', 2);
    const season2027 = makeSeason({ id: '2027-28', year: 2027 });
    useCareerStore.setState({
      career: makeGameState({
        countries: { [fra.id]: fra },
        competitions: Object.fromEntries(INTERNATIONAL_COMPETITIONS.map((c) => [c.id, c])),
        nationalTeams: { [ntFra.id]: ntFra },
        seasons: [season2027],
        currentSeasonId: season2027.id,
        internationalCycle: {
          targetWorldCupYear: 2030,
          worldCupHostId: ntFra.id,
          worldCupHostIds: [ntFra.id],
          lastHostConfederationIndex: 0,
          qualifierStandings: {},
          qualifierGroups: {},
          qualifierStage: {
            'competition:wcq-afc': 'preliminary',
            'competition:wcq-caf': 'preliminary',
            'competition:wcq-concacaf': 'round1',
            'competition:wcq-ofc': 'preliminary',
          },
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

    const afcView = render(
      <MemoryRouter initialEntries={['/competitions/competition:wcq-afc']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Qualification' }));
    expect(screen.getByText(/Round 1 · Preliminary/i)).toBeInTheDocument();
    expect(screen.getByText(/Round 2 · Group Stage/i)).toBeInTheDocument();
    expect(screen.getByText(/Round 3 · Final Groups/i)).toBeInTheDocument();
    afcView.unmount();

    const cafView = render(
      <MemoryRouter initialEntries={['/competitions/competition:wcq-caf']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Qualification' }));
    expect(screen.getByText(/Round 1 · Preliminary/i)).toBeInTheDocument();
    expect(screen.getByText(/10 groups of 4/i)).toBeInTheDocument();
    expect(screen.getByText(/Round 3 · Play-off Ties/i)).toBeInTheDocument();
    cafView.unmount();

    const concView = render(
      <MemoryRouter initialEntries={['/competitions/competition:wcq-concacaf']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Qualification' }));
    expect(screen.getByText(/Round 2 · Play-off Ties/i)).toBeInTheDocument();
    expect(screen.getByText(/Round 3 · Final Octagonal/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Top 5/i).length).toBeGreaterThanOrEqual(1);
    concView.unmount();

    const ofcView = render(
      <MemoryRouter initialEntries={['/competitions/competition:wcq-ofc']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Qualification' }));
    expect(screen.getByText(/Round 1 · Preliminary/i)).toBeInTheDocument();
    expect(screen.getByText(/2 groups of 4/i)).toBeInTheDocument();
    ofcView.unmount();
  });

  it('links Continental Cups to Nations League, gives Nations League a Qualification tab, removes continental card from WCQ, and shows inaugural 2022/23 U-20 WCQ pathway', () => {
    const fra = makeCountry({ id: 'country:fra', name: 'France', code: 'FRA', confederation: 'UEFA' });
    const ntFra = makeNt('country:fra', 2);
    const season2022 = makeSeason({ id: 'season:2022-23', year: 2022 });
    const season2023 = makeSeason({ id: 'season:2023-24', year: 2023 });
    useCareerStore.setState({
      career: makeGameState({
        countries: { [fra.id]: fra },
        competitions: Object.fromEntries(INTERNATIONAL_COMPETITIONS.map((c) => [c.id, c])),
        nationalTeams: { [ntFra.id]: ntFra },
        seasons: [season2022, season2023],
        currentSeasonId: season2023.id,
        internationalCycle: {
          targetWorldCupYear: 2026,
          worldCupHostId: ntFra.id,
          worldCupHostIds: [ntFra.id],
          lastHostConfederationIndex: 0,
          qualifierStandings: {},
          qualifierGroups: {},
          qualifierStage: { 'competition:wcq-uefa': 'round1' },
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

    // 1. Euro pathway links to UEFA Nations League (not WCQ)
    const euroView = render(
      <MemoryRouter initialEntries={['/competitions/competition:uefa-euro']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Qualification' }));
    expect(screen.getAllByText(/UEFA Nations League/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('link', { name: /View UEFA Nations League/i })).toHaveAttribute(
      'href',
      '/competitions/competition:uefa-nations-league',
    );
    euroView.unmount();

    // 2. Nations League has a Qualification tab linking to Euro
    const nlView = render(
      <MemoryRouter initialEntries={['/competitions/competition:uefa-nations-league']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Qualification' }));
    expect(screen.getByRole('link', { name: /Open UEFA European Championship|Open Euro/i })).toHaveAttribute(
      'href',
      '/competitions/competition:uefa-euro',
    );
    nlView.unmount();

    // 3. WCQ 2026 in a 2022/23-start world is NOT compressed and has no Continental Qualification card
    const wcqView = render(
      <MemoryRouter initialEntries={['/competitions/competition:wcq-uefa']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Qualification' }));
    expect(screen.queryByText(/Compressed 2025\/26 cycle/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Continental Qualification/i)).not.toBeInTheDocument();
    wcqView.unmount();

    // 4. Inaugural 2022/23 U-20 Qualifier points directly to 48-team FIFA U-20 World Cup 2023
    const u20qView = render(
      <MemoryRouter initialEntries={['/competitions/competition:u20q-uefa?season=season:2022-23']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Qualification' }));
    expect(screen.getAllByText(/FIFA U-20 World Cup 2023/i).length).toBeGreaterThanOrEqual(1);
    u20qView.unmount();

    // 5. FIFA U-20 World Cup in inaugural 2022/23 links confederations to U-20 Qualifiers (not continental U-20 finals)
    const u20WcView = render(
      <MemoryRouter initialEntries={['/competitions/competition:fifa-u20-world-cup?season=season:2022-23']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Qualification' }));
    expect(screen.getByRole('link', { name: /Open UEFA U-19 Championship Qualifiers|Open UEFA U-20 Qualifiers/i })).toHaveAttribute(
      'href',
      '/competitions/competition:u20q-uefa',
    );
    u20WcView.unmount();

    // 6. WCQ AFC pathway & subtitle have zero continental-cup qualification copy
    const wcqAfcView = render(
      <MemoryRouter initialEntries={['/competitions/competition:wcq-afc']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.queryByText(/World Cup & Continental qualification/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Qualification' }));
    expect(screen.queryByText(/AFC Asian Cup/i)).not.toBeInTheDocument();
    wcqAfcView.unmount();

    // 7. Non-qualifying 2024/25 UEFA Nations League edition explains promotion/relegation & next qualifying edition (2026/27)
    const season2024 = makeSeason({ id: 'season:2024-25', year: 2024 });
    useCareerStore.setState({
      career: {
        ...useCareerStore.getState().career!,
        seasons: [season2022, season2023, season2024],
        currentSeasonId: season2024.id,
      },
    });
    const nl2024View = render(
      <MemoryRouter initialEntries={['/competitions/competition:uefa-nations-league?season=season:2024-25']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Qualification' }));
    expect(
      screen.getByText(/ahead of the 2026\/27 qualifying edition for UEFA European Championship/i),
    ).toBeInTheDocument();
    nl2024View.unmount();
  });
});
