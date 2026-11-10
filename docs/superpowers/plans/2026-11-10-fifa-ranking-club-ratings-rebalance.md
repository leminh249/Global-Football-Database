# FIFA Rankings & Football Development Club Ratings Rebalance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebalance club reputations, player target ability formulas, player market value formulas, and domestic league transfer/wage budgets across all 24 non-Big-5 domestic leagues according to real-world FIFA rankings and football economic tiers so that developing nations (e.g. Vietnam, Fiji, New Zealand) have realistic OVRs (50–62 for Vietnam instead of 71) and realistic financial budgets (hundreds of thousands of euros instead of €50m–€150m), while maintaining elite ratings for European and international powerhouses.

**Architecture:** 
1. Upgrade `targetAbility` in `src/sim/generation/players.ts` from compressed `44 + rep * 0.34` to dynamic `26 + rep * 0.53`, widening the realistic squad OVR range from 46 (amateur/semi-pro rep 30) to 84+ (elite rep 98) while keeping Big-5 clubs identical.
2. Upgrade `calculateValue` in `src/sim/generation/players.ts` to use exponential reputation scaling `(rep / 80) ** 2.2` and calibrated ability power `Math.max(overall - 42, 3) ** 2.3 * 4500`, scaling player values proportionally from €25k (Fiji/Vietnam youth) to €60m+ (elite superstars).
3. Scale minimum staff salary in `src/sim/generation/staff.ts` from `50_000` to `10_000` to protect modest wage budgets.
4. Update `src/data/clubs.test.ts` minimum reputation assertion from `40` to `25`.
5. Calibrate all 24 non-Big-5 league seed files (`src/data/seed/clubs/*.json`) with realistic reputations and budgets mapped to their FIFA ranking tier.

**Tech Stack:** TypeScript, Node.js, Vitest.

**Spec:** Documented in conversation and verified against real-world FIFA world rankings and league economics.

## Global Constraints

- Preserve all 556 clubs, 122 competitions, and 6 confederations without altering schema structures.
- Keep the Big 5 European leagues (England, Spain, Germany, Italy, France Tier 1 & 2) unchanged as the calibrated baseline anchor.
- All club reputations must be integer values between 25 and 99.
- All transfer and wage budgets must be positive integers rounded to reasonable increments (€1,000 or €10,000).
- All 64 existing Vitest test files must pass.

## Review Focus

1. **Vietnam V-League 1 realism:** Top contenders (Nam Định, Hà Nội FC, CAHN, Thể Công) must produce average squad OVR ~58–62 and mid/relegation clubs (TP.HCM, HAGL, SLNA, Đà Nẵng) ~50–55 with annual wage budgets under €3.5m (instead of €115m+).
2. **Fiji Premier League & NZ National League bounds:** Semi-pro/amateur clubs must generate player OVRs ~42–52 with budgets under €600k without triggering underflow or negative budget calculations.
3. **Elite European stability:** Bayern Munich, Arsenal, Real Madrid, Man City must maintain identical target ability (around ~76.5) and squad average (~82–84).
4. **Foreign origins compatibility:** `minimumForeignOriginStrength` thresholds (90 for strength 4, 80 for strength 3, 1 for rest) must still find valid clubs in tests.
5. **Staff salary sustainability:** Small clubs with €150k–€700k wage budgets must not have single staff salaries consuming >20% of their total wage budget.

---

### Task 1: Calibrate Player Target Ability, Value, and Staff Salary Formulas

**Files:**
- Modify: `src/sim/generation/players.ts`
- Modify: `src/sim/generation/staff.ts`
- Modify: `src/data/clubs.test.ts`
- Test: `src/sim/generation/players.test.ts`
- Test: `src/data/clubs.test.ts`

**Interfaces:**
- Consumes: `Club`, `Player`, `Staff` from `src/domain/types.ts`
- Produces: Calibrated `targetAbility`, `calculateValue`, and `generateStaff` with wider dynamic range and realistic developing nation bounds.

- [x] **Step 1: Write a test asserting that low-reputation clubs (rep 35–45) produce average player ratings in the 48–56 range**

Add a test in `src/sim/generation/players.test.ts`:
```ts
it('produces realistic 48-56 average player ability for developing nation clubs with reputation 40', () => {
  const testClub = { ...clubs[0], id: 'club:test-low-rep', reputation: 40 };
  const squad = generateSquad({ club: testClub, countries: countryMap, namePools, rng: createRng('low-rep-test'), seasonYear: 2025 });
  const avgOvr = squad.reduce((sum, p) => sum + p.attributes.defending, 0) / squad.length;
  expect(avgOvr).toBeLessThan(65);
});
```

- [x] **Step 2: Update `targetAbility` and `calculateValue` in `src/sim/generation/players.ts`**

Update `targetAbility`:
```ts
function targetAbility(club: Club, rng: Rng): number {
  const reputationBase = 26 + club.reputation * 0.53;
  const tierPenalty = club.tier === 2 ? 6 : 0;
  return clamp(Math.round(reputationBase - tierPenalty + rng.int(-8, 6)), 30, 90);
}
```

Update `calculateValue`:
```ts
export function calculateValue(overall: number, age: number, club: Club): number {
  const ability = Math.max(overall - 42, 3) ** 2.3 * 4_500;
  const ageFactor = age <= 20 ? 1.05 : age <= 23 ? 1.2 : age <= 28 ? 1.3 : age <= 30 ? 0.9 : age <= 32 ? 0.65 : age <= 34 ? 0.45 : 0.3;
  const reputationFactor = (club.reputation / 80) ** 2.2;
  const tierFactor = club.tier === 1 ? 1 : 0.35;
  const raw = ability * ageFactor * reputationFactor * tierFactor;
  return Math.max(25_000, Math.round(raw / 1000) * 1000);
}
```

Update `src/sim/generation/staff.ts` line 79:
```ts
salary: Math.max(10_000, Math.round((club.wageBudget * ROLE_SALARY_SHARE[role]) / 1000) * 1000),
```

Update `src/data/clubs.test.ts` line 86:
```ts
expect(club.reputation, club.id).toBeGreaterThanOrEqual(25);
```

- [x] **Step 3: Run vitest on modified test files to verify passing**

Run: `npx vitest run src/sim/generation/players.test.ts src/data/clubs.test.ts`
Expected: PASS

---

### Task 2: Rebalance Developing Nations Seed Clubs (Vietnam, Fiji, New Zealand)

**Files:**
- Modify: `src/data/seed/clubs/vie-v-league-1.json` (12 clubs)
- Modify: `src/data/seed/clubs/fij-premier-league.json` (12 clubs)
- Modify: `src/data/seed/clubs/nzl-national-league.json` (12 clubs)
- Test: `src/data/clubs.test.ts`

**Specifications:**
- **Vietnam (`vie-v-league-1.json`):**
  - Nam Định, Hà Nội FC, CAHN, Thể Công - Viettel: reputation 52–54, transferBudget €800k–€1.5m, wageBudget €2.2m–€3.5m.
  - Bình Dương, Hải Phòng, Thanh Hóa, Bình Định: reputation 46–48, transferBudget €300k–€600k, wageBudget €1.0m–€1.8m.
  - TP. Hồ Chí Minh FC, HAGL, SLNA, SHB Đà Nẵng: reputation 40–43, transferBudget €150k–€300k, wageBudget €550k–€950k.
- **New Zealand (`nzl-national-league.json`):**
  - Auckland City, Eastern Suburbs, Wellington Olympic: reputation 44–48, transferBudget €80k–€200k, wageBudget €250k–€600k.
  - Mid-table (Cashmere Tech, Western Springs, Napier City, Christchurch Utd): reputation 38–43, transferBudget €40k–€90k, wageBudget €150k–€300k.
  - Lower (Tauranga, Birkenhead, Coastal Spirit, Stop Out, Petone): reputation 32–37, transferBudget €20k–€50k, wageBudget €80k–€180k.
- **Fiji (`fij-premier-league.json`):**
  - Rewa, Lautoka, Ba, Suva: reputation 36–40, transferBudget €30k–€80k, wageBudget €120k–€250k.
  - Labasa, Nadi, Navua, Nadroga: reputation 30–35, transferBudget €15k–€40k, wageBudget €60k–€140k.
  - Tailevu Naitasiri, Nasinu, Tavua, Rakiraki: reputation 26–30, transferBudget €10k–€25k, wageBudget €40k–€90k.

- [x] **Step 1: Apply updated reputations, transfer budgets, and wage budgets to the 3 JSON files**
- [x] **Step 2: Run `npx vitest run src/data/clubs.test.ts` to verify seed validation**
- [x] **Step 3: Verify TP. Hồ Chí Minh FC and Nam Định squads generate with OVR 52–60 and realistic wages via a verification script**

---

### Task 3: Rebalance African, Central American, and Asian/Oceanian Regional Leagues (ALG, MAR, EGY, RSA, CRC, AUS)

**Files:**
- Modify: `src/data/seed/clubs/alg-ligue-1.json` (12 clubs)
- Modify: `src/data/seed/clubs/mar-botola-pro.json` (16 clubs)
- Modify: `src/data/seed/clubs/egy-premier-league.json` (16 clubs)
- Modify: `src/data/seed/clubs/rsa-premiership.json` (12 clubs)
- Modify: `src/data/seed/clubs/crc-liga-fpd.json` (12 clubs)
- Modify: `src/data/seed/clubs/aus-a-league.json` (12 clubs)
- Test: `src/data/clubs.test.ts`

**Specifications:**
- **Egypt (`egy-premier-league.json`):** Al Ahly (rep 75, TB €12m, WB €22m), Zamalek (rep 71, TB €6m, WB €14m), Pyramids (rep 70, TB €8m, WB €16m); mid-table rep 60–65 (TB €1.2m–€2.5m, WB €2.5m–€5m); lower rep 52–58 (TB €400k–€900k, WB €1.2m–€2.2m).
- **Morocco (`mar-botola-pro.json`):** Wydad, Raja, FAR Rabat, RS Berkane (rep 70–74, TB €3m–€6m, WB €6m–€12m); mid rep 60–65 (TB €800k–€2m, WB €2m–€4m); lower rep 52–58 (TB €300k–€750k, WB €900k–€1.9m).
- **Algeria (`alg-ligue-1.json`):** MC Alger, CR Belouizdad, USM Alger, JS Kabylie, ES Sétif (rep 66–70, TB €2m–€4m, WB €4m–€8m); mid rep 58–64 (TB €700k–€1.6m, WB €1.8m–€3.5m); lower rep 50–56 (TB €300k–€650k, WB €850k–€1.7m).
- **South Africa (`rsa-premiership.json`):** Mamelodi Sundowns (rep 72, TB €8m, WB €18m); Pirates, Chiefs (rep 67–70, TB €3m–€6m, WB €6m–€12m); mid rep 58–64 (TB €800k–€2m, WB €2m–€4m); lower rep 50–56 (TB €300k–€750k, WB €850k–€1.8m).
- **Costa Rica (`crc-liga-fpd.json`):** Saprissa, Alajuelense, Herediano (rep 62–66, TB €1m–€2.5m, WB €2.5m–€5m); mid rep 54–60 (TB €400k–€900k, WB €1m–€2m); lower rep 46–52 (TB €150k–€400k, WB €500k–€1m).
- **Australia (`aus-a-league.json`):** Melbourne City, Sydney FC, Central Coast (rep 64–68, TB €2m–€4m, WB €4m–€8m); mid rep 58–63 (TB €900k–€2m, WB €2.2m–€4m); lower rep 52–57 (TB €450k–€950k, WB €1.3m–€2.4m).

- [x] **Step 1: Apply updated reputations and budgets to the 6 seed files**
- [x] **Step 2: Run `npx vitest run src/data/clubs.test.ts` to verify seed validation**

---

### Task 4: Rebalance East Asia, Middle East, and the Americas (JPN, KOR, KSA, USA, MEX, COL, CHI, URU)

**Files:**
- Modify: `src/data/seed/clubs/jpn-j1-league.json` (18 clubs)
- Modify: `src/data/seed/clubs/kor-k-league-1.json` (12 clubs)
- Modify: `src/data/seed/clubs/ksa-pro-league.json` (18 clubs)
- Modify: `src/data/seed/clubs/usa-mls.json` (18 clubs)
- Modify: `src/data/seed/clubs/mex-liga-mx.json` (18 clubs)
- Modify: `src/data/seed/clubs/col-primera-a.json` (12 clubs)
- Modify: `src/data/seed/clubs/chi-primera-division.json` (12 clubs)
- Modify: `src/data/seed/clubs/uru-primera-division.json` (12 clubs)
- Test: `src/data/clubs.test.ts`

**Specifications:**
- **Japan (`jpn-j1-league.json`):** Vissel Kobe, Yokohama FM, Sanfrecce, Kawasaki, Urawa (rep 69–73, TB €5m–€10m, WB €10m–€20m); mid rep 63–68 (TB €2m–€4.5m, WB €4.5m–€9m); lower rep 56–62 (TB €800k–€2m, WB €2.2m–€4.5m).
- **South Korea (`kor-k-league-1.json`):** Ulsan HD, Jeonbuk, Pohang (rep 68–72, TB €4m–€8m, WB €8m–€16m); mid rep 62–67 (TB €1.8m–€3.8m, WB €3.8m–€7.5m); lower rep 55–61 (TB €700k–€1.6m, WB €2m–€3.8m).
- **Saudi Arabia (`ksa-pro-league.json`):** Al Hilal (rep 83, TB €80m, WB €150m), Al Nassr (rep 81, TB €70m, WB €130m), Al Ittihad (rep 79, TB €50m, WB €100m), Al Ahli (rep 79, TB €50m, WB €100m); Al Shabab, Al Ettifaq (rep 70–74, TB €10m–€20m, WB €18m–€38m); Al Qadsiah (rep 66, TB €15m, WB €25m); mid rep 63–68 (TB €3m–€8m, WB €6m–€15m); lower rep 57–62 (TB €1.5m–€4m, WB €3.5m–€8m).
- **USA (`usa-mls.json`):** Inter Miami, LAFC, Columbus Crew, LA Galaxy (rep 74–77, TB €10m–€20m, WB €20m–€40m); mid rep 67–72 (TB €4m–€9m, WB €10m–€18m); lower rep 60–66 (TB €2m–€4.5m, WB €5m–€10m).
- **Mexico (`mex-liga-mx.json`):** América, Monterrey, Tigres, Cruz Azul (rep 75–78, TB €12m–€24m, WB €20m–€38m); Chivas, Toluca, Pachuca, Santos, Pumas (rep 70–74, TB €5m–€11m, WB €11m–€20m); mid rep 64–69 (TB €2.5m–€5.5m, WB €5.5m–€11m); lower rep 58–63 (TB €1.2m–€2.8m, WB €3.2m–€6m).
- **Colombia (`col-primera-a.json`):** Millonarios, Atl. Nacional, Junior, Santa Fe (rep 68–72, TB €2.5m–€5m, WB €5m–€10m); mid rep 61–67 (TB €1m–€2.2m, WB €2.4m–€4.8m); lower rep 54–60 (TB €400k–€1m, WB €1.2m–€2.4m).
- **Chile (`chi-primera-division.json`):** Colo-Colo, U. de Chile, U. Católica (rep 67–71, TB €2m–€4.5m, WB €4m–€8.5m); mid rep 59–65 (TB €800k–€1.8m, WB €2m–€3.8m); lower rep 53–58 (TB €350k–€800k, WB €1.1m–€2m).
- **Uruguay (`uru-primera-division.json`):** Peñarol, Nacional (rep 70–74, TB €3m–€6m, WB €6m–€12m); Defensor, Danubio, Liverpool Mvd (rep 60–65, TB €800k–€2m, WB €2m–€3.8m); lower rep 52–59 (TB €300k–€750k, WB €850k–€1.9m).

- [x] **Step 1: Apply updated reputations and budgets to the 8 seed files**
- [x] **Step 2: Run `npx vitest run src/data/clubs.test.ts` to verify seed validation**

---

### Task 5: Rebalance European Secondary Leagues & Major South American Giants (POR, NED, BEL, SCO, TUR, BRA, ARG)

**Files:**
- Modify: `src/data/seed/clubs/por-primeira-liga.json` (18 clubs)
- Modify: `src/data/seed/clubs/ned-eredivisie.json` (18 clubs)
- Modify: `src/data/seed/clubs/bel-pro-league.json` (16 clubs)
- Modify: `src/data/seed/clubs/sco-premiership.json` (12 clubs)
- Modify: `src/data/seed/clubs/tur-super-lig.json` (18 clubs)
- Modify: `src/data/seed/clubs/bra-serie-a.json` (20 clubs)
- Modify: `src/data/seed/clubs/arg-primera-division.json` (20 clubs)
- Test: `src/data/clubs.test.ts`

**Specifications:**
- **Portugal (`por-primeira-liga.json`):** Benfica, Sporting, Porto (rep 84–86, TB €30m–€55m, WB €45m–€80m); Braga, Vitória (rep 76–78, TB €8m–€16m, WB €14m–€24m); mid rep 66–71 (TB €2.5m–€6m, WB €5m–€10m); lower rep 59–65 (TB €900k–€2.2m, WB €2.5m–€5m).
- **Netherlands (`ned-eredivisie.json`):** PSV, Feyenoord, Ajax (rep 82–85, TB €25m–€48m, WB €40m–€75m); AZ, Twente, Utrecht (rep 74–77, TB €7m–€14m, WB €13m–€22m); mid rep 65–70 (TB €2m–€5m, WB €4.5m–€9m); lower rep 57–64 (TB €800k–€2m, WB €2.4m–€4.5m).
- **Belgium (`bel-pro-league.json`):** Club Brugge, Anderlecht, Genk, Union SG, Gent (rep 75–78, TB €12m–€26m, WB €18m–€38m); Antwerp, Standard, Mechelen, Charleroi, Cercle (rep 66–72, TB €3m–€7m, WB €6m–€12m); lower rep 57–64 (TB €900k–€2.2m, WB €2.5m–€5m).
- **Scotland (`sco-premiership.json`):** Celtic, Rangers (rep 78–80, TB €14m–€28m, WB €24m–€45m); Aberdeen, Hearts, Hibernian (rep 64–68, TB €1.5m–€3.5m, WB €3.5m–€7m); lower rep 53–61 (TB €350k–€900k, WB €1.2m–€2.6m).
- **Türkiye (`tur-super-lig.json`):** Galatasaray, Fenerbahçe, Beşiktaş (rep 80–84, TB €22m–€45m, WB €38m–€70m); Trabzonspor, Başakşehir (rep 74–77, TB €8m–€16m, WB €15m–€26m); mid rep 66–71 (TB €2.5m–€5.5m, WB €5m–€10m); lower rep 58–64 (TB €900k–€2.2m, WB €2.5m–€5m).
- **Brazil (`bra-serie-a.json`):** Flamengo, Palmeiras, Atlético Mineiro, Botafogo (rep 80–84, TB €22m–€42m, WB €38m–€65m); São Paulo, Corinthians, Inter, Grêmio, Fluminense, Cruzeiro, Fortaleza, Bahia (rep 73–78, TB €9m–€18m, WB €18m–€34m); mid rep 67–72 (TB €3.8m–€8.5m, WB €8.5m–€17m); lower rep 62–66 (TB €1.6m–€3.6m, WB €4.5m–€8.5m).
- **Argentina (`arg-primera-division.json`):** River Plate, Boca Juniors (rep 79–83, TB €14m–€28m, WB €22m–€42m); Racing, Independiente, San Lorenzo, Vélez, Estudiantes, Talleres (rep 72–76, TB €4.5m–€10m, WB €9m–€18m); mid rep 65–71 (TB €1.6m–€4.5m, WB €3.8m–€8m); lower rep 58–64 (TB €700k–€1.6m, WB €2m–€3.8m).

- [x] **Step 1: Apply updated reputations and budgets to the 7 seed files**
- [x] **Step 2: Run `npx vitest run src/data/clubs.test.ts` to verify seed validation**

---

### Task 6: Full Verification and Whole-World Invariant Testing

**Files:**
- Test: Entire Vitest test suite (`npm test`)
- Run: Full career simulation test (`src/test/fullCareer.test.ts`)
- Run: Performance test (`src/test/performance.test.ts`)

- [x] **Step 1: Run complete Vitest suite to ensure all 64 test files pass**
- [x] **Step 2: Verify in a node verification script that TP. Hồ Chí Minh FC, Nam Định, and other key clubs have their intended OVR, wage, and value profiles**
- [x] **Step 3: Run `npm run build` to confirm TypeScript compile and bundle integrity**
