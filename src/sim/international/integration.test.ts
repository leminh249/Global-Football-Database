import { describe, expect, it } from 'vitest';
import { SEASON_WEEKS } from '../../domain/constants';
import { currentSeason } from '../../domain/selectors';
import { createNewGame } from '../generation/world';
import { advanceWeek } from '../season/advance';
import { advanceMidseasonWeek } from '../season/midseason';
import { advanceOffseasonWeek, startNextSeason } from '../season/offseason';
import {
  ensureInternationalState,
  isCompressedWcqCycle,
  NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION,
  U20_WORLD_CUP_SLOTS,
  U20Q_COMPETITION_BY_CONFEDERATION,
  WCQ_COMPETITION_BY_CONFEDERATION,
} from './index';

describe('sim/international end-to-end integration', () => {
  it('bootstraps national teams, coaches, Nations League, and inaugural U-20 qualifiers in 2022/23 createNewGame', () => {
    const state = createNewGame('intl-world-1');
    expect(state.nationalTeams).toBeDefined();
    expect(currentSeason(state).year).toBe(2022);
    expect(currentSeason(state).id).toBe('season:2022-23');
    expect(isCompressedWcqCycle(state, 2026)).toBe(false);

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

    const season = currentSeason(state);
    expect(state.competitions['competition:fifa-world-cup']).toBeDefined();
    expect(state.competitions['competition:fifa-u20-world-cup']).toBeDefined();
    expect(state.competitions['competition:aff-championship']).toBeDefined();
    expect(state.competitions['competition:fifa-arab-cup']).toBeDefined();
    for (const nlId of Object.values(NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION)) {
      expect(season.fixtures.some((f) => f.competitionId === nlId), nlId).toBe(true);
    }
    for (const u20qId of Object.values(U20Q_COMPETITION_BY_CONFEDERATION)) {
      expect(season.fixtures.some((f) => f.competitionId === u20qId), u20qId).toBe(true);
    }
    // WCQ 2026 starts in 2023/24 (full 3-season cycle), so 2022/23 has no WCQ fixtures
    for (const wcqId of Object.values(WCQ_COMPETITION_BY_CONFEDERATION)) {
      expect(season.fixtures.some((f) => f.competitionId === wcqId), wcqId).toBe(false);
    }
  }, 60_000);

  it('simulates 2022/23 (Nations League -> Summer 2023 cups + inaugural U-20Q -> 48-team U-20 WC) and rolls over to 2023/24 (full WCQ 2026 + Summer 2024 Euro/Copa/OFC & U-20 continentals)', () => {
    const state = createNewGame('intl-season-1');
    const initialPoints = Object.fromEntries(
      Object.values(state.nationalTeams!)
        .filter((t) => t.tier === 'senior' && t.active)
        .map((t) => [t.id, t.fifaPoints]),
    );

    // Advance all 34 regular weeks of 2022/23
    for (let w = 1; w <= SEASON_WEEKS; w += 1) {
      advanceWeek(state);
      if (currentSeason(state).phase === 'midseason') {
        for (let mw = 0; mw < 4; mw += 1) advanceMidseasonWeek(state);
      }
    }

    const season2022 = state.seasons[0];
    expect(season2022.year).toBe(2022);
    const completedIntl = season2022.fixtures.filter((f) => f.isInternational && f.status === 'completed');
    expect(completedIntl.length).toBeGreaterThan(50);

    // All 6 Nations Leagues completed and locked continental qualifiers for 2022 edition
    for (const conf of ['UEFA', 'AFC', 'CAF', 'CONCACAF', 'CONMEBOL', 'OFC'] as const) {
      const nlId = NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION[conf];
      expect(season2022.continentalStages[nlId], `${nlId} complete`).toBe('complete');
      expect(state.internationalCycle?.continentalQualifiersByEdition?.[`${conf}:2022`]?.length ?? 0)
        .toBeGreaterThanOrEqual(8);
      // Inaugural U-20 qualifiers locked exact U20_WORLD_CUP_SLOTS for Summer 2023
      expect(state.internationalCycle?.u20Qualifiers?.[`${conf}:2023`]).toHaveLength(U20_WORLD_CUP_SLOTS[conf]);
    }

    // Live FIFA Rankings updated
    const changedPoints = Object.values(state.nationalTeams!).filter(
      (t) => t.tier === 'senior' && t.active && t.fifaPoints !== initialPoints[t.id],
    );
    expect(changedPoints.length).toBeGreaterThan(10);

    // Advance all 8 offseason weeks of 2022/23 (Summer 2023: Asian Cup, AFCON, Gold Cup, 48-team U-20 World Cup)
    for (let ow = 1; ow <= 8; ow += 1) {
      advanceOffseasonWeek(state);
    }

    expect(season2022.competitionClubs['competition:afc-asian-cup']).toHaveLength(24);
    expect(season2022.competitionClubs['competition:caf-afcon']).toHaveLength(24);
    expect(season2022.competitionClubs['competition:concacaf-gold-cup']).toHaveLength(16);
    for (const cid of [
      'competition:afc-asian-cup',
      'competition:caf-afcon',
      'competition:concacaf-gold-cup',
      'competition:fifa-u20-world-cup',
    ]) {
      expect(
        season2022.fixtures.some((f) => f.competitionId === cid && f.stage === 'final' && f.status === 'completed'),
        `${cid} final completed`,
      ).toBe(true);
    }

    const u20Standings = season2022.standings['competition:fifa-u20-world-cup'] ?? [];
    expect(u20Standings).toHaveLength(48);
    expect(new Set(u20Standings.map((r) => r.group)).size).toBe(12);
    const u20Fixtures = season2022.fixtures.filter((f) => f.competitionId === 'competition:fifa-u20-world-cup');
    expect(u20Fixtures.filter((f) => f.stage === 'round_of_32')).toHaveLength(16);
    expect(u20Fixtures.filter((f) => f.stage === 'round_of_16')).toHaveLength(8);

    // Rollover into 2023/24 cleanly
    const season2023 = startNextSeason(state);
    expect(season2023.year).toBe(2023);
    expect(isCompressedWcqCycle(state, 2026)).toBe(false);

    // WCQ 2026 starts in 2023/24 across all 6 confederations; standard U-20 qualifiers start for Summer 2024
    for (const wcqId of Object.values(WCQ_COMPETITION_BY_CONFEDERATION)) {
      expect(season2023.fixtures.some((f) => f.competitionId === wcqId), `${wcqId} started`).toBe(true);
    }

    // Verify U19 graduation & replenishment kept every club's U19 squad playable (>= 18 players)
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

    // Advance season 2 (2023/24) through regular season & Summer 2024 (Euro, Copa America, OFC Cup, U-20 Continentals)
    for (let w = 1; w <= SEASON_WEEKS; w += 1) {
      advanceWeek(state);
      if (currentSeason(state).phase === 'midseason') {
        for (let mw = 0; mw < 4; mw += 1) advanceMidseasonWeek(state);
      }
    }

    // Mid-season odd-year regional cups (WAFF + AFF/SAFF/EAFF/CAFA; no Arab Cup in 2023)
    expect(season2023.fixtures.filter((f) => f.competitionId === 'competition:fifa-arab-cup')).toHaveLength(0);
    for (const cid of [
      'competition:waff-championship',
      'competition:aff-championship',
      'competition:saff-championship',
      'competition:eaff-e1-championship',
      'competition:cafa-nations-cup',
    ]) {
      expect(season2023.continentalStages[cid], `mid-season ${cid} completed`).toBe('complete');
    }

    for (let ow = 1; ow <= 8; ow += 1) {
      advanceOffseasonWeek(state);
    }

    expect(season2023.competitionClubs['competition:uefa-euro']).toHaveLength(24);
    expect(season2023.competitionClubs['competition:conmebol-copa-america']).toHaveLength(10);
    expect(season2023.competitionClubs['competition:ofc-nations-cup']).toHaveLength(8);
    for (const cid of [
      'competition:uefa-euro',
      'competition:conmebol-copa-america',
      'competition:ofc-nations-cup',
    ]) {
      expect(
        season2023.fixtures.some((f) => f.competitionId === cid && f.stage === 'final' && f.status === 'completed'),
        `${cid} final completed`,
      ).toBe(true);
    }
    // All 6 continental youth championships ran in Summer 2024 and locked 2025 U-20 WC qualifiers
    for (const conf of ['UEFA', 'AFC', 'CONMEBOL', 'CAF', 'CONCACAF', 'OFC']) {
      expect(state.internationalCycle?.u20Qualifiers?.[`${conf}:2025`]?.length ?? 0).toBeGreaterThanOrEqual(2);
    }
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
