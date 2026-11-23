import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ClubLogo, CompetitionLogo, Flag, NationalTeamLogo, VarMonitorIcon } from '../../components/domain';
import {
  BackButton,
  Card,
  EmptyState,
  PageHeader,
  Tabs,
  buttonClasses,
} from '../../components/ui';
import { formatDate } from '../../domain/format';
import { isNationalTeamId } from '../../domain/teams';
import type { FixtureStage } from '../../domain/types';
import { isVarCompetition, isVarEventType } from '../../domain/var';
import { useCareerStore } from '../../store/careerStore';
import { getClubDisplay, getCountryDisplay, getFixtureVenueLabel, getTeamHref } from '../display';
import { findMatch } from '../queries';
import { MatchLineups } from './MatchLineups';
import { MatchStats } from './MatchStats';
import { MatchTimeline } from './MatchTimeline';

const STAGE_LABELS: Record<FixtureStage, string> = {
  preliminary: 'Preliminary round',
  round_of_32: 'Round of 32',
  league_phase: 'League phase',
  group_stage: 'Group stage',
  playoff: 'Play-off',
  round_of_16: 'Round of 16',
  quarter_final: 'Quarter-final',
  semi_final: 'Semi-final',
  third_place: 'Third-place play-off',
  final: 'Final',
};

const MATCH_TABS = new Set(['timeline', 'lineups', 'statistics']);

export function MatchPage() {
  const { matchId } = useParams<{ matchId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const game = useCareerStore((state) => state.career);

  if (!game) return null;

  const rawTab = searchParams.get('tab');
  const activeTab = rawTab && MATCH_TABS.has(rawTab) ? rawTab : 'timeline';
  const changeTab = (nextTab: string) => {
    const next = new URLSearchParams(searchParams);
    if (nextTab === 'timeline') next.delete('tab');
    else next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };

  const result = matchId ? findMatch(game, matchId) : null;
  if (!result) {
    return (
      <EmptyState
        title="Match not found."
        description="This match is not part of the loaded career."
        action={<Link to="/fixtures" className={buttonClasses()}>Back to fixtures</Link>}
      />
    );
  }

  const { season, match } = result;
  const fixture = season.fixtures.find((candidate) => candidate.id === match.fixtureId);
  const competition = game.competitions[match.competitionId];
  const competitionCountry = competition?.countryId ? game.countries[competition.countryId] : null;
  const home = getClubDisplay(game, match.homeClubId);
  const away = getClubDisplay(game, match.awayClubId);
  const referee = game.referees[match.refereeId];
  const homeCoach = game.staff[match.homeCoachId];
  const awayCoach = game.staff[match.awayCoachId];
  const stage = fixture?.stage ? STAGE_LABELS[fixture.stage] : null;
  const hasPenalties = match.homePenaltyScore !== null && match.awayPenaltyScore !== null;
  const venue = fixture ? getFixtureVenueLabel(game, fixture) : null;
  const hasVar = isVarCompetition(competition, competitionCountry)
    || match.events.some((event) => isVarEventType(event.type));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Match centre"
        title={`${home.name} vs ${away.name}`}
        description={
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
            {competition ? (
              <Link
                to={season.id === game.currentSeasonId
                  ? `/competitions/${competition.id}`
                  : `/competitions/${competition.id}?season=${encodeURIComponent(season.id)}`}
                className="inline-flex items-center gap-1.5 font-medium text-[var(--accent)] transition-colors hover:text-[var(--accent-strong)]"
              >
                <CompetitionLogo competition={competition} size={18} />
                {competition.name}
              </Link>
            ) : null}
            <span aria-hidden="true" className="hidden sm:inline">·</span>
            <span>{formatDate(match.date)}</span>
            <span aria-hidden="true" className="hidden sm:inline">·</span>
            <span>Week {match.week}</span>
            {stage ? (
              <>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span>{stage}</span>
              </>
            ) : null}
            <span aria-hidden="true" className="hidden sm:inline">·</span>
            <span className="inline-flex items-center gap-1.5">
              Referee:{' '}
              {referee ? (
                <Link
                  to={`/referees/${referee.id}`}
                  className="inline-flex items-center gap-1.5 font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
                >
                  <Flag country={getCountryDisplay(game, referee.nationalityId)} width={20} />
                  {referee.displayName}
                </Link>
              ) : (
                'Unknown referee'
              )}
            </span>
            {hasVar ? (
              <>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span
                  title="Video Assistant Referee active for this competition"
                  className="inline-flex items-center gap-1 rounded border border-sky-400/25 bg-sky-400/10 px-1.5 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-sky-300"
                >
                  <VarMonitorIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  VAR
                </span>
              </>
            ) : null}
          </span>
        }
        actions={
          <BackButton fallbackTo="/fixtures" fallbackLabel="Back to fixtures" />
        }
      />

      <Card>
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4 sm:gap-8">
          <Link
            to={getTeamHref(match.homeClubId)}
            className="flex min-w-0 flex-col items-center gap-2 text-center transition-colors hover:text-[var(--accent)]"
          >
            {isNationalTeamId(match.homeClubId) && game.nationalTeams?.[match.homeClubId] ? (
              <NationalTeamLogo
                country={getCountryDisplay(game, game.nationalTeams[match.homeClubId].countryId)}
                tier={game.nationalTeams[match.homeClubId].tier}
                size={56}
              />
            ) : (
              <ClubLogo club={home} size={56} />
            )}
            <span className="line-clamp-2 max-w-full text-sm font-semibold leading-5 text-[var(--text)]">
              {home.name}
            </span>
          </Link>
          <div role="group" aria-label="Match score" className="text-center">
            <p className="text-3xl font-semibold tabular-nums tracking-tight text-[var(--text)] sm:text-4xl">
              {match.homeScore}–{match.awayScore}
            </p>
            {hasPenalties ? (
              <p className="mt-1 text-xs font-medium text-[var(--muted)]">
                ({match.homePenaltyScore}–{match.awayPenaltyScore} pens)
              </p>
            ) : null}
            {match.duration === 120 ? (
              <p className="mt-1 text-xs font-medium text-[var(--muted)]">After extra time</p>
            ) : null}
            {venue ? (
              <p className="mt-1 text-[11px] font-medium text-[var(--muted)]">{venue}</p>
            ) : fixture?.isNeutralVenue ? (
              <p className="mt-1 text-[11px] font-medium text-[var(--muted)]">Neutral venue</p>
            ) : null}
          </div>
          <Link
            to={getTeamHref(match.awayClubId)}
            className="flex min-w-0 flex-col items-center gap-2 text-center transition-colors hover:text-[var(--accent)]"
          >
            {isNationalTeamId(match.awayClubId) && game.nationalTeams?.[match.awayClubId] ? (
              <NationalTeamLogo
                country={getCountryDisplay(game, game.nationalTeams[match.awayClubId].countryId)}
                tier={game.nationalTeams[match.awayClubId].tier}
                size={56}
              />
            ) : (
              <ClubLogo club={away} size={56} />
            )}
            <span className="line-clamp-2 max-w-full text-sm font-semibold leading-5 text-[var(--text)]">
              {away.name}
            </span>
          </Link>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-[var(--border)] pt-4 text-xs text-[var(--muted)]">
          <span className="inline-flex items-center gap-1.5">
            Home coach:{' '}
            {homeCoach ? (
              <Link
                to={`/staff/${homeCoach.id}`}
                className="inline-flex items-center gap-1.5 font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
              >
                <Flag country={getCountryDisplay(game, homeCoach.nationalityId)} width={20} />
                {homeCoach.displayName}
              </Link>
            ) : (
              'Unknown coach'
            )}
          </span>
          <span aria-hidden="true" className="hidden sm:inline">·</span>
          <span className="inline-flex items-center gap-1.5">
            Away coach:{' '}
            {awayCoach ? (
              <Link
                to={`/staff/${awayCoach.id}`}
                className="inline-flex items-center gap-1.5 font-medium text-[var(--text)] transition-colors hover:text-[var(--accent)]"
              >
                <Flag country={getCountryDisplay(game, awayCoach.nationalityId)} width={20} />
                {awayCoach.displayName}
              </Link>
            ) : (
              'Unknown coach'
            )}
          </span>
        </div>
      </Card>

      <Tabs
        value={activeTab}
        onChange={changeTab}
        ariaLabel="Match details"
        items={[
          {
            value: 'timeline',
            label: 'Timeline',
            panel: <MatchTimeline match={match} state={game} />,
          },
          {
            value: 'lineups',
            label: 'Lineups',
            panel: <MatchLineups match={match} state={game} />,
          },
          {
            value: 'statistics',
            label: 'Statistics',
            panel: <MatchStats match={match} state={game} />,
          },
        ]}
      />
    </div>
  );
}
