import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  makeClub, makeCompetition, makeGameState, makeMatch, makePlayer, makeReferee,
  makeSeason, makeStaff,
} from '../../test/fixtures';
import { useCareerStore } from '../../store/careerStore';
import { MatchPage } from './MatchPage';

const competition = makeCompetition({
  id: 'competition:mini', name: 'Mini League', shortName: 'Mini',
  teamCount: 2, tier: 1, type: 'league',
});
const home = makeClub({ id: 'club:a', name: 'Alpha', competitionId: competition.id });
const away = makeClub({ id: 'club:b', name: 'Beta', competitionId: competition.id });
const homePlayers = ['GK', 'ST', 'CM'].map((position, index) => makePlayer({
  id: `player:h${index}`, clubId: home.id, position: position as never,
  displayName: `Home ${index}`, firstName: 'Home', lastName: String(index),
}));
const awayPlayers = ['GK', 'ST', 'CM'].map((position, index) => makePlayer({
  id: `player:a${index}`, clubId: away.id, position: position as never,
  displayName: `Away ${index}`, firstName: 'Away', lastName: String(index),
}));
const players = Object.fromEntries(
  [...homePlayers, ...awayPlayers].map((player) => [player.id, player]),
);
const referee = makeReferee({ id: 'referee:1', displayName: 'Ref One' });
const homeCoach = makeStaff({
  id: 'staff:h', clubId: home.id, role: 'head_coach', displayName: 'Coach Home',
});
const awayCoach = makeStaff({
  id: 'staff:a', clubId: away.id, role: 'head_coach', displayName: 'Coach Away',
});
const match = makeMatch({
  id: 'match:1', fixtureId: 'fixture:1', competitionId: competition.id, week: 1,
  date: '2025-08-09',
  homeClubId: home.id, awayClubId: away.id, homeScore: 2, awayScore: 1,
  homeLineup: {
    formation: '4-3-3', starters: homePlayers.map((player) => player.id),
    bench: [], captainId: homePlayers[1].id,
  },
  awayLineup: {
    formation: '4-4-2', starters: awayPlayers.map((player) => player.id),
    bench: [], captainId: awayPlayers[1].id,
  },
  homeCoachId: homeCoach.id, awayCoachId: awayCoach.id, refereeId: referee.id,
  events: [
    {
      id: 'event:1', minute: 12, type: 'goal', clubId: home.id,
      playerId: homePlayers[1].id, relatedPlayerId: homePlayers[2].id,
      scoreAfter: { home: 1, away: 0 },
    },
    { id: 'event:2', minute: 45, type: 'half_time', scoreAfter: { home: 1, away: 0 } },
    {
      id: 'event:3', minute: 67, type: 'yellow_card', clubId: away.id,
      playerId: awayPlayers[2].id,
    },
    { id: 'event:4', minute: 90, type: 'full_time', scoreAfter: { home: 2, away: 1 } },
  ],
  stats: {
    home: {
      possession: 55, shots: 12, shotsOnTarget: 5, corners: 4, fouls: 10,
      offsides: 2, yellowCards: 1, redCards: 0, xg: 1.7,
    },
    away: {
      possession: 45, shots: 8, shotsOnTarget: 3, corners: 2, fouls: 12,
      offsides: 1, yellowCards: 2, redCards: 0, xg: 1.1,
    },
  },
  playerRatings: Object.fromEntries(
    [...homePlayers, ...awayPlayers].map((player) => [player.id, 7.1]),
  ),
});
const season = makeSeason({
  id: 'season:2025-26', year: 2025,
  competitionClubs: { [competition.id]: [home.id, away.id] },
  matches: { [match.id]: match },
});

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({
      competitions: { [competition.id]: competition },
      clubs: { [home.id]: home, [away.id]: away },
      players, staff: { [homeCoach.id]: homeCoach, [awayCoach.id]: awayCoach },
      referees: { [referee.id]: referee }, seasons: [season], currentSeasonId: season.id,
    }),
    status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
  });
});

describe('MatchPage', () => {
  it('shows the score, timeline tabs, lineups, and statistics', () => {
    render(
      <MemoryRouter initialEntries={['/matches/match:1']}>
        <Routes><Route path="/matches/:matchId" element={<MatchPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('Ref One')).toBeInTheDocument();
    expect(screen.getByLabelText('Match score')).toHaveTextContent('2–1');
    expect(screen.getByText(/Home 1/)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Timeline' })).toHaveAttribute('aria-selected', 'true');

    fireEvent.click(screen.getByRole('tab', { name: 'Lineups' }));
    expect(screen.getByText('Home 0')).toBeInTheDocument();
    expect(screen.getByText('Formation: 4-3-3')).toBeInTheDocument();
    expect(screen.getAllByText('7.1').length).toBeGreaterThanOrEqual(6);
    expect(screen.getByLabelText('1 goal')).toBeInTheDocument();
    expect(screen.getByLabelText('1 assist')).toBeInTheDocument();
    expect(screen.getByLabelText('Yellow card')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Statistics' }));
    expect(screen.getByText('Possession')).toBeInTheDocument();
    expect(screen.getByText('55%')).toBeInTheDocument();
  });

  it('renders two-sided chronological timeline with stoppage time, additional time pills, score pills without video, and VAR badges', () => {
    const varMatch = makeMatch({
      ...match,
      id: 'match:var',
      addedTime: { firstHalf: 2, secondHalf: 5 },
      events: [
        { id: 'ev:1', minute: 14, type: 'penalty_miss', clubId: home.id, playerId: homePlayers[1].id },
        { id: 'ev:2', minute: 29, type: 'own_goal', clubId: away.id, playerId: awayPlayers[2].id, scoreAfter: { home: 1, away: 0 } },
        { id: 'ev:3', minute: 41, type: 'var_goal_disallowed', clubId: away.id, playerId: awayPlayers[1].id, detail: 'Offside', scoreAfter: { home: 1, away: 0 } },
        { id: 'ev:ht', minute: 45, type: 'half_time', scoreAfter: { home: 1, away: 0 } },
        { id: 'ev:4', minute: 58, type: 'var_penalty_awarded', clubId: home.id, detail: 'Handball in the box' },
        { id: 'ev:5', minute: 59, type: 'penalty_goal', clubId: home.id, playerId: homePlayers[1].id, scoreAfter: { home: 2, away: 0 } },
        { id: 'ev:6', minute: 72, type: 'second_yellow', clubId: away.id, playerId: awayPlayers[2].id },
        { id: 'ev:7', minute: 80, type: 'injury', clubId: home.id, playerId: homePlayers[2].id, detail: 'Hamstring' },
        { id: 'ev:8', minute: 90, stoppageMinute: 3, type: 'goal', clubId: away.id, playerId: awayPlayers[1].id, relatedPlayerId: awayPlayers[2].id, scoreAfter: { home: 2, away: 1 } },
        { id: 'ev:9', minute: 90, type: 'full_time', scoreAfter: { home: 2, away: 1 } },
      ],
    });
    const varSeason = makeSeason({
      ...season,
      matches: { [varMatch.id]: varMatch },
    });
    useCareerStore.setState({
      career: makeGameState({
        competitions: { [competition.id]: competition },
        clubs: { [home.id]: home, [away.id]: away },
        players,
        staff: { [homeCoach.id]: homeCoach, [awayCoach.id]: awayCoach },
        referees: { [referee.id]: referee },
        seasons: [varSeason],
        currentSeasonId: varSeason.id,
      }),
    });

    render(
      <MemoryRouter initialEntries={['/matches/match:var']}>
        <Routes><Route path="/matches/:matchId" element={<MatchPage />} /></Routes>
      </MemoryRouter>,
    );

    const timeline = screen.getByRole('list', { name: 'Match timeline' });
    const homeItems = timeline.querySelectorAll('[data-side="home"]');
    const awayItems = timeline.querySelectorAll('[data-side="away"]');
    expect(homeItems.length).toBeGreaterThanOrEqual(4);
    expect(awayItems.length).toBeGreaterThanOrEqual(4);

    // Additional time pills appear for both halves (even H1 with 0 stoppage events)
    expect(screen.getByText('Additional time 2')).toBeInTheDocument();
    expect(screen.getByText('Additional time 5')).toBeInTheDocument();

    // Stoppage minute formatting and chronological order (Additional time 5 before 90'+3 before FT)
    const timelineText = timeline.textContent ?? '';
    expect(timelineText).toContain("90'+3");
    expect(timelineText.indexOf('Additional time 5')).toBeLessThan(timelineText.indexOf("90'+3"));
    expect(timelineText.indexOf("90'+3")).toBeLessThan(timelineText.indexOf('FT'));

    // VAR badges and concise details
    expect(screen.getAllByText('VAR').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Offside/i)).toBeInTheDocument();
    expect(screen.getByText(/Handball in the box/i)).toBeInTheDocument();
    expect(screen.getByText(/Hamstring/i)).toBeInTheDocument();
    expect(screen.getByText(/Penalty missed/i)).toBeInTheDocument();
    expect(screen.getByText(/Own goal/i)).toBeInTheDocument();
    const ownGoalIcon = screen.getByText(/Own goal/i).closest('li')?.querySelector('svg');
    expect(ownGoalIcon?.getAttribute('class')).toContain('text-rose-400');

    // Legacy match without addedTime should not render Additional time pills
    expect(timeline.querySelector('[aria-label*="video" i]')).toBeNull();
  });

  it('places shootout kicks after the AET divider under a PEN divider showing the shootout score', () => {
    const shootoutMatch = makeMatch({
      ...match,
      id: 'match:shootout',
      duration: 120,
      homeScore: 2,
      awayScore: 2,
      homePenaltyScore: 4,
      awayPenaltyScore: 3,
      addedTime: { firstHalf: 1, secondHalf: 2, extraFirstHalf: 1, extraSecondHalf: 2 },
      events: [
        { id: 'ev:et-stop', minute: 120, stoppageMinute: 2, type: 'yellow_card', clubId: away.id, playerId: awayPlayers[2].id },
        { id: 'ev:aet', minute: 120, type: 'extra_time_end', scoreAfter: { home: 2, away: 2 } },
        { id: 'ev:pen1', minute: 120, type: 'penalty_shootout_goal', clubId: home.id, playerId: homePlayers[1].id, shootoutKick: 1 },
        { id: 'ev:pen2', minute: 120, type: 'penalty_shootout_miss', clubId: away.id, playerId: awayPlayers[1].id, shootoutKick: 2 },
        { id: 'ev:pen-end', minute: 120, type: 'penalty_shootout_end', clubId: home.id, detail: 'Alpha win 4-3 on penalties' },
        { id: 'ev:ft', minute: 120, type: 'full_time', scoreAfter: { home: 2, away: 2 } },
      ],
    });
    const shootoutSeason = makeSeason({
      ...season,
      matches: { [shootoutMatch.id]: shootoutMatch },
    });
    useCareerStore.setState({
      career: makeGameState({
        competitions: { [competition.id]: competition },
        clubs: { [home.id]: home, [away.id]: away },
        players, staff: { [homeCoach.id]: homeCoach, [awayCoach.id]: awayCoach },
        referees: { [referee.id]: referee },
        seasons: [shootoutSeason], currentSeasonId: shootoutSeason.id,
      }),
    });

    render(
      <MemoryRouter initialEntries={['/matches/match:shootout']}>
        <Routes><Route path="/matches/:matchId" element={<MatchPage />} /></Routes>
      </MemoryRouter>,
    );

    const timeline = screen.getByRole('list', { name: 'Match timeline' });
    const text = timeline.textContent ?? '';
    expect(screen.getByText('PEN').closest('li')).toHaveTextContent('4 - 3');
    expect(text.indexOf('Additional time 2')).toBeLessThan(text.indexOf('AET'));
    expect(text.indexOf('AET')).toBeLessThan(text.indexOf('PEN'));
    expect(text.indexOf('PEN')).toBeLessThan(text.indexOf('Pen #1'));
  });

  it('shows the 90-minute tied score, splits ET1 and ET2 with half-time score, and merges FT + AET when decided in extra time', () => {
    const aetMatch = makeMatch({
      ...match,
      id: 'match:aet',
      duration: 120,
      homeScore: 0,
      awayScore: 3,
      addedTime: { firstHalf: 1, secondHalf: 4, extraFirstHalf: 2, extraSecondHalf: 2 },
      events: [
        { id: 'ev:ht', minute: 45, type: 'half_time', scoreAfter: { home: 0, away: 0 } },
        { id: 'ev:90s', minute: 90, stoppageMinute: 3, type: 'yellow_card', clubId: away.id, playerId: awayPlayers[2].id },
        { id: 'ev:end90', minute: 90, type: 'note', detail: 'End of 90 minutes' },
        { id: 'ev:et-start', minute: 90, type: 'extra_time_start' },
        { id: 'ev:et1-g1', minute: 91, type: 'goal', clubId: away.id, playerId: awayPlayers[1].id, scoreAfter: { home: 0, away: 1 } },
        { id: 'ev:et1-g2', minute: 104, type: 'goal', clubId: away.id, playerId: awayPlayers[2].id, scoreAfter: { home: 0, away: 2 } },
        { id: 'ev:et1-g3', minute: 105, stoppageMinute: 1, type: 'goal', clubId: away.id, playerId: awayPlayers[1].id, scoreAfter: { home: 0, away: 3 } },
        { id: 'ev:et2-yc', minute: 120, type: 'yellow_card', clubId: home.id, playerId: homePlayers[2].id },
        { id: 'ev:et2-stop', minute: 120, stoppageMinute: 1, type: 'yellow_card', clubId: away.id, playerId: awayPlayers[2].id },
        { id: 'ev:aet', minute: 120, type: 'extra_time_end', scoreAfter: { home: 0, away: 3 } },
        { id: 'ev:ft', minute: 120, type: 'full_time', scoreAfter: { home: 0, away: 3 } },
      ],
    });
    const aetSeason = makeSeason({
      ...season,
      matches: { [aetMatch.id]: aetMatch },
    });
    useCareerStore.setState({
      career: makeGameState({
        competitions: { [competition.id]: competition },
        clubs: { [home.id]: home, [away.id]: away },
        players, staff: { [homeCoach.id]: homeCoach, [awayCoach.id]: awayCoach },
        referees: { [referee.id]: referee },
        seasons: [aetSeason], currentSeasonId: aetSeason.id,
      }),
    });

    render(
      <MemoryRouter initialEntries={['/matches/match:aet']}>
        <Routes><Route path="/matches/:matchId" element={<MatchPage />} /></Routes>
      </MemoryRouter>,
    );

    const timeline = screen.getByRole('list', { name: 'Match timeline' });
    const rows = within(timeline).getAllByRole('listitem');
    const rowTexts = rows.map((row) => row.textContent ?? '');

    // End of 90 minutes displays the 90-minute tied score (0 - 0)
    const end90Row = screen.getByText('End of 90 minutes').closest('li');
    expect(end90Row).toHaveTextContent('0 - 0');

    // ET1 and ET2 section headers with End of ET1 score reflecting the 105'+1 goal
    const et1Row = screen.getByText('ET1').closest('li');
    const endEt1Row = screen.getByText('End of ET1').closest('li');
    const et2Row = screen.getByText('ET2').closest('li');
    expect(endEt1Row).toHaveTextContent('0 - 3');

    // Final divider merges FT and AET into one row (no duplicate AET divider above FT)
    const ftRow = screen.getByText('FT').closest('li');
    expect(ftRow).toHaveTextContent('AET');
    expect(ftRow).toHaveTextContent('0 - 3');
    expect(screen.getAllByText('AET')).toHaveLength(1);

    // Chronological order across all extra-time sections
    const end90Idx = rows.indexOf(end90Row as HTMLElement);
    const et1Idx = rows.indexOf(et1Row as HTMLElement);
    const g105StopIdx = rowTexts.findIndex((text) => text.includes("105'+1"));
    const endEt1Idx = rows.indexOf(endEt1Row as HTMLElement);
    const et2Idx = rows.indexOf(et2Row as HTMLElement);
    const yc120Idx = rowTexts.findIndex((text) => text.includes("120'") && text.includes('Home 2'));
    const ftIdx = rows.indexOf(ftRow as HTMLElement);

    expect(end90Idx).toBeLessThan(et1Idx);
    expect(et1Idx).toBeLessThan(g105StopIdx);
    expect(g105StopIdx).toBeLessThan(endEt1Idx);
    expect(endEt1Idx).toBeLessThan(et2Idx);
    expect(et2Idx).toBeLessThan(yc120Idx);
    expect(yc120Idx).toBeLessThan(ftIdx);
  });

  it('tracks a 90+ stoppage equalizer in End of 90 minutes and keeps AET separate from FT when penalties follow', () => {
    const fullPenMatch = makeMatch({
      ...match,
      id: 'match:full-pen',
      duration: 120,
      homeScore: 1,
      awayScore: 1,
      homePenaltyScore: 5,
      awayPenaltyScore: 4,
      addedTime: { firstHalf: 1, secondHalf: 3, extraFirstHalf: 1, extraSecondHalf: 1 },
      events: [
        { id: 'ev:g1', minute: 30, type: 'goal', clubId: home.id, playerId: homePlayers[1].id, scoreAfter: { home: 1, away: 0 } },
        { id: 'ev:ht', minute: 45, type: 'half_time', scoreAfter: { home: 1, away: 0 } },
        { id: 'ev:g2', minute: 90, stoppageMinute: 2, type: 'goal', clubId: away.id, playerId: awayPlayers[1].id, scoreAfter: { home: 1, away: 1 } },
        { id: 'ev:end90', minute: 90, type: 'note', detail: 'End of 90 minutes' },
        { id: 'ev:et-start', minute: 90, type: 'extra_time_start' },
        { id: 'ev:aet', minute: 120, type: 'extra_time_end', scoreAfter: { home: 1, away: 1 } },
        { id: 'ev:pen1', minute: 120, type: 'penalty_shootout_goal', clubId: home.id, playerId: homePlayers[1].id, shootoutKick: 1 },
        { id: 'ev:pen-end', minute: 120, type: 'penalty_shootout_end', clubId: home.id, detail: 'Alpha win 5-4 on penalties' },
        { id: 'ev:ft', minute: 120, type: 'full_time', scoreAfter: { home: 1, away: 1 } },
      ],
    });
    const fullPenSeason = makeSeason({
      ...season,
      matches: { [fullPenMatch.id]: fullPenMatch },
    });
    useCareerStore.setState({
      career: makeGameState({
        competitions: { [competition.id]: competition },
        clubs: { [home.id]: home, [away.id]: away },
        players, staff: { [homeCoach.id]: homeCoach, [awayCoach.id]: awayCoach },
        referees: { [referee.id]: referee },
        seasons: [fullPenSeason], currentSeasonId: fullPenSeason.id,
      }),
    });

    render(
      <MemoryRouter initialEntries={['/matches/match:full-pen']}>
        <Routes><Route path="/matches/:matchId" element={<MatchPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('End of 90 minutes').closest('li')).toHaveTextContent('1 - 1');
    expect(screen.getByText('ET1')).toBeInTheDocument();
    expect(screen.getByText('End of ET1').closest('li')).toHaveTextContent('1 - 1');
    expect(screen.getByText('ET2')).toBeInTheDocument();
    expect(screen.getByText('AET').closest('li')).toHaveTextContent('1 - 1');
    expect(screen.getByText('PEN').closest('li')).toHaveTextContent('5 - 4');
    expect(screen.getByText('FT').closest('li')).not.toHaveTextContent('AET');
  });

  it('renders Injuries & Suspensions section in MatchLineups when lineup absences are present', () => {
    const injuredHome = makePlayer({
      id: 'player:h-inj',
      clubId: home.id,
      position: 'CB',
      displayName: 'Injured Defender',
      firstName: 'Injured',
      lastName: 'Defender',
      injury: { type: 'Hamstring', weeksOut: 3, occurredWeek: 1 },
    });
    const bannedAway = makePlayer({
      id: 'player:a-ban',
      clubId: away.id,
      position: 'ST',
      displayName: 'Banned Striker',
      firstName: 'Banned',
      lastName: 'Striker',
      suspensionMatches: 1,
    });
    const absenceMatch = makeMatch({
      ...match,
      id: 'match:absences',
      homeLineup: {
        ...match.homeLineup,
        absences: [
          { playerId: injuredHome.id, reason: 'injured', detail: 'Hamstring · 3w' },
        ],
      },
      awayLineup: {
        ...match.awayLineup,
        absences: [
          { playerId: bannedAway.id, reason: 'suspended', detail: 'Suspended (1m)' },
        ],
      },
    });
    const absSeason = makeSeason({
      ...season,
      matches: { [absenceMatch.id]: absenceMatch },
    });
    useCareerStore.setState({
      career: makeGameState({
        competitions: { [competition.id]: competition },
        clubs: { [home.id]: home, [away.id]: away },
        players: { ...players, [injuredHome.id]: injuredHome, [bannedAway.id]: bannedAway },
        staff: { [homeCoach.id]: homeCoach, [awayCoach.id]: awayCoach },
        referees: { [referee.id]: referee },
        seasons: [absSeason],
        currentSeasonId: absSeason.id,
      }),
    });

    render(
      <MemoryRouter initialEntries={['/matches/match:absences']}>
        <Routes><Route path="/matches/:matchId" element={<MatchPage />} /></Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('tab', { name: 'Lineups' }));
    expect(screen.getAllByText('Injuries & Suspensions')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Injured Defender' })).toBeInTheDocument();
    expect(screen.getByText('Hamstring · 3w')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Banned Striker' })).toBeInTheDocument();
    expect(screen.getByText('Suspended (1m)')).toBeInTheDocument();
  });

  it('orders the bench by GK, DEF, MID, FWD in the lineups tab', () => {
    const benchPlayers = [
      ['ST', 'Bench Striker'],
      ['CM', 'Bench Mid'],
      ['CB', 'Bench Defender'],
      ['GK', 'Bench Keeper'],
    ].map(([position, name], index) => makePlayer({
      id: `player:bench-${index}`,
      clubId: home.id,
      position: position as never,
      displayName: name,
      firstName: name.split(' ')[0],
      lastName: name.split(' ')[1],
    }));
    const benchMatch = makeMatch({
      ...match,
      id: 'match:bench',
      homeLineup: {
        ...match.homeLineup,
        bench: benchPlayers.map((player) => player.id),
      },
    });
    const benchSeason = makeSeason({
      ...season,
      matches: { [benchMatch.id]: benchMatch },
    });
    useCareerStore.setState({
      career: makeGameState({
        competitions: { [competition.id]: competition },
        clubs: { [home.id]: home, [away.id]: away },
        players: { ...players, ...Object.fromEntries(benchPlayers.map((p) => [p.id, p])) },
        staff: { [homeCoach.id]: homeCoach, [awayCoach.id]: awayCoach },
        referees: { [referee.id]: referee },
        seasons: [benchSeason],
        currentSeasonId: benchSeason.id,
      }),
    });

    render(
      <MemoryRouter initialEntries={['/matches/match:bench']}>
        <Routes><Route path="/matches/:matchId" element={<MatchPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Lineups' }));

    const benchList = screen.getAllByText('Bench')[0].nextElementSibling as HTMLElement;
    expect(within(benchList).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Bench Keeper', 'Bench Defender', 'Bench Mid', 'Bench Striker',
    ]);
  });

  it('renders balanced 44x44 club logos in the match header regardless of crest aspect ratio', () => {
    const manUtd = makeClub({
      id: 'club:mu',
      name: 'Manchester United',
      shortName: 'Man Utd',
      logo: '/assets/clubs/eng-manchester-united.svg',
      competitionId: competition.id,
    });
    const spurs = makeClub({
      id: 'club:spurs',
      name: 'Tottenham Hotspur',
      shortName: 'Spurs',
      logo: '/assets/clubs/eng-tottenham-hotspur.svg',
      competitionId: competition.id,
    });
    const clubMatch = makeMatch({
      ...match,
      id: 'match:mu-spurs',
      homeClubId: manUtd.id,
      awayClubId: spurs.id,
    });
    const clubSeason = makeSeason({
      ...season,
      competitionClubs: { [competition.id]: [manUtd.id, spurs.id] },
      matches: { [clubMatch.id]: clubMatch },
    });
    useCareerStore.setState({
      career: makeGameState({
        competitions: { [competition.id]: competition },
        clubs: { [manUtd.id]: manUtd, [spurs.id]: spurs },
        players,
        staff: { [homeCoach.id]: homeCoach, [awayCoach.id]: awayCoach },
        referees: { [referee.id]: referee },
        seasons: [clubSeason],
        currentSeasonId: clubSeason.id,
      }),
    });

    render(
      <MemoryRouter initialEntries={['/matches/match:mu-spurs']}>
        <Routes><Route path="/matches/:matchId" element={<MatchPage />} /></Routes>
      </MemoryRouter>,
    );

    const muLogo = screen.getByRole('img', { name: 'Manchester United logo' });
    const spursLogo = screen.getByRole('img', { name: 'Tottenham Hotspur logo' });
    for (const logo of [muLogo, spursLogo]) {
      expect(logo).toHaveAttribute('width', '44');
      expect(logo).toHaveAttribute('height', '44');
      expect(logo).toHaveStyle({ width: '44px', height: '44px' });
      expect(logo.className).toContain('object-contain');
    }
  });

  it('shows the timeline own-goal icon and count for starters and bench players in lineups', () => {
    const awayBenchPlayer = makePlayer({
      id: 'player:a-bench',
      clubId: away.id,
      position: 'CB',
      displayName: 'Away Bench',
      firstName: 'Away',
      lastName: 'Bench',
    });
    const ogMatch = makeMatch({
      ...match,
      id: 'match:own-goals',
      homeScore: 3,
      awayScore: 0,
      awayLineup: {
        ...match.awayLineup,
        bench: [awayBenchPlayer.id],
      },
      events: [
        { id: 'ev:og1', minute: 18, type: 'own_goal', clubId: away.id, playerId: awayPlayers[2].id, scoreAfter: { home: 1, away: 0 } },
        { id: 'ev:sub', minute: 60, type: 'substitution', clubId: away.id, playerId: awayPlayers[2].id, relatedPlayerId: awayBenchPlayer.id },
        { id: 'ev:og2', minute: 71, type: 'own_goal', clubId: away.id, playerId: awayBenchPlayer.id, scoreAfter: { home: 2, away: 0 } },
        { id: 'ev:og3', minute: 84, type: 'own_goal', clubId: away.id, playerId: awayBenchPlayer.id, scoreAfter: { home: 3, away: 0 } },
        { id: 'ev:ft', minute: 90, type: 'full_time', scoreAfter: { home: 3, away: 0 } },
      ],
    });
    const ogSeason = makeSeason({
      ...season,
      matches: { [ogMatch.id]: ogMatch },
    });
    useCareerStore.setState({
      career: makeGameState({
        competitions: { [competition.id]: competition },
        clubs: { [home.id]: home, [away.id]: away },
        players: { ...players, [awayBenchPlayer.id]: awayBenchPlayer },
        staff: { [homeCoach.id]: homeCoach, [awayCoach.id]: awayCoach },
        referees: { [referee.id]: referee },
        seasons: [ogSeason],
        currentSeasonId: ogSeason.id,
      }),
    });

    render(
      <MemoryRouter initialEntries={['/matches/match:own-goals']}>
        <Routes><Route path="/matches/:matchId" element={<MatchPage />} /></Routes>
      </MemoryRouter>,
    );

    // Grab the exact own-goal SVG markup rendered in Timeline so we prove reuse
    const timelineOgSvg = screen.getAllByText(/Own goal/i)[0].closest('li')?.querySelector('svg');
    expect(timelineOgSvg).not.toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Lineups' }));

    // Starter with 1 own goal
    const starterRow = screen.getByRole('link', { name: 'Away 2' }).closest('li') as HTMLElement;
    const starterOgBadge = within(starterRow).getByLabelText('1 own goal');
    expect(starterOgBadge).toHaveTextContent('');
    const starterOgSvg = starterOgBadge.querySelector('svg');
    expect(starterOgSvg?.innerHTML).toBe(timelineOgSvg?.innerHTML);
    expect(starterOgSvg?.getAttribute('class')).toContain('text-rose-400');

    // Bench substitute with 2 own goals
    const benchRow = screen.getByRole('link', { name: 'Away Bench' }).closest('li') as HTMLElement;
    const benchOgBadge = within(benchRow).getByLabelText('2 own goals');
    expect(benchOgBadge).toHaveTextContent('2');
    const benchOgSvg = benchOgBadge.querySelector('svg');
    expect(benchOgSvg?.innerHTML).toBe(timelineOgSvg?.innerHTML);
  });
});
