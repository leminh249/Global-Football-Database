import { CalendarDays, Trophy, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ClubLogo,
  Flag,
  FormBadge,
  NationalTeamLogo,
  OvrBadge,
  PositionBadge,
  StrengthTierBadge,
} from '../../components/domain';
import { Card, EmptyState } from '../../components/ui';
import { cn, formatRating } from '../../domain/format';
import { getOverallRating } from '../../domain/ratings';
import { currentSeason } from '../../domain/selectors';
import { nationalTeamIdFor, resolveTeamInfo } from '../../domain/teams';
import type { Player } from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import { getCountryDisplay } from '../display';

type Tab = 'squad' | 'fixtures' | 'honors';

function averageOf(values: number[]): number | null {
  if (values.length === 0) return null;
  return Math.round(values.reduce((acc, v) => acc + v, 0) / values.length);
}

function fitnessTone(fitness: number): { pill: string; bar: string } {
  if (fitness >= 85) {
    return {
      pill: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
      bar: 'bg-emerald-400',
    };
  }
  if (fitness >= 70) {
    return {
      pill: 'border-sky-500/35 bg-sky-500/15 text-sky-300',
      bar: 'bg-sky-400',
    };
  }
  if (fitness >= 55) {
    return {
      pill: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
      bar: 'bg-amber-400',
    };
  }
  return {
    pill: 'border-rose-500/35 bg-rose-500/15 text-rose-300',
    bar: 'bg-rose-400',
  };
}

function formTone(form: number): { pill: string; bar: string } {
  if (form >= 7.5) {
    return {
      pill: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
      bar: 'bg-emerald-400',
    };
  }
  if (form >= 6.5) {
    return {
      pill: 'border-sky-500/35 bg-sky-500/15 text-sky-300',
      bar: 'bg-sky-400',
    };
  }
  if (form >= 5.5) {
    return {
      pill: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
      bar: 'bg-amber-400',
    };
  }
  return {
    pill: 'border-rose-500/35 bg-rose-500/15 text-rose-300',
    bar: 'bg-rose-400',
  };
}

function FormMeter({ form }: { form: number }) {
  const value = Math.min(10, Math.max(0, form));
  const tone = formTone(value);
  const label =
    value >= 7.5 ? 'Excellent' : value >= 6.5 ? 'Good' : value >= 5.5 ? 'Average' : 'Poor';

  return (
    <span
      role="img"
      aria-label={`Form ${formatRating(value)} out of 10, ${label}`}
      title={`Form ${formatRating(value)}/10 — ${label}`}
      className="inline-flex items-center gap-2"
    >
      <span
        className={cn(
          'inline-flex min-w-10 items-center justify-center rounded border px-1.5 py-0.5 text-xs font-semibold tabular-nums',
          tone.pill,
        )}
      >
        {formatRating(value)}
      </span>
      <span
        aria-hidden="true"
        className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-[var(--surface-2)] sm:block"
      >
        <span
          className={cn('block h-full rounded-full', tone.bar)}
          style={{ width: `${value * 10}%` }}
        />
      </span>
    </span>
  );
}

function computeSectorRatings(players: Player[]) {
  const ovrs = players.map(getOverallRating);
  const att = players.filter((p) => ['LW', 'RW', 'ST'].includes(p.position)).map(getOverallRating);
  const mid = players.filter((p) => ['DM', 'CM', 'AM'].includes(p.position)).map(getOverallRating);
  const def = players.filter((p) => ['GK', 'CB', 'LB', 'RB'].includes(p.position)).map(getOverallRating);
  const avgForm =
    players.length > 0
      ? players.reduce((acc, p) => acc + p.form, 0) / players.length
      : null;
  const avgFitness =
    players.length > 0
      ? Math.round(players.reduce((acc, p) => acc + p.fitness, 0) / players.length)
      : null;

  return {
    overall: averageOf(ovrs),
    attack: averageOf(att),
    midfield: averageOf(mid),
    defense: averageOf(def),
    avgForm,
    avgFitness,
  };
}

export function NationalTeamPage() {
  const { nationalTeamId } = useParams<{ nationalTeamId: string }>();
  const career = useCareerStore((s) => s.career);
  const [tab, setTab] = useState<Tab>('squad');

  const nt = nationalTeamId ? career?.nationalTeams?.[nationalTeamId] : undefined;
  const country = nt ? career?.countries[nt.countryId] : undefined;

  const squadPlayers = useMemo(() => {
    if (!career || !nt) return [];
    return nt.squadPlayerIds
      .map((id) => career.players[id])
      .filter(Boolean)
      .sort((a, b) => getOverallRating(b) - getOverallRating(a));
  }, [career, nt]);

  const ratings = useMemo(() => computeSectorRatings(squadPlayers), [squadPlayers]);

  const teamFixtures = useMemo(() => {
    if (!career || !nt) return [];
    const season = currentSeason(career);
    return season.fixtures
      .filter((f) => f.homeClubId === nt.id || f.awayClubId === nt.id)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [career, nt]);

  const recentMatches = useMemo(
    () => teamFixtures.filter((f) => f.status === 'completed').slice(-5).reverse(),
    [teamFixtures],
  );

  if (!career || !nt || !country) {
    return (
      <EmptyState
        title="National team not found"
        description="This national team does not exist in the current world."
      />
    );
  }

  const headCoach = nt.headCoachId ? career.staff[nt.headCoachId] : undefined;
  const assistant = nt.assistantCoachId ? career.staff[nt.assistantCoachId] : undefined;
  const otherTier = nt.tier === 'senior' ? 'u20' : 'senior';
  const otherNtId = nationalTeamIdFor(nt.countryId, otherTier);
  const otherNt = career.nationalTeams?.[otherNtId];

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-4">
            <NationalTeamLogo country={country} tier={nt.tier} size={64} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
                  {country.name}
                  {nt.tier === 'u20' ? ' U20' : ''}
                </h1>
                <StrengthTierBadge tier={nt.strengthTier} />
              </div>

              <p className="mt-1 text-sm text-[var(--muted)]">
                {country.confederation} · FIFA Rank{' '}
                <strong className="tabular-nums text-[var(--text)]">#{nt.fifaRank}</strong> (
                <span className="tabular-nums">{nt.fifaPoints.toFixed(1)}</span> pts) ·{' '}
                {nt.active
                  ? `${nt.squadPlayerIds.length} called-up players`
                  : 'Inactive (< 21 eligible players)'}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[var(--muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <span>Head Coach:</span>
                  {headCoach ? (
                    <Link
                      to={`/staff/${headCoach.id}`}
                      className="inline-flex items-center gap-1.5 font-medium text-[var(--text)] hover:text-[var(--accent)]"
                    >
                      <Flag country={getCountryDisplay(career, headCoach.nationalityId)} width={20} />
                      <span>{headCoach.fullName}</span>
                    </Link>
                  ) : (
                    <span>Vacant</span>
                  )}
                </span>

                <span className="inline-flex items-center gap-1.5">
                  <span>Assistant Manager:</span>
                  {assistant ? (
                    <Link
                      to={`/staff/${assistant.id}`}
                      className="inline-flex items-center gap-1.5 font-medium text-[var(--text)] hover:text-[var(--accent)]"
                    >
                      <Flag country={getCountryDisplay(career, assistant.nationalityId)} width={20} />
                      <span>{assistant.fullName}</span>
                    </Link>
                  ) : (
                    <span>Vacant</span>
                  )}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {ratings.overall !== null ? (
              <div className="flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/50 px-3.5 py-2">
                <div className="flex flex-col items-center gap-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                    OVR
                  </span>
                  <OvrBadge value={ratings.overall} size="md" />
                </div>
                {ratings.attack !== null ? (
                  <div className="flex flex-col items-center gap-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                      ATT
                    </span>
                    <OvrBadge value={ratings.attack} size="sm" />
                  </div>
                ) : null}
                {ratings.midfield !== null ? (
                  <div className="flex flex-col items-center gap-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                      MID
                    </span>
                    <OvrBadge value={ratings.midfield} size="sm" />
                  </div>
                ) : null}
                {ratings.defense !== null ? (
                  <div className="flex flex-col items-center gap-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                      DEF
                    </span>
                    <OvrBadge value={ratings.defense} size="sm" />
                  </div>
                ) : null}
              </div>
            ) : null}

            {otherNt ? (
              <Link
                to={`/national-teams/${otherNt.id}`}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs font-semibold text-[var(--text)] transition-colors hover:border-[var(--accent)]"
              >
                Switch to {otherTier === 'u20' ? 'U20 Squad' : 'Senior Squad'}
              </Link>
            ) : null}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border)] pt-4">
          <div className="flex flex-wrap items-center gap-5 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-medium text-[var(--muted)]">Recent Form</span>
              {nt.form.length > 0 ? (
                <span className="inline-flex items-center gap-1">
                  {nt.form.map((r, i) => (
                    <FormBadge key={i} result={r} />
                  ))}
                </span>
              ) : (
                <span className="text-[var(--muted)]">No matches yet</span>
              )}
            </div>

            {ratings.avgForm !== null ? (
              <div className="flex items-center gap-2">
                <span className="font-medium text-[var(--muted)]">Avg Form</span>
                <FormMeter form={ratings.avgForm} />
              </div>
            ) : null}

            {ratings.avgFitness !== null ? (
              <div className="flex items-center gap-2">
                <span className="font-medium text-[var(--muted)]">Avg Fitness</span>
                <span
                  className={cn(
                    'inline-flex items-center rounded border px-1.5 py-0.5 text-xs font-semibold tabular-nums',
                    fitnessTone(ratings.avgFitness).pill,
                  )}
                >
                  {ratings.avgFitness}%
                </span>
              </div>
            ) : null}
          </div>

          {recentMatches.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              {recentMatches.slice(0, 3).map((m) => {
                const isHome = m.homeClubId === nt.id;
                const oppId = isHome ? m.awayClubId : m.homeClubId;
                const opp = resolveTeamInfo(career, oppId);
                const myScore = isHome ? m.homeScore : m.awayScore;
                const oppScore = isHome ? m.awayScore : m.homeScore;
                return (
                  <Link
                    key={m.id}
                    to={m.matchId ? `/matches/${m.matchId}` : '#'}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-2)]/60 px-2 py-1 text-xs text-[var(--text)] hover:border-[var(--accent)]/60"
                  >
                    <NationalTeamLogo country={opp?.country} tier={opp?.tier} size={20} />
                    <span className="font-medium">{opp?.shortName ?? oppId}</span>
                    <span className="font-semibold tabular-nums">
                      {myScore}–{oppScore}
                    </span>
                  </Link>
                );
              })}
            </div>
          ) : null}
        </div>
      </Card>

      <div className="flex items-center gap-2 border-b border-[var(--border)] pb-2">
        {(
          [
            { id: 'squad', label: `Squad (${squadPlayers.length})`, icon: Users },
            { id: 'fixtures', label: `Fixtures (${teamFixtures.length})`, icon: CalendarDays },
            { id: 'honors', label: `Honors (${nt.honors.length})`, icon: Trophy },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={cn(
              'inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
              tab === id
                ? 'bg-[var(--surface-2)] text-[var(--text)] ring-1 ring-[var(--accent)]/30'
                : 'text-[var(--muted)] hover:text-[var(--text)]',
            )}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {tab === 'squad' ? (
        <Card className="overflow-hidden">
          {squadPlayers.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--muted)]">
              No players currently called up.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-2)]/50 text-xs uppercase tracking-wider text-[var(--muted)]">
                  <tr>
                    <th className="px-4 py-3">Pos</th>
                    <th className="px-4 py-3">Player</th>
                    <th className="px-4 py-3">Club</th>
                    <th className="px-4 py-3 text-center">OVR</th>
                    <th className="px-4 py-3 text-center">Form</th>
                    <th className="px-4 py-3">Fitness</th>
                    <th className="px-4 py-3 text-right">Caps</th>
                    <th className="px-4 py-3 text-right">Goals</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]/60">
                  {squadPlayers.map((p) => {
                    const club = p.clubId ? career.clubs[p.clubId] : undefined;
                    const caps = nt.tier === 'u20' ? (p.u20Caps ?? 0) : (p.internationalCaps ?? 0);
                    const goals = nt.tier === 'u20' ? (p.u20Goals ?? 0) : (p.internationalGoals ?? 0);
                    const fit = Math.round(p.fitness);
                    const fitStyle = fitnessTone(fit);

                    return (
                      <tr key={p.id} className="transition-colors hover:bg-[var(--surface-2)]/40">
                        <td className="px-4 py-2.5">
                          <PositionBadge position={p.position} />
                        </td>
                        <td className="px-4 py-2.5 font-medium">
                          <Link
                            to={`/players/${p.id}`}
                            className="text-[var(--text)] hover:text-[var(--accent)]"
                          >
                            {p.fullName}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5 text-xs">
                          {club ? (
                            <Link
                              to={`/clubs/${club.id}`}
                              className="inline-flex items-center gap-2 text-[var(--text)] hover:text-[var(--accent)]"
                            >
                              <ClubLogo club={club} size={20} />
                              <span className="whitespace-nowrap">{club.name}</span>
                            </Link>
                          ) : (
                            <span className="text-[var(--muted)]">Free Agent</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          <OvrBadge value={getOverallRating(p)} size="sm" />
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          <FormMeter form={p.form} />
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            <span
                              className={cn(
                                'inline-flex min-w-11 items-center justify-center rounded border px-1.5 py-0.5 text-xs font-semibold tabular-nums',
                                fitStyle.pill,
                              )}
                            >
                              {fit}%
                            </span>
                            <div className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-[var(--surface-2)] sm:block">
                              <div
                                className={cn('h-full rounded-full', fitStyle.bar)}
                                style={{ width: `${Math.min(100, Math.max(0, fit))}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right text-xs tabular-nums text-[var(--text)]">
                          {caps}
                        </td>
                        <td className="px-4 py-2.5 text-right text-xs tabular-nums text-[var(--text)]">
                          {goals}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      {tab === 'fixtures' ? (
        <Card className="divide-y divide-[var(--border)]/60">
          {teamFixtures.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--muted)]">
              No international fixtures scheduled this season yet.
            </div>
          ) : (
            teamFixtures.map((f) => {
              const home = resolveTeamInfo(career, f.homeClubId);
              const away = resolveTeamInfo(career, f.awayClubId);
              const comp = career.competitions[f.competitionId];
              return (
                <div
                  key={f.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                >
                  <div className="text-xs text-[var(--muted)]">
                    <span className="tabular-nums">{f.date}</span> ·{' '}
                    {comp?.shortName ?? f.competitionId}
                  </div>
                  <div className="flex items-center gap-2 font-medium">
                    <NationalTeamLogo country={home?.country} tier={home?.tier} size={20} />
                    <span>{home?.name ?? f.homeClubId}</span>
                    <span className="rounded bg-[var(--surface-2)] px-2 py-0.5 text-xs font-semibold tabular-nums">
                      {f.status === 'completed' ? `${f.homeScore} - ${f.awayScore}` : 'vs'}
                    </span>
                    <span>{away?.name ?? f.awayClubId}</span>
                    <NationalTeamLogo country={away?.country} tier={away?.tier} size={20} />
                  </div>
                  {f.matchId ? (
                    <Link
                      to={`/matches/${f.matchId}`}
                      className="text-xs font-medium text-[var(--accent)] hover:underline"
                    >
                      Report
                    </Link>
                  ) : (
                    <span className="text-xs text-[var(--muted)]">Scheduled</span>
                  )}
                </div>
              );
            })
          )}
        </Card>
      ) : null}

      {tab === 'honors' ? (
        <Card className="divide-y divide-[var(--border)]/60">
          {nt.honors.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--muted)]">
              No international honors recorded yet.
            </div>
          ) : (
            nt.honors.map((h, idx) => (
              <div
                key={`${h.competitionId}-${h.year}-${idx}`}
                className="flex items-center justify-between px-4 py-3 text-sm"
              >
                <div className="flex items-center gap-2.5">
                  <Trophy className="h-4 w-4 text-amber-400" />
                  <span className="font-medium text-[var(--text)]">{h.competitionName}</span>
                  <span className="text-xs tabular-nums text-[var(--muted)]">({h.year})</span>
                </div>
                <span className="rounded-full bg-[var(--surface-2)] px-2.5 py-0.5 text-xs font-semibold capitalize text-[var(--text)]">
                  {h.placement.replace('_', ' ')}
                </span>
              </div>
            ))
          )}
        </Card>
      ) : null}
    </div>
  );
}
