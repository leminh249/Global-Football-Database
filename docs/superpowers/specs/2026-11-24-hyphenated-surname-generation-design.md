# Hyphenated Surname Generation Design (Realistic 3-Tier Model)

## Intent & Why
Enrich person name generation with realistic double-barrelled hyphenated surnames (e.g., `Callum Lewis-Potter`) grounded in real-world football and civil naming conventions — only generating them in countries where hyphenated surnames actually occur, at realistic prevalence tiers, while keeping countries with non-hyphenated or single-surname traditions clean (0%).

## Real-World 3-Tier Country Model
- **High tier (`14%`):** UK & Ireland (`eng`, `sco`, `wal`, `nir`, `irl`) + Anglophone Caribbean (`jam`, `tri`, `brb`, `grn`, `guy`, `skn`, `lca`, `vin`, `atg`, `bah`, `ber`, `dma`, `cay`, `aia`, `msr`, `tca`, `vgb`, `vir`, `blz`).
- **Medium tier (`6%`):** `usa`, `can`, `aus`, `nzl`.
- **Low tier (`3%`):** Western/Nordic Europe (`fra`, `bel`, `sui`, `ned`, `ger`, `aut`, `swe`, `den`, `nor`) + select Anglo/Franco-African & Pacific nations (`rsa`, `zim`, `gha`, `nga`, `civ`, `cmr`, `sen`, `cod`, `fij`, `ncl`, `tah`).
- **Excluded (`0%`):** Spain, Portugal & Latin America (space-separated dual surnames, not hyphenated), Italy, Poland, Eastern Europe, Balkans, Arab North Africa, and all of Asia except Australia (`family-first` pools like Vietnam/HK/Taiwan/Macau/Myanmar remain untouched).

## Club-Level Gate & Edge Cases
- Club squads (`generateSquad`, `generateYouthSquad`) and club staff (`generateClubStaff`) roll a club-level gate (`CLUB_HYPHENATED_SURNAME_GATE = 0.75`): ~25% of clubs disable hyphenated surnames completely (`allowHyphenatedSurname: false`), while enabled clubs use each person's own country tier rate.
- Referees, national staff, and youth intakes use each person's country tier rate directly.
- Never double-hyphenate surnames already containing `-`, never repeat the same surname (`Potter-Potter`), and never append a third space-separated surname to a naturalized player who already got a hyphenated surname.
- `lastName` holds `Lewis-Potter` so `displayName` (`Callum Lewis-Potter`) works across all UI views with zero UI changes.
