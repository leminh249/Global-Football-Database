import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Button, Input, Modal, Select } from '../../components/ui';
import { allowedStrengths, getClubStrength } from '../../domain/clubs';
import type { Club, ClubStrength, Competition, CompetitionId, WorldTemplate } from '../../domain/types';
import { LogoField } from './LogoField';

export interface ClubFormValues {
  name: string;
  logo: string | null;
  competitionId: CompetitionId;
  strength: ClubStrength;
}

export interface ClubModalProps {
  open: boolean;
  template: WorldTemplate;
  club: Club | null;
  busy?: boolean;
  onClose: () => void;
  onSave: (values: ClubFormValues) => Promise<void>;
}

const STRENGTH_LABELS: Record<ClubStrength, string> = {
  strong: 'Strong',
  average: 'Average',
  weak: 'Weak',
};

export function ClubModal({ open, club, ...rest }: ClubModalProps) {
  if (!open) return null;
  return <ClubModalContent key={club?.id ?? 'new'} club={club} {...rest} />;
}

type ClubModalContentProps = Omit<ClubModalProps, 'open'>;

function ClubModalContent({
  template,
  club,
  busy = false,
  onClose,
  onSave,
}: ClubModalContentProps) {
  const isEdit = Boolean(club);

  const leaguesByCountry = useMemo(() => {
    const groups = new Map<string, { countryName: string; leagues: Competition[] }>();
    for (const comp of Object.values(template.competitions)) {
      if (comp.type !== 'league' || comp.tier === null || !comp.countryId) continue;
      const countryName = template.countries[comp.countryId]?.name ?? comp.countryId;
      const group = groups.get(comp.countryId) ?? { countryName, leagues: [] };
      group.leagues.push(comp);
      groups.set(comp.countryId, group);
    }
    for (const group of groups.values()) {
      group.leagues.sort((a, b) => (a.tier ?? 99) - (b.tier ?? 99) || a.name.localeCompare(b.name));
    }
    return Array.from(groups.values()).sort((a, b) => a.countryName.localeCompare(b.countryName));
  }, [template.competitions, template.countries]);

  const firstLeague = leaguesByCountry[0]?.leagues[0];
  const initialLeagueId = club ? club.competitionId : firstLeague?.id ?? '';
  const initialStrength = club
    ? getClubStrength(club)
    : (firstLeague?.tier ? allowedStrengths(firstLeague.tier)[0] : undefined) ?? 'average';
  const defaultLeagueId = initialLeagueId;

  const [name, setName] = useState(club?.name ?? '');
  const [logo, setLogo] = useState<string | null>(club?.logo ?? null);
  const [competitionId, setCompetitionId] = useState<CompetitionId>(initialLeagueId);
  const [strength, setStrength] = useState<ClubStrength>(initialStrength);
  const [strengthAdjustedNote, setStrengthAdjustedNote] = useState(false);
  const [nameError, setNameError] = useState<string | undefined>();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const selectedLeague = competitionId ? template.competitions[competitionId] : undefined;
  const selectedTier = selectedLeague?.tier ?? 1;

  const strengthOptions = useMemo(() => allowedStrengths(selectedTier), [selectedTier]);

  const handleLeagueChange = (nextCompetitionId: CompetitionId) => {
    setCompetitionId(nextCompetitionId);
    setSubmitError(null);
    const nextLeague = template.competitions[nextCompetitionId];
    const nextTier = nextLeague?.tier ?? 1;
    const nextAllowed = allowedStrengths(nextTier);

    if (!nextAllowed.includes(strength)) {
      setStrength(nextAllowed[0] ?? 'weak');
      setStrengthAdjustedNote(true);
    } else {
      setStrengthAdjustedNote(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setNameError(undefined);
    setSubmitError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError('Club name is required.');
      return;
    }

    try {
      await onSave({
        name: trimmedName,
        logo,
        competitionId,
        strength,
      });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={isEdit ? `Edit ${club?.name ?? 'club'}` : 'Add club'}
      footer={
        <>
          <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="club-editor-form"
            loading={busy}
            disabled={busy || !competitionId}
          >
            {isEdit ? 'Save changes' : 'Create club'}
          </Button>
        </>
      }
    >
      <form id="club-editor-form" noValidate onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Club name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setNameError(undefined);
          }}
          error={nameError}
          required
          disabled={busy}
        />

        <LogoField
          label="Logo"
          value={logo}
          alt={`${name.trim() || 'Club'} logo preview`}
          onChange={setLogo}
          disabled={busy}
        />

        <Select
          label="League"
          value={competitionId || defaultLeagueId}
          onChange={(e) => handleLeagueChange(e.target.value)}
          disabled={busy}
        >
          {leaguesByCountry.map((group) => (
            <optgroup key={group.countryName} label={group.countryName}>
              {group.leagues.map((league) => (
                <option key={league.id} value={league.id}>
                  {`${league.name} (Tier ${league.tier})`}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>

        <Select
          label="Strength"
          value={strength}
          onChange={(e) => {
            setStrength(e.target.value as ClubStrength);
            setStrengthAdjustedNote(false);
          }}
          disabled={busy}
          hint="Strength sets the club's reputation and shapes generated squads when creating a new world."
        >
          {strengthOptions.map((option) => (
            <option key={option} value={option}>
              {STRENGTH_LABELS[option]}
            </option>
          ))}
        </Select>

        {strengthAdjustedNote ? (
          <p className="text-xs text-[var(--accent)]">
            Strength adjusted to fit the selected league tier.
          </p>
        ) : null}

        {submitError ? (
          <p className="text-xs text-[var(--danger)]" role="alert">
            {submitError}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
