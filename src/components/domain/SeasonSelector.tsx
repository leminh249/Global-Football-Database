import type { Season, SeasonId } from '../../domain/types';
import { formatSeasonLabel } from '../../domain/format';
import { Combobox } from '../ui';

export interface SeasonSelectorProps {
  seasons: Season[];
  value: SeasonId;
  onChange: (seasonId: SeasonId) => void;
  className?: string;
  allOptionLabel?: string;
}

export function SeasonSelector({ seasons, value, onChange, className, allOptionLabel }: SeasonSelectorProps) {
  const ordered = [...seasons].sort((a, b) => b.year - a.year);

  return (
    <Combobox
      label="Season"
      value={value}
      onChange={(next) => { if (next !== 'all' || allOptionLabel) onChange(next); }}
      className={className}
      placeholder="Search season by year..."
      allOptionLabel={allOptionLabel}
      clearable={Boolean(allOptionLabel)}
      options={ordered.map((season) => ({
        value: season.id,
        label: formatSeasonLabel(season.year),
        keywords: [String(season.year), String(season.year + 1)],
      }))}
    />
  );
}
