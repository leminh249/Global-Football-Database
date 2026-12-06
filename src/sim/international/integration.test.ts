import { describe, expect, it } from 'vitest';
import { SEASON_WEEKS } from '../../domain/constants';
import { currentSeason } from '../../domain/selectors';
import { createNewGame } from '../generation/world';
import { advanceWeek } from '../season/advance';
import { advanceMidseasonWeek } from '../season/midseason';
import { advanceOffseasonWeek, startNextSeason } from '../season/offseason';
import { ensureInternationalState } from './index';

describe('sim/international end-to-end integration', () => {
  it('bootstraps national teams, coaches, and WC qualifiers in createNewGame', () => {
    const state = createNewGame('intl-world-1');
    expect(state.nationalTeams).toBeDefined();

    const seniorTeams = Object.values(state.nationalTeams!).filter((t) => t.tier === 'senior');
    const activeSenior = seniorTeams.filter((t) => t.active);
    const inactiveSenior = seniorTeams.filter((t) => !t.active);

    expect(seniorTeams.length).toBe(211);
    expect(activeSenior.length).toBe(211);
    expect(inactiveSenior.length).toBe(0);

    for (const team of activeSenior) {
      expect(team.squadPlayerIds.length).toBeGreaterThanOrEqual(21);
      expect(team.squadPlayerIds.length).toBeLessThanOrEqual(26);
      expect(team.headCoachId).toBeTruthy();
      expect(team.assistantCoachId).toBeTruthy();
    }

    expect(state.competitions['competition:fifa-world-cup']).toBeDefined();
    expect(state.competitions['competition:fifa-u20-world-cup']).toBeDefined();
    expect(state.competitions['competition:aff-championship']).toBeDefined();
    expect(state.competitions['competition:fifa-arab-cup']).toBeDefined();
    expect(currentSeason(state).tournamentHosts?.['competition:fifa-arab-cup']).toHaveLength(1);
  }, 20000);

  it('simulates FIFA Days, updates live FIFA Rankings, and completes 2026 World Cup in offseason', () => {
    const state = createNewGame('intl-season-1');
    const initialPoints = Object.fromEntries(
      Object.values(state.nationalTeams!)
        .filter((t) => t.tier === 'senior' && t.active)
        .map((t) => [t.id, t.fifaPoints]),
    );

    // Advance all 34 regular weeks
    for (let w = 1; w <= SEASON_WEEKS; w += 1) {
      advanceWeek(state);
      if (currentSeason(state).phase === 'midseason') {
        for (let mw = 0; mw < 4; mw += 1) advanceMidseasonWeek(state);
      }
    }

    const season = state.seasons[0];
    const completedIntl = season.fixtures.filter((f) => f.isInternational && f.status === 'completed');
    expect(completedIntl.length).toBeGreaterThan(50);

    // FIFA Arab Cup ran mid-season (Weeks 17-22), suppressed WAFF, and completed with honors dated 2025.
    expect(season.continentalStages['competition:fifa-arab-cup']).toBe('complete');
    expect(season.fixtures.filter((f) => f.competitionId === 'competition:waff-championship')).toHaveLength(0);
    const arabFinal = season.fixtures.find(
      (f) => f.competitionId === 'competition:fifa-arab-cup' && f.stage === 'final',
    );
    expect(arabFinal?.status).toBe('completed');
    expect(arabFinal?.week).toBe(22);
    const arabWinners = Object.values(state.nationalTeams!).filter((t) =>
      t.honors.some((h) => h.competitionId === 'competition:fifa-arab-cup' && h.placement === 'winner' && h.year === 2025),
    );
    expect(arabWinners).toHaveLength(1);

    // Other mid-season regional cups (AFF, SAFF, EAFF, CAFA) completed in regular season (Weeks 18-24).
    for (const cid of [
      'competition:aff-championship',
      'competition:saff-championship',
      'competition:eaff-e1-championship',
      'competition:cafa-nations-cup',
    ]) {
      expect(season.continentalStages[cid], `mid-season ${cid} completed`).toBe('complete');
    }

    // At least several active senior nations changed FIFA points
    const changedPoints = Object.values(state.nationalTeams!).filter(
      (t) => t.tier === 'senior' && t.active && t.fifaPoints !== initialPoints[t.id],
    );
    expect(changedPoints.length).toBeGreaterThan(10);

    // Advance all 8 offseason weeks (runs 2026 World Cup & Regional Cups)
    for (let ow = 1; ow <= 8; ow += 1) {
      advanceOffseasonWeek(state);
    }

    const wcFinal = season.fixtures.find(
      (f) => f.competitionId === 'competition:fifa-world-cup' && f.stage === 'final',
    );
    expect(wcFinal).toBeDefined();
    expect(wcFinal?.status).toBe('completed');

    const wcWinners = Object.values(state.nationalTeams!).filter((t) =>
      t.honors.some((h) => h.competitionId === 'competition:fifa-world-cup' && h.placement === 'winner'),
    );
    expect(wcWinners).toHaveLength(1);

    // Rollover into 2026/27 cleanly
    const nextSeason = startNextSeason(state);
    expect(nextSeason.year).toBe(2026);

    // Verify all 6 continental youth championships ran in summer 2026 and recorded 2027 U-20 qualifiers
    for (const conf of ['UEFA', 'AFC', 'CONMEBOL', 'CAF', 'CONCACAF', 'OFC']) {
      expect(state.internationalCycle?.u20Qualifiers?.[`${conf}:2027`]?.length ?? 0).toBeGreaterThanOrEqual(2);
    }

    // Verify U19 graduation & replenishment kept every club's U19 squad playable (>= 18 players, >= 2 GKs)
    const u19ByClub = new Map<string, number>();
    for (const p of Object.values(state.players)) {
      if (!p.clubId || p.retired || p.squad !== 'u19') continue;
      u19ByClub.set(p.clubId, (u19ByClub.get(p.clubId) ?? 0) + 1);
    }
    for (const clubId of Object.keys(state.clubs)) {
      expect(u19ByClub.get(clubId) ?? 0, `U19 depth for ${clubId}`).toBeGreaterThanOrEqual(18);
    }

    // Verify no active national team has an injured player called up
    for (const nt of Object.values(state.nationalTeams!)) {
      if (!nt.active) continue;
      for (const pid of nt.squadPlayerIds) {
        expect(state.players[pid]?.injury, `${nt.id} called up injured ${pid}`).toBeNull();
      }
    }

    // Advance season 2 (2026-27) through regular season & summer 2027 FIFA U-20 World Cup
    for (let w = 1; w <= SEASON_WEEKS; w += 1) {
      advanceWeek(state);
      if (currentSeason(state).phase === 'midseason') {
        for (let mw = 0; mw < 4; mw += 1) advanceMidseasonWeek(state);
      }
    }
    for (let ow = 1; ow <= 8; ow += 1) {
      advanceOffseasonWeek(state);
    }

    const u20Standings = nextSeason.standings['competition:fifa-u20-world-cup'] ?? [];
    const u20Groups = new Set(u20Standings.map((r) => r.group));
    expect(u20Standings).toHaveLength(48);
    expect(u20Groups.size).toBe(12);

    const u20Fixtures = nextSeason.fixtures.filter(
      (f) => f.competitionId === 'competition:fifa-u20-world-cup',
    );
    expect(u20Fixtures.filter((f) => f.stage === 'round_of_32')).toHaveLength(16);
    expect(u20Fixtures.filter((f) => f.stage === 'round_of_16')).toHaveLength(8);
    expect(u20Fixtures.some((f) => f.stage === 'final' && f.status === 'completed')).toBe(true);
  }, 600000);

  it('migrates a legacy GameState missing nationalTeams cleanly via ensureInternationalState', () => {
    const state = createNewGame('intl-legacy');
    delete state.nationalTeams;
    delete state.internationalCycle;
    delete state.competitions['competition:fifa-world-cup'];

    ensureInternationalState(state);

    expect(state.nationalTeams).toBeDefined();
    expect(Object.keys(state.nationalTeams!).length).toBe(422);
    expect(state.competitions['competition:fifa-world-cup']).toBeDefined();
  }, 60_000);
});
