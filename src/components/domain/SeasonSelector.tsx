import type { Season, SeasonId } from '../../domain/types';
import { formatSeasonLabel } from '../../domain/format';
import { Select } from '../ui';

export interface SeasonSelectorProps {
  seasons: Season[];
  value: SeasonId;
  onChange: (seasonId: SeasonId) => void;
  className?: string;
}

export function SeasonSelector({ seasons, value, onChange, className }: SeasonSelectorProps) {
  const ordered = [...seasons].sort((a, b) => b.year - a.year);

  return (
    <Select
      label="Season"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={className}
    >
      {ordered.map((season) => (
        <option key={season.id} value={season.id}>
          {formatSeasonLabel(season.year)}
        </option>
      ))}
    </Select>
  );
}
