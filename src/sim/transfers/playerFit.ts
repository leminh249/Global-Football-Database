import { seasonIdFor } from '../../domain/format';
import { expectedReputationForOverall, getOverallRating } from '../../domain/ratings';
import type { Player, Season } from '../../domain/types';

export function getPlayerRecruitment(player: Player, season: Season) {
  const rating = getOverallRating(player);
  let appearances = player.seasonStats.appearances;
  let ratingSum = player.seasonStats.ratingSum;
  if (appearances === 0) {
    const previousSeasonId = seasonIdFor(season.year - 1);
    for (let i = player.clubHistory.length - 1; i >= 0; i -= 1) {
      const history = player.clubHistory[i];
      if (history.seasonId === season.id || history.seasonId === previousSeasonId) {
        appearances = history.appearances;
        ratingSum = history.ratingSum ?? 0;
        break;
      }
    }
  }
  const average = appearances > 0 ? ratingSum / appearances : 0;
  const formBonus = appearances >= 6 && player.form >= 7.5 && average >= 7.5
    ? Math.min(4, (Math.min(player.form, average) - 7) * 2)
    : 0;
  const maxReputation = Math.max(25, expectedReputationForOverall(rating + 4 + formBonus));
  return { rating, appearances, formBonus, maxReputation };
}
