import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { FORMATION_SLOTS } from '../../domain/constants';
import { useCareerStore } from '../../store/careerStore';
import { makeClub, makeCompetition, makeCountry, makeGameState, makePlayer, makeSeason } from '../../test/fixtures';
import { TeamOfTournamentPage } from './TeamOfTournamentPage';

const season = makeSeason({ id: 'season:2025-26', year: 2025 });
const country = makeCountry({ name: 'England', flagCode: 'gb-eng' });
const club = makeClub({ id: 'club:eng-arsenal', name: 'Arsenal', shortName: 'ARS', logo: '/assets/clubs/arsenal.png' });
const player = makePlayer({
  id: 'player:a', displayName: 'Alpha Star', position: 'GK',
  nationalityId: country.id, clubId: club.id,
});
const competition = makeCompetition({ id: 'competition:eng-premier-league', name: 'Premier League', type: 'league' });

const snapshots = {
  [season.id]: {
    [competition.id]: {
      seasonId: season.id,
      competitionId: competition.id,
      formation: '4-3-3' as const,
      players: [{ playerId: player.id, position: 'GK' as const, score: 8.4, detail: '8.40 avg rating · 0 goals · 0 assists', clubId: club.id }],
    },
  },
};

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({
      players: { [player.id]: player },
      countries: { [country.id]: country },
      clubs: { [club.id]: club },
      competitions: { [competition.id]: competition },
      seasons: [season],
      currentSeasonId: season.id,
      teamOfTournament: snapshots,
    }),
    status: 'ready',
    error: null,
    restoredFromBackup: false,
    init: async () => undefined,
  });
});

describe('TeamOfTournamentPage', () => {
  it('renders the XI with profile links', () => {
    render(<MemoryRouter><TeamOfTournamentPage /></MemoryRouter>);

    const pitch = screen.getByRole('region', { name: '4-3-3 formation pitch' });
    expect(screen.getByRole('heading', { name: 'Team of the Tournament' })).toBeInTheDocument();
    expect(within(pitch).getByRole('link', { name: 'Alpha Star' })).toHaveAttribute('href', '/players/player:a');
    expect(screen.getByRole('combobox', { name: 'Competition' })).toHaveValue('Premier League');
    expect(within(pitch).getByRole('img', { name: 'England' })).toHaveAttribute('src', 'https://flagcdn.com/w20/gb-eng.png');
    expect(within(pitch).getByRole('img', { name: 'Arsenal logo' })).toBeInTheDocument();
    expect(within(pitch).getByText('ARS')).toBeInTheDocument();
    expect(within(pitch).getByText('GK')).toBeInTheDocument();
    expect(within(pitch).getByLabelText('Rating 8.4')).toBeInTheDocument();
  });

  it('uses the historical club from the snapshot instead of the player current club', () => {
    const oldClub = makeClub({ id: 'club:old-team', name: 'Old Team', shortName: 'OLD', logo: '/assets/clubs/old.png' });
    const newClub = makeClub({ id: 'club:new-team', name: 'New Team', shortName: 'NEW', logo: '/assets/clubs/new.png' });
    const historicalSnapshots = structuredClone(snapshots);
    Object.assign(historicalSnapshots[season.id][competition.id].players[0], { clubId: oldClub.id });

    useCareerStore.setState({
      career: makeGameState({
        players: { [player.id]: { ...player, clubId: newClub.id } },
        countries: { [country.id]: country },
        clubs: { [oldClub.id]: oldClub, [newClub.id]: newClub },
        competitions: { [competition.id]: competition },
        seasons: [season],
        currentSeasonId: season.id,
        teamOfTournament: historicalSnapshots,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    render(<MemoryRouter><TeamOfTournamentPage /></MemoryRouter>);

    const pitch = screen.getByRole('region', { name: '4-3-3 formation pitch' });
    expect(within(pitch).getByRole('img', { name: 'Old Team logo' })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'New Team logo' })).not.toBeInTheDocument();
    expect(within(pitch).getByText('OLD')).toBeInTheDocument();
    expect(screen.queryByText('NEW')).not.toBeInTheDocument();
  });

  it('derives the season club from club history for snapshots without a clubId', () => {
    const oldClub = makeClub({ id: 'club:old-team', name: 'Old Team', shortName: 'OLD', logo: '/assets/clubs/old.png' });
    const newClub = makeClub({ id: 'club:new-team', name: 'New Team', shortName: 'NEW', logo: '/assets/clubs/new.png' });
    const travelledPlayer = {
      ...player,
      clubId: newClub.id,
      clubHistory: [{
        seasonId: season.id,
        clubId: oldClub.id,
        appearances: 24,
        goals: 0,
        assists: 0,
      }],
    };
    const legacySnapshots = structuredClone(snapshots);
    Reflect.deleteProperty(legacySnapshots[season.id][competition.id].players[0], 'clubId');

    useCareerStore.setState({
      career: makeGameState({
        players: { [player.id]: travelledPlayer },
        countries: { [country.id]: country },
        clubs: { [oldClub.id]: oldClub, [newClub.id]: newClub },
        competitions: { [competition.id]: competition },
        seasons: [season],
        currentSeasonId: season.id,
        teamOfTournament: legacySnapshots,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    render(<MemoryRouter><TeamOfTournamentPage /></MemoryRouter>);

    const pitch = screen.getByRole('region', { name: '4-3-3 formation pitch' });
    expect(within(pitch).getByRole('img', { name: 'Old Team logo' })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'New Team logo' })).not.toBeInTheDocument();
  });

  it('shows the empty state when no snapshots exist', () => {
    useCareerStore.setState({ career: makeGameState({ teamOfTournament: undefined }) });
    render(<MemoryRouter><TeamOfTournamentPage /></MemoryRouter>);
    expect(screen.getByText('No team of the tournament yet')).toBeInTheDocument();
  });

  it('preselects the season and competition from query params', () => {
    const otherCompetition = makeCompetition({ id: 'competition:eng-championship', name: 'Championship', type: 'league', tier: 2 });
    const otherSeason = makeSeason({ id: 'season:2024-25', year: 2024 });
    useCareerStore.setState({
      career: makeGameState({
        players: { [player.id]: player },
        competitions: { [competition.id]: competition, [otherCompetition.id]: otherCompetition },
        seasons: [season, otherSeason],
        currentSeasonId: season.id,
        teamOfTournament: {
          [season.id]: snapshots[season.id],
          [otherSeason.id]: {
            [otherCompetition.id]: {
              seasonId: otherSeason.id,
              competitionId: otherCompetition.id,
              formation: '4-4-2' as const,
              players: [{ playerId: player.id, position: 'ST' as const, score: 7.9, detail: '7.90 avg rating' }],
            },
          },
        },
      }),
    });
    render(
      <MemoryRouter initialEntries={[`/team-of-tournament?competitionId=${encodeURIComponent(otherCompetition.id)}&seasonId=${encodeURIComponent(otherSeason.id)}`]}>
        <TeamOfTournamentPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('combobox', { name: 'Season' })).toHaveValue('2024/25');
    expect(screen.getByRole('combobox', { name: 'Competition' })).toHaveValue('Championship');
    expect(screen.getByRole('heading', { name: '4-4-2 · Best XI' })).toBeInTheDocument();
  });

  it('lists an international U20 XI once, under Youth', async () => {
    const user = userEvent.setup();
    const u20 = makeCompetition({ id: 'competition:fifa-u20-world-cup', name: 'U20 World Cup', type: 'international_u20' });
    useCareerStore.setState({
      career: makeGameState({
        players: { [player.id]: player },
        competitions: { [competition.id]: competition, [u20.id]: u20 },
        seasons: [season],
        currentSeasonId: season.id,
        teamOfTournament: {
          [season.id]: {
            [competition.id]: snapshots[season.id][competition.id],
            [u20.id]: {
              seasonId: season.id,
              competitionId: u20.id,
              formation: '4-3-3',
              players: [{ playerId: player.id, position: 'ST' as const, score: 7, detail: '7.00 avg rating' }],
            },
          },
        },
      }),
    });

    render(<MemoryRouter><TeamOfTournamentPage /></MemoryRouter>);

    await user.click(screen.getByRole('combobox', { name: 'Competition' }));
    const options = screen.getAllByRole('option', { name: 'U20 World Cup' });
    expect(options).toHaveLength(1);
    expect(options[0].closest('[role="group"]')).toHaveAttribute('aria-label', 'Youth');
  });

  it('filters seasons and competitions by typing and selecting from suggestions', async () => {
    const user = userEvent.setup();
    const italy = makeCountry({ id: 'country:ita', name: 'Italy', flagCode: 'it' });
    const serieA = makeCompetition({
      id: 'competition:ita-serie-a',
      name: 'Serie A',
      shortName: 'SA',
      countryId: italy.id,
      type: 'league',
    });
    const olderSeason = makeSeason({ id: 'season:2024-25', year: 2024 });

    useCareerStore.setState({
      career: makeGameState({
        players: { [player.id]: player },
        countries: { [country.id]: country, [italy.id]: italy },
        clubs: { [club.id]: club },
        competitions: { [competition.id]: competition, [serieA.id]: serieA },
        seasons: [season, olderSeason],
        currentSeasonId: season.id,
        teamOfTournament: {
          [season.id]: {
            [competition.id]: snapshots[season.id][competition.id],
            [serieA.id]: {
              seasonId: season.id,
              competitionId: serieA.id,
              formation: '3-5-2',
              players: [{ playerId: player.id, position: 'GK', score: 8.1, detail: '8.10 avg rating', clubId: club.id }],
            },
          },
          [olderSeason.id]: {
            [competition.id]: {
              seasonId: olderSeason.id,
              competitionId: competition.id,
              formation: '4-4-2',
              players: [{ playerId: player.id, position: 'GK', score: 7.7, detail: '7.70 avg rating', clubId: club.id }],
            },
          },
        },
      }),
    });

    render(<MemoryRouter><TeamOfTournamentPage /></MemoryRouter>);

    const compInput = screen.getByRole('combobox', { name: 'Competition' });
    await user.click(compInput);
    await user.type(compInput, 'Italy');

    expect(screen.queryByRole('option', { name: /Premier League/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: /Serie A/ }));
    expect(screen.getByRole('heading', { name: '3-5-2 · Best XI' })).toBeInTheDocument();

    const seasonInput = screen.getByRole('combobox', { name: 'Season' });
    await user.click(seasonInput);
    await user.type(seasonInput, '2024');
    await user.click(screen.getByRole('option', { name: '2024/25' }));
    expect(screen.getByRole('heading', { name: '4-4-2 · Best XI' })).toBeInTheDocument();
  });

  it('shows the empty state for a snapshot with no eligible players', () => {
    useCareerStore.setState({
      career: makeGameState({
        players: { [player.id]: player },
        competitions: { [competition.id]: competition },
        seasons: [season],
        currentSeasonId: season.id,
        teamOfTournament: {
          [season.id]: {
            [competition.id]: { ...snapshots[season.id][competition.id], players: [] },
          },
        },
      }),
    });

    render(<MemoryRouter><TeamOfTournamentPage /></MemoryRouter>);

    expect(screen.getByText('No XI for this competition')).toBeInTheDocument();
    expect(screen.queryByText('4-3-3 · Best XI')).not.toBeInTheDocument();
  });

  it('links back to the originating competition', () => {
    render(
      <MemoryRouter initialEntries={['/team-of-tournament?competitionId=competition:eng-premier-league&seasonId=season:2025-26']}>
        <TeamOfTournamentPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: 'Back to Premier League' })).toHaveAttribute(
      'href',
      '/competitions/competition:eng-premier-league',
    );
  });

  it('renders a full 11-player XI on the formation pitch and adapts when switching formations', () => {
    const clubB = makeClub({ id: 'club:eng-city', name: 'Manchester City', shortName: 'MCI' });
    const otherCompetition = makeCompetition({ id: 'competition:ita-serie-a', name: 'Serie A', type: 'league' });
    const roster433 = FORMATION_SLOTS['4-3-3'].map((position, index) =>
      makePlayer({
        id: `player:p${index}`,
        displayName: `Star ${index + 1}`,
        position,
        nationalityId: country.id,
        clubId: index % 2 === 0 ? club.id : clubB.id,
      }),
    );
    const roster352 = FORMATION_SLOTS['3-5-2'].map((position, index) =>
      makePlayer({
        id: `player:q${index}`,
        displayName: `Tactical ${index + 1}`,
        position,
        nationalityId: country.id,
        clubId: clubB.id,
      }),
    );

    useCareerStore.setState({
      career: makeGameState({
        players: Object.fromEntries([...roster433, ...roster352].map((p) => [p.id, p])),
        countries: { [country.id]: country },
        clubs: { [club.id]: club, [clubB.id]: clubB },
        competitions: { [competition.id]: competition, [otherCompetition.id]: otherCompetition },
        seasons: [season],
        currentSeasonId: season.id,
        teamOfTournament: {
          [season.id]: {
            [competition.id]: {
              seasonId: season.id,
              competitionId: competition.id,
              formation: '4-3-3',
              players: roster433.map((p, index) => ({
                playerId: p.id,
                position: FORMATION_SLOTS['4-3-3'][index],
                score: index === 9 ? 9.1 : 7.8,
                detail: `${index === 9 ? '9.10' : '7.80'} avg rating · ${index === 9 ? 18 : 1} goals · ${index === 8 ? 11 : 0} assists`,
                clubId: p.clubId ?? undefined,
              })),
            },
            [otherCompetition.id]: {
              seasonId: season.id,
              competitionId: otherCompetition.id,
              formation: '3-5-2',
              players: roster352.map((p, index) => ({
                playerId: p.id,
                position: FORMATION_SLOTS['3-5-2'][index],
                score: 8.2,
                detail: '8.20 avg rating · 4 goals · 3 assists',
                clubId: clubB.id,
              })),
            },
          },
        },
      }),
    });

    render(<MemoryRouter><TeamOfTournamentPage /></MemoryRouter>);

    const pitch433 = screen.getByRole('region', { name: '4-3-3 formation pitch' });
    expect(pitch433).toHaveAttribute('data-formation', '4-3-3');
    expect(within(pitch433).getAllByRole('listitem')).toHaveLength(11);
    expect(screen.getByText('Best rated')).toBeInTheDocument();
    expect(screen.getByText('9.10')).toBeInTheDocument();

    fireEvent.focus(screen.getByRole('link', { name: 'Star 9' }));
    expect(screen.getByText('Left Winger · Arsenal')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('combobox', { name: 'Competition' }), {
      target: { value: otherCompetition.id },
    });

    const pitch352 = screen.getByRole('region', { name: '3-5-2 formation pitch' });
    expect(pitch352).toHaveAttribute('data-formation', '3-5-2');
    expect(within(pitch352).getAllByRole('listitem')).toHaveLength(11);

    fireEvent.click(screen.getByRole('button', { name: 'List' }));
    expect(screen.queryByRole('region', { name: '3-5-2 formation pitch' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Tactical 1' }).length).toBeGreaterThanOrEqual(1);
  });

  it('displays Tournament awards strip (Best Player, Best Goalkeeper, Best Young Player) synced with MVP', () => {
    const keeper = makePlayer({ id: 'player:gk', displayName: 'Goal Keeper', position: 'GK', nationalityId: country.id, clubId: club.id });
    const mvp = makePlayer({ id: 'player:mvp', displayName: 'League MVP', position: 'ST', nationalityId: country.id, clubId: club.id });
    const young = makePlayer({ id: 'player:young', displayName: 'Young Gem', position: 'AM', nationalityId: country.id, clubId: club.id, birthDate: '2005-02-10' });

    useCareerStore.setState({
      career: makeGameState({
        players: { [keeper.id]: keeper, [mvp.id]: mvp, [young.id]: young },
        countries: { [country.id]: country },
        clubs: { [club.id]: club },
        competitions: { [competition.id]: competition },
        seasons: [season],
        currentSeasonId: season.id,
        teamOfTournament: {
          [season.id]: {
            [competition.id]: {
              seasonId: season.id,
              competitionId: competition.id,
              formation: '4-3-3',
              players: [
                { playerId: keeper.id, position: 'GK', score: 8.0, detail: '8.00 avg rating · 0 goals · 0 assists', clubId: club.id },
                { playerId: mvp.id, position: 'ST', score: 8.8, detail: '8.80 avg rating · 25 goals · 6 assists', clubId: club.id },
              ],
              awards: {
                bestPlayer: { playerId: mvp.id, position: 'ST', score: 8.8, detail: '8.80 avg rating · 25 goals · 6 assists', clubId: club.id },
                bestGoalkeeper: { playerId: keeper.id, position: 'GK', score: 8.0, detail: '8.00 avg rating · 0 goals · 0 assists', clubId: club.id },
                bestYoungPlayer: { playerId: young.id, position: 'AM', score: 7.9, detail: '7.90 avg rating · 8 goals · 9 assists', clubId: club.id },
              },
            },
          },
        },
      }),
    });

    render(<MemoryRouter><TeamOfTournamentPage /></MemoryRouter>);

    const awardsRegion = screen.getByRole('region', { name: 'Tournament awards' });
    expect(within(awardsRegion).getByText('Best Player')).toBeInTheDocument();
    expect(within(awardsRegion).getByText('Best Goalkeeper')).toBeInTheDocument();
    expect(within(awardsRegion).getByText('Best Young Player')).toBeInTheDocument();
    expect(within(awardsRegion).getByRole('link', { name: 'League MVP' })).toBeInTheDocument();
    expect(within(awardsRegion).getByRole('link', { name: 'Goal Keeper' })).toBeInTheDocument();
    expect(within(awardsRegion).getByRole('link', { name: 'Young Gem' })).toBeInTheDocument();
  });
});
