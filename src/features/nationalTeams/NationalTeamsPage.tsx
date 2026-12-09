import ArrowDown from 'lucide-react/icons/arrow-down';
import ArrowUp from 'lucide-react/icons/arrow-up';
import Globe from 'lucide-react/icons/globe';
import Minus from 'lucide-react/icons/minus';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Flag,
  FormBadge,
  NationalTeamLogo,
  OvrBadge,
  StrengthTierBadge,
} from '../../components/domain';
import { Card, EmptyState, Input, PageHeader, Select } from '../../components/ui';
import { cn } from '../../domain/format';
import { getOverallRating } from '../../domain/ratings';
import type {
  Confederation,
  NationalTeam,
  NationalTeamStrengthTier,
  NationalTeamTier,
  Player,
} from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import { getCountryDisplay } from '../display';

const CONFEDERATIONS: Array<Confederation | 'ALL'> = [
  'ALL', 'UEFA', 'CONMEBOL', 'CONCACAF', 'CAF', 'AFC', 'OFC',
];

const STRENGTH_TIERS: Array<NationalTeamStrengthTier | 'ALL'> = [
  'ALL', 'strong', 'average', 'weak',
];

function squadAverageOvr(
  nt: NationalTeam,
  players: Record<string, Player>,
): number | null {
  if (nt.squadPlayerIds.length === 0) return null;
  let sum = 0;
  let count = 0;
  for (const id of nt.squadPlayerIds) {
    const p = players[id];
    if (!p) continue;
    sum += getOverallRating(p);
    count += 1;
  }
  return count > 0 ? Math.round(sum / count) : null;
}

export function NationalTeamsPage() {
  const career = useCareerStore((s) => s.career);
  const [tier, setTier] = useState<NationalTeamTier>('senior');
  const [confederation, setConfederation] = useState<Confederation | 'ALL'>('ALL');
  const [strengthTier, setStrengthTier] = useState<NationalTeamStrengthTier | 'ALL'>('ALL');
  const [activeOnly, setActiveOnly] = useState(false);
  const [query, setQuery] = useState('');

  const rows = useMemo(() => {
    if (!career?.nationalTeams) return [];
    const q = query.trim().toLowerCase();
    return Object.values(career.nationalTeams)
      .filter((nt) => {
        if (nt.tier !== tier) return false;
        if (activeOnly && !nt.active) return false;
        const country = career.countries[nt.countryId];
        if (!country) return false;
        if (confederation !== 'ALL' && country.confederation !== confederation) return false;
        if (strengthTier !== 'ALL' && nt.strengthTier !== strengthTier) return false;
        if (q && !country.name.toLowerCase().includes(q) && !country.code.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.fifaRank - b.fifaRank || a.countryId.localeCompare(b.countryId));
  }, [career, tier, confederation, strengthTier, activeOnly, query]);

  if (!career) {
    return (
      <EmptyState
        title="No active world"
        description="Start or load a world to browse National Teams and live FIFA Rankings."
      />
    );
  }

  const totalActive = Object.values(career.nationalTeams ?? {}).filter(
    (nt) => nt.tier === tier && nt.active,
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="National Teams & FIFA Rankings"
        description={`${totalActive} active ${tier === 'u20' ? 'U20' : 'senior'} national teams across 211 FIFA member associations.`}
        actions={
          <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1">
            {(['senior', 'u20'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTier(t)}
                className={cn(
                  'rounded-md px-3 py-1.5 text-xs font-semibold transition-colors',
                  tier === t
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--muted)] hover:text-[var(--text)]',
                )}
              >
                {t === 'senior' ? 'Senior NT' : 'U20 NT'}
              </button>
            ))}
          </div>
        }
      />

      <Card className="p-4">
        <div className="grid items-end gap-3 md:grid-cols-4">
          <Input
            label="Search nation"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search country..."
            aria-label="Search national teams"
          />

          <Select
            label="Confederation"
            value={confederation}
            onChange={(e) => setConfederation(e.target.value as Confederation | 'ALL')}
            aria-label="Filter by confederation"
          >
            {CONFEDERATIONS.map((c) => (
              <option key={c} value={c}>
                {c === 'ALL' ? 'All Confederations' : c}
              </option>
            ))}
          </Select>

          <Select
            label="Strength tier"
            value={strengthTier}
            onChange={(e) => setStrengthTier(e.target.value as NationalTeamStrengthTier | 'ALL')}
            aria-label="Filter by strength tier"
          >
            {STRENGTH_TIERS.map((s) => (
              <option key={s} value={s}>
                {s === 'ALL' ? 'All Tiers' : s.charAt(0).toUpperCase() + s.slice(1)}
              </option>
            ))}
          </Select>

          <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/40 px-3 text-xs font-medium text-[var(--text)]">
            <input
              type="checkbox"
              checked={activeOnly}
              onChange={(e) => setActiveOnly(e.target.checked)}
              className="rounded border-[var(--border)] accent-[var(--accent)]"
            />
            Active squads only (≥ 21 players)
          </label>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-[var(--muted)]">
            <Globe className="mx-auto mb-2 h-6 w-6 opacity-60" />
            No national teams match your filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-2)]/50 text-xs uppercase tracking-wider text-[var(--muted)]">
                <tr>
                  <th className="px-4 py-3">Rank</th>
                  <th className="px-4 py-3">Δ</th>
                  <th className="px-4 py-3">Nation</th>
                  <th className="px-4 py-3">Confed</th>
                  <th className="px-4 py-3 text-center">OVR</th>
                  <th className="px-4 py-3 text-right">FIFA Pts</th>
                  <th className="px-4 py-3">Tier</th>
                  <th className="px-4 py-3">Head Coach</th>
                  <th className="px-4 py-3">Form</th>
                  <th className="px-4 py-3 text-right">Squad</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]/60">
                {rows.map((nt) => {
                  const country = career.countries[nt.countryId];
                  const coach = nt.headCoachId ? career.staff[nt.headCoachId] : undefined;
                  const delta = nt.previousFifaRank - nt.fifaRank;
                  const avgOvr = squadAverageOvr(nt, career.players);
                  return (
                    <tr
                      key={nt.id}
                      className="transition-colors hover:bg-[var(--surface-2)]/40"
                    >
                      <td className="px-4 py-2.5 font-semibold tabular-nums text-[var(--text)]">
                        #{nt.fifaRank}
                      </td>
                      <td className="px-4 py-2.5 text-xs tabular-nums">
                        {delta > 0 ? (
                          <span className="inline-flex items-center gap-0.5 text-emerald-400">
                            <ArrowUp className="h-3 w-3" />
                            {delta}
                          </span>
                        ) : delta < 0 ? (
                          <span className="inline-flex items-center gap-0.5 text-rose-400">
                            <ArrowDown className="h-3 w-3" />
                            {Math.abs(delta)}
                          </span>
                        ) : (
                          <span className="inline-flex items-center text-[var(--muted)]">
                            <Minus className="h-3 w-3" />
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <Link
                          to={`/national-teams/${nt.id}`}
                          className="inline-flex items-center gap-2.5 font-medium text-[var(--text)] hover:text-[var(--accent)]"
                        >
                          <NationalTeamLogo country={country} tier={nt.tier} size={28} />
                          <span>
                            {country?.name ?? nt.countryId}
                            {nt.tier === 'u20' ? ' U20' : ''}
                          </span>
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-[var(--muted)]">
                        {country?.confederation ?? '—'}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        {avgOvr !== null ? (
                          <OvrBadge value={avgOvr} size="sm" />
                        ) : (
                          <span className="text-xs text-[var(--muted)]">—</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-[var(--text)]">
                        {nt.fifaPoints.toFixed(1)}
                      </td>
                      <td className="px-4 py-2.5">
                        <StrengthTierBadge tier={nt.strengthTier} />
                      </td>
                      <td className="px-4 py-2.5 text-xs">
                        {coach ? (
                          <Link
                            to={`/staff/${coach.id}`}
                            className="inline-flex items-center gap-1.5 text-[var(--text)] hover:text-[var(--accent)]"
                          >
                            <Flag country={getCountryDisplay(career, coach.nationalityId)} width={20} />
                            <span>{coach.fullName}</span>
                          </Link>
                        ) : (
                          <span className="text-[var(--muted)]">—</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-1">
                          {nt.form.length > 0 ? (
                            nt.form.map((r, i) => <FormBadge key={`${nt.id}-f-${i}`} result={r} />)
                          ) : (
                            <span className="text-xs text-[var(--muted)]">—</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right text-xs tabular-nums text-[var(--muted)]">
                        {nt.active ? `${nt.squadPlayerIds.length}` : 'Inactive'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
