import { Link } from 'react-router-dom';
import { ClubLogo, NationalTeamLogo } from '../../components/domain';
import type { Competition, GameState, Season } from '../../domain/types';
import { getMidseasonTournamentsForYear, getSummerTournamentsForYear } from '../../sim/international';
import { getClubDisplay, getCountryDisplay, getTeamHref } from '../display';

export interface TournamentDrawPanelProps {
  game: GameState;
  season: Season;
  competition: Competition;
}

export function TournamentDrawPanel({ game, season, competition }: TournamentDrawPanelProps) {
  const draw = season.tournamentDraws?.[competition.id];

  if (!draw) {
    const summerYear = season.year + 1;
    if (competition.type === 'club_world_cup') {
      const nextYear = Math.max(2025, 2025 + Math.ceil((summerYear - 2025) / 4) * 4);
      return (
        <p className="rounded-xl border border-dashed border-[var(--border)] px-4 py-10 text-center text-sm text-[var(--muted)]">
          Club World Cup draw: available at the start of the {nextYear} off-season after continental qualification is complete.
        </p>
      );
    }
    const midseasonSpec = getMidseasonTournamentsForYear(season.year).find(
      (spec) => spec.competitionId === competition.id,
    );
    const isMidseasonDrawn = Boolean(midseasonSpec) || competition.id === 'competition:fifa-arab-cup';
    if (isMidseasonDrawn) {
      const seasonLabel = `${season.year}–${String((season.year + 1) % 100).padStart(2, '0')}`;
      return (
        <p className="rounded-xl border border-dashed border-[var(--border)] px-4 py-10 text-center text-sm text-[var(--muted)]">
          {midseasonSpec
            ? 'Draw will be revealed after the late-November qualifying play-offs.'
            : `No ${competition.name} is scheduled for the ${seasonLabel} season.`}
        </p>
      );
    }
    const isScheduledThisSummer = getSummerTournamentsForYear(summerYear).some(
      (spec) => spec.competitionId === competition.id,
    );
    return (
      <p className="rounded-xl border border-dashed border-[var(--border)] px-4 py-10 text-center text-sm text-[var(--muted)]">
        {isScheduledThisSummer
          ? 'Draw will be revealed after the March international break.'
          : `No ${competition.name} is scheduled for summer ${summerYear}. The draw takes place in a tournament season after the March international break.`}
      </p>
    );
  }

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
          Hosts
        </h3>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {draw.hosts.map((hostId) => {
            const host = game.nationalTeams?.[hostId] ?? game.clubs[hostId];
            if (!host) return null;
            const country = getCountryDisplay(game, host.countryId);
            return (
              <div
                key={hostId}
                className="flex items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
              >
                {game.nationalTeams?.[hostId] ? (
                  <NationalTeamLogo country={country} tier={game.nationalTeams[hostId].tier} size={40} />
                ) : <ClubLogo club={getClubDisplay(game, hostId)} size={40} />}
                <div className="min-w-0">
                  <Link
                    to={getTeamHref(hostId)}
                    className="block truncate text-sm font-semibold text-[var(--text)] transition-colors hover:text-[var(--accent)]"
                  >
                    {competition.type === 'club_world_cup' ? getClubDisplay(game, hostId).name : country.name}
                  </Link>
                  <p className="truncate text-xs text-[var(--muted)]">
                    {[host.stadium, host.city].filter(Boolean).join(' · ')}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {draw.pots && draw.pots.length > 0 ? (
        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
            Pots
          </h3>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {draw.pots.map((pot, potIdx) => (
              <div
                key={potIdx}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
              >
                <h4 className="mb-3 text-sm font-semibold text-[var(--text)]">Pot {potIdx + 1}</h4>
                <ul className="space-y-1">
                  {pot.map((teamId) => {
                    const display = getClubDisplay(game, teamId);
                    const nt = game.nationalTeams?.[teamId];
                    return (
                      <li key={teamId}>
                        <Link
                          to={getTeamHref(teamId)}
                          className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm text-[var(--muted)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                        >
                          {nt ? (
                            <NationalTeamLogo country={getCountryDisplay(game, nt.countryId)} tier={nt.tier} size={24} />
                          ) : <ClubLogo club={display} size={22} />}
                          <span className="truncate">{display.name}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
          Groups
        </h3>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Object.entries(draw.groups).map(([groupName, members]) => (
            <div
              key={groupName}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
            >
              <h4 className="mb-3 text-sm font-semibold text-[var(--text)]">Group {groupName}</h4>
              <ul className="space-y-1">
                {members.map((teamId, idx) => {
                  const display = getClubDisplay(game, teamId);
                  const nt = game.nationalTeams?.[teamId];
                  return (
                    <li key={teamId}>
                      <Link
                        to={getTeamHref(teamId)}
                        className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm text-[var(--muted)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                      >
                        <span className="w-6 shrink-0 font-mono text-xs font-semibold text-[var(--muted)]">
                          {groupName}{idx + 1}
                        </span>
                        {nt ? (
                          <NationalTeamLogo country={getCountryDisplay(game, nt.countryId)} tier={nt.tier} size={24} />
                        ) : <ClubLogo club={display} size={22} />}
                        <span className="truncate">{display.name}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
