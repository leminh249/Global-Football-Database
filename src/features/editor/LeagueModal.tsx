import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Button, Input, Modal, Select } from '../../components/ui';
import type { Competition, CompetitionTier, CountryId, GameState } from '../../domain/types';
import { suggestLeagueTier } from '../../sim/editor';
import { LogoField } from './LogoField';

const TIERS: readonly CompetitionTier[] = [1, 2, 3];

export interface LeagueFormValues {
  name: string;
  logo: string | null;
  countryId: CountryId;
  tier: CompetitionTier;
  teamCount: number;
}

export interface LeagueModalProps {
  open: boolean;
  state: GameState;
  league: Competition | null;
  currentClubCount: number;
  busy?: boolean;
  onClose: () => void;
  onSave: (values: LeagueFormValues) => Promise<void>;
}

function getOccupiedTiers(
  state: GameState,
  countryId: CountryId,
  excludeLeagueId?: string,
): Set<CompetitionTier> {
  const occupied = new Set<CompetitionTier>();
  for (const comp of Object.values(state.competitions)) {
    if (
      comp.id !== excludeLeagueId &&
      comp.type === 'league' &&
      comp.countryId === countryId &&
      comp.tier !== null
    ) {
      occupied.add(comp.tier);
    }
  }
  return occupied;
}

export function LeagueModal({
  open,
  state,
  league,
  currentClubCount,
  busy = false,
  onClose,
  onSave,
}: LeagueModalProps) {
  const isEdit = Boolean(league);

  const countries = useMemo(
    () => Object.values(state.countries).sort((a, b) => a.name.localeCompare(b.name)),
    [state.countries],
  );

  const defaultCountryId = useMemo(() => {
    if (league?.countryId) return league.countryId;
    const withFreeTier = countries.find((c) => suggestLeagueTier(state, c.id) !== null);
    return withFreeTier?.id ?? countries[0]?.id ?? '';
  }, [league, countries, state]);

  const [name, setName] = useState('');
  const [logo, setLogo] = useState<string | null>(null);
  const [countryId, setCountryId] = useState<CountryId>('');
  const [tier, setTier] = useState<CompetitionTier>(1);
  const [teamCountInput, setTeamCountInput] = useState('18');
  const [nameError, setNameError] = useState<string | undefined>();
  const [tierError, setTierError] = useState<string | undefined>();
  const [teamCountError, setTeamCountError] = useState<string | undefined>();
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (league) {
      setName(league.name);
      setLogo(league.logo);
      setCountryId(league.countryId ?? '');
      setTier(league.tier ?? 1);
      setTeamCountInput(String(league.nextTeamCount ?? league.teamCount));
    } else {
      const initialCountry = defaultCountryId;
      const suggested = initialCountry ? suggestLeagueTier(state, initialCountry) : 1;
      setName('');
      setLogo(null);
      setCountryId(initialCountry);
      setTier(suggested ?? 1);
      setTeamCountInput('18');
    }
    setNameError(undefined);
    setTierError(undefined);
    setTeamCountError(undefined);
    setSubmitError(null);
  }, [open, league, defaultCountryId, state]);

  const occupiedTiers = useMemo(
    () => (countryId ? getOccupiedTiers(state, countryId, league?.id) : new Set<CompetitionTier>()),
    [state, countryId, league?.id],
  );

  const allTiersOccupied = !isEdit && countryId !== '' && occupiedTiers.size >= TIERS.length;
  const isTierDowngrade = isEdit && league?.tier !== null && league?.tier !== undefined && tier > league.tier;

  const parsedTeamCount = Number(teamCountInput);
  const displayNextCount =
    teamCountInput.trim() !== '' && Number.isInteger(parsedTeamCount) ? parsedTeamCount : '—';

  const handleCountryChange = (nextCountryId: CountryId) => {
    setCountryId(nextCountryId);
    setTierError(undefined);
    setSubmitError(null);
    const suggested = suggestLeagueTier(state, nextCountryId);
    if (suggested !== null) {
      setTier(suggested);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setNameError(undefined);
    setTierError(undefined);
    setTeamCountError(undefined);
    setSubmitError(null);

    let hasError = false;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError('League name is required.');
      hasError = true;
    }

    if (allTiersOccupied || occupiedTiers.has(tier)) {
      setTierError('This country already has a league in that division.');
      hasError = true;
    }

    const count = Number(teamCountInput);
    if (
      teamCountInput.trim() === '' ||
      !Number.isInteger(count) ||
      (count !== 0 && (count < 3 || count > 24))
    ) {
      setTeamCountError('Choose 0 (dormant) or 3–24 clubs.');
      hasError = true;
    }

    if (hasError) return;

    try {
      await onSave({
        name: trimmedName,
        logo,
        countryId,
        tier,
        teamCount: count,
      });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? `Edit ${league?.name ?? 'league'}` : 'Add league'}
      footer={
        <>
          <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="league-editor-form"
            loading={busy}
            disabled={busy || allTiersOccupied}
          >
            {isEdit ? 'Save changes' : 'Create league'}
          </Button>
        </>
      }
    >
      <form id="league-editor-form" noValidate onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="League name"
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
          alt={`${name.trim() || 'League'} logo preview`}
          onChange={setLogo}
          disabled={busy}
        />

        <Select
          label="Country"
          value={countryId}
          onChange={(e) => handleCountryChange(e.target.value)}
          disabled={isEdit || busy}
          hint={
            allTiersOccupied
              ? 'This country has no free division and cannot add another league.'
              : undefined
          }
        >
          {countries.map((country) => (
            <option key={country.id} value={country.id}>
              {country.name}
            </option>
          ))}
        </Select>

        <Select
          label="Division tier"
          value={String(tier)}
          onChange={(e) => {
            setTier(Number(e.target.value) as CompetitionTier);
            setTierError(undefined);
          }}
          error={tierError}
          disabled={busy || allTiersOccupied}
          hint={
            isTierDowngrade
              ? 'Lowering the division will reduce club strengths to fit the new tier.'
              : undefined
          }
        >
          {TIERS.map((t) => {
            const occupied = occupiedTiers.has(t);
            return (
              <option key={t} value={String(t)} disabled={occupied}>
                {`Tier ${t}${occupied ? ' (occupied)' : ''}`}
              </option>
            );
          })}
        </Select>

        <Input
          label="Team count"
          type="number"
          min={0}
          max={24}
          value={teamCountInput}
          onChange={(e) => {
            setTeamCountInput(e.target.value);
            setTeamCountError(undefined);
          }}
          error={teamCountError}
          hint={
            isEdit
              ? `Next-season target (now ${currentClubCount} → next ${displayNextCount}). Choose 0 (dormant) or 3–24 clubs.`
              : 'First-season size: 0 (dormant) or 3–24 clubs.'
          }
          disabled={busy}
        />

        <p className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--muted)]">
          Custom leagues join the country&apos;s pyramid; seeded pairs keep promotion play-offs, custom pairs use automatic promotion/relegation.
        </p>

        {submitError ? (
          <p className="text-xs text-[var(--danger)]" role="alert">
            {submitError}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
