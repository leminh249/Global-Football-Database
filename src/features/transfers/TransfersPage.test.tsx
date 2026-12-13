import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  makeClub, makeCompetition, makeGameState, makePlayer, makeSeason, makeStaff,
} from '../../test/fixtures';
import { useCareerStore } from '../../store/careerStore';
import { TransfersPage } from './TransfersPage';

const competition = makeCompetition({
  id: 'competition:mini', name: 'Mini League', shortName: 'Mini',
  teamCount: 2, tier: 1, type: 'league',
});
const from = makeClub({ id: 'club:a', name: 'Alpha', competitionId: competition.id });
const to = makeClub({ id: 'club:b', name: 'Beta', competitionId: competition.id });
const player = makePlayer({ id: 'player:a', clubId: to.id, displayName: 'Moved Player' });
const transfer = {
  id: 'transfer:1', seasonId: 'season:2025-26', type: 'player' as const,
  window: 'midseason' as const, week: 18, playerId: player.id,
  fromClubId: from.id, toClubId: to.id, fee: 5_000_000, salary: 100_000,
};
const season = makeSeason({
  id: 'season:2025-26', year: 2025, currentWeek: 18,
  competitionClubs: { [competition.id]: [from.id, to.id] }, transfers: [transfer],
});

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({
      competitions: { [competition.id]: competition },
      clubs: { [from.id]: from, [to.id]: to },
      players: { [player.id]: player }, seasons: [season], currentSeasonId: season.id,
    }),
    status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
  });
});

describe('TransfersPage', () => {
  it('shows summer loans before winter loans across pagination after rollover', () => {
    const winterLoans = Array.from({ length: 101 }, (_, index) => ({
      ...transfer, id: `transfer:winter-${index}`, type: 'loan' as const,
      loanUntilSeason: 2025, fee: 0,
    }));
    const summerLoan = {
      ...transfer, id: 'transfer:summer', type: 'loan' as const,
      window: 'offseason' as const, week: 2, loanUntilSeason: 2027, fee: 0,
    };
    const laterSummerLoan = { ...summerLoan, id: 'transfer:summer-later', week: 7, loanUntilSeason: 2026 };
    const nextSeason = makeSeason({ id: 'season:2026-27', year: 2026 });
    useCareerStore.setState((state) => ({ career: {
      ...state.career!, currentSeasonId: nextSeason.id,
      seasons: [makeSeason({ ...season, transfers: [...winterLoans, summerLoan, laterSummerLoan] }), nextSeason],
    } }));

    render(<MemoryRouter><TransfersPage /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'loan' } });
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(within(rows[1]).getAllByRole('cell')[8]).toHaveTextContent('2026/27');
    expect(within(rows[2]).getAllByRole('cell')[8]).toHaveTextContent('2027/28');
    expect(within(rows[3]).getAllByRole('cell')[8]).toHaveTextContent('2025/26');
  });

  it('lists transfers with club names and the window status', () => {
    render(<MemoryRouter><TransfersPage /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Transfers' })).toBeInTheDocument();
    expect(screen.getByText(/mid-season window open/i)).toBeInTheDocument();
    expect(screen.getByText('Moved Player')).toBeInTheDocument();
    expect(screen.getAllByText('Alpha').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Beta').length).toBeGreaterThan(0);
    expect(screen.getAllByText('€5.0m').length).toBeGreaterThan(0);
  });

  it('filters transfers by window and club', () => {
    render(<MemoryRouter><TransfersPage /></MemoryRouter>);

    fireEvent.change(screen.getByLabelText('Window'), { target: { value: 'offseason' } });
    expect(screen.getByText('No transfers match these filters.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Window'), { target: { value: 'all' } });
    fireEvent.change(screen.getByLabelText('Club'), { target: { value: from.id } });
    expect(screen.getByText('Moved Player')).toBeInTheDocument();
  });

  it('filters loan transfers and shows the loan-until season', () => {
    const loanPlayer = makePlayer({ id: 'player:loan', clubId: to.id, displayName: 'Loaned Player' });
    const loanTransfer = {
      ...transfer,
      id: 'transfer:loan',
      type: 'loan' as const,
      playerId: loanPlayer.id,
      loanUntilSeason: 2026,
      fee: 0,
    };
    const loanSeason = makeSeason({
      ...season,
      transfers: [loanTransfer],
    });
    useCareerStore.setState({
      career: makeGameState({
        competitions: { [competition.id]: competition },
        clubs: { [from.id]: from, [to.id]: to },
        players: { [loanPlayer.id]: loanPlayer },
        seasons: [loanSeason],
        currentSeasonId: loanSeason.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    render(<MemoryRouter><TransfersPage /></MemoryRouter>);
    expect(screen.getByText('Loaned Player')).toBeInTheDocument();
    expect(screen.getByText('2026/27')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'player' } });
    expect(screen.getByText('No transfers match these filters.')).toBeInTheDocument();
  });

  it('shows a national team as the origin of a staff transfer', () => {
    const staff = makeStaff({
      id: 'staff:nt-coach', role: 'head_coach', clubId: to.id,
      displayName: 'National Coach', nationalityId: 'country:eng',
    });
    const ntTransfer = {
      ...transfer, id: 'transfer:nt', type: 'staff' as const, playerId: undefined,
      staffId: staff.id, fromNationalTeamId: 'nt:senior:country:eng',
      fromClubId: null, toClubId: to.id,
    };
    const ntSeason = makeSeason({
      id: 'season:2025-26', year: 2025, currentWeek: 18,
      competitionClubs: { [competition.id]: [from.id, to.id] }, transfers: [ntTransfer],
    });
    useCareerStore.setState((s) => ({
      career: {
        ...s.career!,
        staff: { [staff.id]: staff },
        nationalTeams: {
          'nt:senior:country:eng': {
            id: 'nt:senior:country:eng', countryId: 'country:eng', tier: 'senior', active: true,
            fifaPoints: 1500, fifaRank: 20, previousFifaRank: 20, strengthTier: 'strong',
            headCoachId: staff.id, assistantCoachId: null, squadPlayerIds: [], form: [], honors: [],
          },
        },
        seasons: [ntSeason], currentSeasonId: ntSeason.id,
      },
    }));
    render(<MemoryRouter><TransfersPage /></MemoryRouter>);
    expect(screen.getByText('National Coach')).toBeInTheDocument();
    expect(screen.getByText('England').closest('a')).toHaveAttribute(
      'href', '/national-teams/nt:senior:country:eng',
    );
  });

  it('shows featured transfers: high fees to prominent clubs only, biggest first', () => {
    const bigClub = makeClub({ id: 'club:big', name: 'Big Club', competitionId: competition.id, reputation: 90 });
    const smallClub = makeClub({ id: 'club:small', name: 'Small Club', competitionId: competition.id, reputation: 60 });
    const seller = makeClub({ id: 'club:seller', name: 'Seller FC', competitionId: competition.id, reputation: 70 });
    const star = makePlayer({ id: 'player:star', clubId: bigClub.id, displayName: 'Star Signing' });
    const bigSigning = makePlayer({ id: 'player:big-signing', clubId: bigClub.id, displayName: 'Big Signing' });
    const smallStar = makePlayer({ id: 'player:small-star', clubId: smallClub.id, displayName: 'Small Club Star' });
    const cheap = makePlayer({ id: 'player:cheap', clubId: bigClub.id, displayName: 'Cheap Signing' });
    const loaned = makePlayer({ id: 'player:loaned', clubId: bigClub.id, displayName: 'Loaned Star' });
    const coach = makeStaff({ id: 'staff:star', role: 'head_coach', clubId: bigClub.id, displayName: 'Star Coach' });
    const base = { seasonId: 'season:2025-26', window: 'offseason' as const, week: 2, salary: 100_000 };
    const featuredSeason = makeSeason({
      id: 'season:2025-26', year: 2025, currentWeek: 18,
      competitionClubs: { [competition.id]: [seller.id, bigClub.id, smallClub.id] },
      transfers: [
        { ...base, id: 'transfer:star', type: 'player' as const, playerId: star.id, fromClubId: seller.id, toClubId: bigClub.id, fee: 80_000_000 },
        { ...base, id: 'transfer:big-signing', type: 'player' as const, playerId: bigSigning.id, fromClubId: seller.id, toClubId: bigClub.id, fee: 25_000_000 },
        { ...base, id: 'transfer:small-star', type: 'player' as const, playerId: smallStar.id, fromClubId: seller.id, toClubId: smallClub.id, fee: 90_000_000 },
        { ...base, id: 'transfer:cheap', type: 'player' as const, playerId: cheap.id, fromClubId: seller.id, toClubId: bigClub.id, fee: 5_000_000 },
        { ...base, id: 'transfer:loaned', type: 'loan' as const, playerId: loaned.id, fromClubId: seller.id, toClubId: bigClub.id, fee: 0, loanUntilSeason: 2026 },
        { ...base, id: 'transfer:coach', type: 'staff' as const, playerId: undefined, staffId: coach.id, fromClubId: seller.id, toClubId: bigClub.id, fee: 30_000_000 },
      ],
    });
    useCareerStore.setState({
      career: makeGameState({
        competitions: { [competition.id]: competition },
        clubs: { [seller.id]: seller, [bigClub.id]: bigClub, [smallClub.id]: smallClub },
        players: Object.fromEntries([star, bigSigning, smallStar, cheap, loaned].map((p) => [p.id, p])),
        staff: { [coach.id]: coach },
        seasons: [featuredSeason], currentSeasonId: featuredSeason.id,
      }),
      status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
    });

    render(<MemoryRouter><TransfersPage /></MemoryRouter>);

    expect(screen.getByText('Featured transfers')).toBeInTheDocument();
    const featuredTable = screen.getByRole('table', { name: /featured transfers/i });
    const featuredRows = within(featuredTable).getAllByRole('row');
    // Only the two high-fee moves to the prominent club, biggest fee first.
    expect(featuredRows).toHaveLength(3); // header + 2
    expect(within(featuredRows[1]).getByText('Star Signing')).toBeInTheDocument();
    expect(within(featuredRows[2]).getByText('Big Signing')).toBeInTheDocument();
    expect(within(featuredTable).queryByText('Small Club Star')).not.toBeInTheDocument();
    expect(within(featuredTable).queryByText('Cheap Signing')).not.toBeInTheDocument();
    expect(within(featuredTable).queryByText('Loaned Star')).not.toBeInTheDocument();
    expect(within(featuredTable).queryByText('Star Coach')).not.toBeInTheDocument();
    // The full list below still contains every transfer.
    expect(screen.getAllByText('Small Club Star').length).toBeGreaterThan(0);
  });
});
