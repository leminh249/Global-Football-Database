import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries } from '../../data/seedData';
import type { GameState, NationalTeam } from '../../domain/types';
import { makeGameState } from '../../test/fixtures';
import { createRng } from '../rng';
import { INTERNATIONAL_COMPETITIONS } from './competitions';
import { seedFifaPoints } from './rankings';
import {
  areGeographicallyCompatible,
  canFitWorldCupDirectSlots,
  evaluateBidEligibility,
  GEOGRAPHIC_SUBREGIONS,
  getHostingRequirementSpec,
  selectQualifiedTournamentHosts,
} from './hosting';

function buildSeededWorldState(withClubs = true): GameState {
  const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
  const clubs = withClubs ? Object.fromEntries(loadClubs().map((c) => [c.id, c])) : {};
  const nationalTeams: Record<string, NationalTeam> = {};

  for (const c of Object.values(countries)) {
    const rank = c.fifaRank ?? 150;
    for (const tier of ['senior', 'u20'] as const) {
      const id = `nt:${tier}:${c.id}`;
      nationalTeams[id] = {
        id,
        countryId: c.id,
        tier,
        active: true,
        fifaPoints: seedFifaPoints(rank),
        fifaRank: rank,
        previousFifaRank: rank,
        strengthTier: rank <= 30 ? 'strong' : rank <= 100 ? 'average' : 'weak',
        headCoachId: null,
        assistantCoachId: null,
        squadPlayerIds: [],
        form: [],
        honors: [],
      };
    }
  }

  return makeGameState({
    countries,
    clubs,
    competitions: Object.fromEntries(INTERNATIONAL_COMPETITIONS.map((c) => [c.id, c])),
    nationalTeams,
  });
}

describe('sim/international/hosting eligibility & geographic clustering', () => {
  it('evaluates solo World Cup eligibility by Final-grade stadium plus >=8 club/national stadiums >=15k without a FIFA rank cap', () => {
    const state = buildSeededWorldState(true);
    const wcSpec = getHostingRequirementSpec('competition:fifa-world-cup');

    // Nations with a >=75k Final stadium + >=8 usable stadiums >=15k qualify solo (including club-stadium-backed hosts)
    for (const cid of [
      'country:usa',
      'country:eng',
      'country:ger',
      'country:bra',
      'country:fra',
      'country:esp',
      'country:ita',
      'country:qat',
      'country:ksa',
      'country:aus',
      'country:chn',
      'country:mex',
      'country:mar',
      'country:egy',
      'country:idn',
      'country:mas',
      'country:irn',
      'country:per',
      'country:ind',
    ]) {
      expect(
        evaluateBidEligibility(state, [cid], wcSpec, { competitionId: 'competition:fifa-world-cup' }).eligible,
        `${cid} should qualify for solo World Cup`,
      ).toBe(true);
    }

    // Countries lacking either a >=75k Final stadium (nzl/can/por/ven) or >=8 stadiums >=15k (irl/smr) fail solo
    for (const cid of ['country:nzl', 'country:can', 'country:por', 'country:smr', 'country:ven', 'country:irl']) {
      expect(
        evaluateBidEligibility(state, [cid], wcSpec, { competitionId: 'competition:fifa-world-cup' }).eligible,
        `${cid} should NOT qualify for solo World Cup`,
      ).toBe(false);
    }
  });

  it('validates 2-4 co-host World Cup bids including Gulf alliances, anti-piggyback floor, and OFC slot guardrail', () => {
    const state = buildSeededWorldState(true);
    const wcSpec = getHostingRequirementSpec('competition:fifa-world-cup');
    const opts = { competitionId: 'competition:fifa-world-cup' as const };

    // Valid regional, Gulf, and cross-confederation co-host bids
    expect(evaluateBidEligibility(state, ['country:usa', 'country:can', 'country:mex'], wcSpec, opts).eligible).toBe(true);
    expect(evaluateBidEligibility(state, ['country:esp', 'country:por', 'country:mar'], wcSpec, opts).eligible).toBe(true);
    expect(evaluateBidEligibility(state, ['country:aus', 'country:nzl'], wcSpec, opts).eligible).toBe(true);
    expect(evaluateBidEligibility(state, ['country:egy', 'country:ksa', 'country:gre'], wcSpec, opts).eligible).toBe(true);
    expect(evaluateBidEligibility(state, ['country:qat', 'country:uae', 'country:oma'], wcSpec, opts).eligible).toBe(true);
    expect(evaluateBidEligibility(state, ['country:qat', 'country:uae', 'country:bhr'], wcSpec, opts).eligible).toBe(true);
    expect(evaluateBidEligibility(state, ['country:qat', 'country:uae', 'country:kuw'], wcSpec, opts).eligible).toBe(true);
    expect(
      evaluateBidEligibility(state, ['country:arg', 'country:uru', 'country:chi', 'country:par'], wcSpec, opts).eligible,
    ).toBe(true);

    // Anti-piggyback: San Marino has no qualifying stadiums
    expect(evaluateBidEligibility(state, ['country:ger', 'country:smr'], wcSpec, opts).eligible).toBe(false);

    // Geographically incompatible cluster
    expect(areGeographicallyCompatible(['country:por', 'country:aze', 'country:swe'], true)).toBe(false);
    expect(evaluateBidEligibility(state, ['country:por', 'country:aze', 'country:swe'], wcSpec, opts).eligible).toBe(false);

    // OFC double-host impossible (OFC has 0 direct WC slots), while AUS+NZL fits
    expect(canFitWorldCupDirectSlots(['country:nzl', 'country:fij'], state)).toBe(false);
    expect(canFitWorldCupDirectSlots(['country:aus', 'country:nzl'], state)).toBe(true);
  });

  it('enforces Final-grade stadium plus >=10k club stadium floor for Euro, Asian Cup, AFCON, OFC, and Arab Cup', () => {
    const state = buildSeededWorldState(true);

    const euroSpec = getHostingRequirementSpec('competition:uefa-euro');
    expect(evaluateBidEligibility(state, ['country:ger'], euroSpec).eligible).toBe(true);
    expect(evaluateBidEligibility(state, ['country:por'], euroSpec).eligible).toBe(true);
    expect(evaluateBidEligibility(state, ['country:sco'], euroSpec).eligible).toBe(true);
    expect(evaluateBidEligibility(state, ['country:gre'], euroSpec).eligible).toBe(true);
    expect(evaluateBidEligibility(state, ['country:ukr'], euroSpec).eligible).toBe(true);
    expect(evaluateBidEligibility(state, ['country:pol', 'country:ukr'], euroSpec).eligible).toBe(true);
    expect(evaluateBidEligibility(state, ['country:esp', 'country:por'], euroSpec).eligible).toBe(true);
    expect(evaluateBidEligibility(state, ['country:irl'], euroSpec).eligible).toBe(false);
    expect(evaluateBidEligibility(state, ['country:bel', 'country:ned'], euroSpec).eligible).toBe(false);
    expect(evaluateBidEligibility(state, ['country:and', 'country:gib'], euroSpec).eligible).toBe(false);

    const asianSpec = getHostingRequirementSpec('competition:afc-asian-cup');
    expect(evaluateBidEligibility(state, ['country:jpn'], asianSpec).eligible).toBe(true);
    expect(evaluateBidEligibility(state, ['country:idn', 'country:mas'], asianSpec).eligible).toBe(true);
    expect(evaluateBidEligibility(state, ['country:qat', 'country:uae', 'country:oma'], asianSpec).eligible).toBe(true);

    const afconSpec = getHostingRequirementSpec('competition:caf-afcon');
    expect(evaluateBidEligibility(state, ['country:mar'], afconSpec).eligible).toBe(true);
    expect(evaluateBidEligibility(state, ['country:ken', 'country:tan', 'country:uga'], afconSpec).eligible).toBe(true);

    const ofcSpec = getHostingRequirementSpec('competition:ofc-nations-cup');
    expect(evaluateBidEligibility(state, ['country:nzl'], ofcSpec).eligible).toBe(true);
    expect(evaluateBidEligibility(state, ['country:fij', 'country:png'], ofcSpec).eligible).toBe(true);

    const arabSpec = getHostingRequirementSpec('competition:fifa-arab-cup');
    expect(arabSpec.allowedHostCounts).toEqual([1]);
    expect(evaluateBidEligibility(state, ['country:qat'], arabSpec).eligible).toBe(true);
  });

  it('places the target rotation confederation host first (hosts[0]) on cross-confederation World Cup turns', () => {
    const state = buildSeededWorldState(true);
    // Only TUN (CAF, max 60k -> cannot solo WC) + ESP/POR (UEFA) available -> forces cross-confederation bid
    const candidates = ['nt:senior:country:tun', 'nt:senior:country:esp', 'nt:senior:country:por'].map(
      (id) => state.nationalTeams![id],
    );

    const hosts = selectQualifiedTournamentHosts(state, 'competition:fifa-world-cup', candidates, createRng('caf-iberia'), {
      targetConfederation: 'CAF',
    });

    expect(hosts.length).toBeGreaterThanOrEqual(2);
    expect(hosts[0]).toBe('nt:senior:country:tun');
    expect(hosts).toContain('nt:senior:country:esp');
  });

  it('allows AUS+NZL on OFC turn after non-AUS AFC host, but blocks Australia back-to-back', () => {
    const state = buildSeededWorldState(true);
    const candidates = ['nt:senior:country:nzl', 'nt:senior:country:aus'].map((id) => state.nationalTeams![id]);

    const afterQatar = selectQualifiedTournamentHosts(state, 'competition:fifa-world-cup', candidates, createRng('ofc-1'), {
      targetConfederation: 'OFC',
      previousHostIds: ['nt:senior:country:qat'],
    });
    expect(afterQatar).toEqual(['nt:senior:country:nzl', 'nt:senior:country:aus']);

    const afterAustralia = selectQualifiedTournamentHosts(state, 'competition:fifa-world-cup', candidates, createRng('ofc-2'), {
      targetConfederation: 'OFC',
      previousHostIds: ['nt:senior:country:aus'],
    });
    expect(afterAustralia).toEqual([]);
  });

  it('falls back cleanly on club-less synthetic worlds without throwing', () => {
    const state = buildSeededWorldState(false);
    const uefa = Object.values(state.nationalTeams!).filter(
      (t) => t.tier === 'senior' && state.countries[t.countryId]?.confederation === 'UEFA',
    );
    const hosts = selectQualifiedTournamentHosts(state, 'competition:uefa-euro', uefa, createRng('synth-euro'));
    expect(hosts.length).toBeGreaterThanOrEqual(1);
    expect(hosts.length).toBeLessThanOrEqual(4);
  });

  it('covers every single country in countries.json in at least one GEOGRAPHIC_SUBREGIONS cluster', () => {
    const covered = new Set(GEOGRAPHIC_SUBREGIONS.flat());
    const missing = loadCountries()
      .map((c) => c.id)
      .filter((cid) => !covered.has(cid));
    expect(missing).toEqual([]);
  });
});
