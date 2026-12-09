import type { CompetitionId, Confederation } from '../../domain/types';
import {
  NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION,
  U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION,
  U20Q_COMPETITION_BY_CONFEDERATION,
} from '../../sim/international';

export const CONTINENTAL_COMPETITION_BY_CONF: Record<Confederation, CompetitionId> = {
  UEFA: 'competition:uefa-euro',
  AFC: 'competition:afc-asian-cup',
  CAF: 'competition:caf-afcon',
  CONCACAF: 'competition:concacaf-gold-cup',
  CONMEBOL: 'competition:conmebol-copa-america',
  OFC: 'competition:ofc-nations-cup',
};

export const CONFEDERATION_BY_CONTINENTAL_COMP: Partial<Record<CompetitionId, Confederation>> = {
  'competition:uefa-euro': 'UEFA',
  'competition:afc-asian-cup': 'AFC',
  'competition:caf-afcon': 'CAF',
  'competition:concacaf-gold-cup': 'CONCACAF',
  'competition:conmebol-copa-america': 'CONMEBOL',
  'competition:ofc-nations-cup': 'OFC',
};

export const CONFEDERATION_BY_WCQ_COMP: Partial<Record<CompetitionId, Confederation>> = {
  'competition:wcq-uefa': 'UEFA',
  'competition:wcq-afc': 'AFC',
  'competition:wcq-caf': 'CAF',
  'competition:wcq-concacaf': 'CONCACAF',
  'competition:wcq-conmebol': 'CONMEBOL',
  'competition:wcq-ofc': 'OFC',
};

export const CONFEDERATION_BY_NL_COMP: Partial<Record<CompetitionId, Confederation>> = Object.fromEntries(
  Object.entries(NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION).map(([conf, id]) => [id, conf as Confederation]),
);

export const CONFEDERATION_BY_U20Q_COMP: Partial<Record<CompetitionId, Confederation>> = Object.fromEntries(
  Object.entries(U20Q_COMPETITION_BY_CONFEDERATION).map(([conf, id]) => [id, conf as Confederation]),
);

export const CONFEDERATION_BY_U20_CONTINENTAL_COMP: Partial<Record<CompetitionId, Confederation>> = Object.fromEntries(
  Object.entries(U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION).map(([conf, id]) => [id, conf as Confederation]),
);

export function hasQualificationPathway(competitionId: CompetitionId): boolean {
  return (
    competitionId === 'competition:fifa-world-cup'
    || competitionId === 'competition:fifa-u20-world-cup'
    || competitionId === 'competition:wcq-intercontinental-playoff'
    || Boolean(CONFEDERATION_BY_WCQ_COMP[competitionId])
    || Boolean(CONFEDERATION_BY_CONTINENTAL_COMP[competitionId])
    || Boolean(CONFEDERATION_BY_NL_COMP[competitionId])
    || Boolean(CONFEDERATION_BY_U20Q_COMP[competitionId])
    || Boolean(CONFEDERATION_BY_U20_CONTINENTAL_COMP[competitionId])
  );
}
