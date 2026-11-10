import { useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { Button, Input, Modal, Select } from '../../components/ui';
import { formatMoney } from '../../domain/format';
import { currentSeason, getClubPayroll, getClubPlayers } from '../../domain/selectors';
import type { Player, Staff } from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import { getTransferWindowStatus } from '../queries';

export interface TransferPersonModalProps {
  open: boolean;
  onClose: () => void;
  person: Player | Staff;
  type: 'player' | 'staff';
}

export function TransferPersonModal({
  open,
  onClose,
  person,
  type,
}: TransferPersonModalProps) {
  const game = useCareerStore((state) => state.career);
  const transferPlayer = useCareerStore((state) => state.transferPlayer);
  const transferStaff = useCareerStore((state) => state.transferStaff);

  const season = game ? currentSeason(game) : null;
  const windowStatus = season ? getTransferWindowStatus(season) : { open: false, label: 'Closed' };

  const clubs = Object.values(game?.clubs ?? {})
    .filter((club) => club.id !== person.clubId)
    .sort((a, b) => a.name.localeCompare(b.name));

  const [targetClubId, setTargetClubId] = useState<string>(clubs[0]?.id ?? '');
  const [fee, setFee] = useState<number>(() => (
    type === 'player' ? ((person as Player).value ?? 0) : person.salary
  ));
  const [salary, setSalary] = useState<number>(() => Math.max(10_000, person.salary));
  const [contractYears, setContractYears] = useState<number>(3);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTargetClubId(clubs[0]?.id ?? '');
      setFee(type === 'player' ? ((person as Player).value ?? 0) : person.salary);
      setSalary(Math.max(10_000, person.salary));
      setContractYears(3);
      setIsSubmitting(false);
      setErrorMessage(null);
    }
  }, [open, person.id, type]);

  if (!open || !game) return null;

  const targetClub = game.clubs[targetClubId];
  const targetSquadCount = targetClub
    ? getClubPlayers(game.players, targetClub.id).length
    : 0;
  const targetPayroll = targetClub
    ? getClubPayroll(game.players, targetClub.id)
    : 0;
  const remainingWageRoom = targetClub ? targetClub.wageBudget - targetPayroll : 0;

  let validationError: string | null = null;
  if (!windowStatus.open) {
    validationError = 'The transfer window is currently closed. Transfers can only take place during mid-season (Weeks 18–21) or off-season.';
  } else if (!targetClub) {
    validationError = 'Please select a destination club.';
  } else if (type === 'player' && targetSquadCount >= 28) {
    validationError = `Target club has reached the maximum squad limit of 28 players (${targetSquadCount}/28).`;
  } else if (targetClub && fee > targetClub.transferBudget) {
    validationError = `Target club only has ${formatMoney(targetClub.transferBudget)} transfer budget (insufficient for ${formatMoney(fee)} fee).`;
  } else if (targetClub && salary > remainingWageRoom) {
    validationError = `Target club cannot afford weekly wage (${formatMoney(salary)} exceeds remaining wage room of ${formatMoney(remainingWageRoom)}).`;
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (validationError || !targetClubId) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      if (type === 'player') {
        await transferPlayer({
          playerId: person.id,
          toClubId: targetClubId,
          fee: Math.max(0, Number(fee) || 0),
          salary: Math.max(5_000, Number(salary) || 10_000),
          contractYears: Number(contractYears) || 3,
        });
      } else {
        await transferStaff({
          staffId: person.id,
          toClubId: targetClubId,
          fee: Math.max(0, Number(fee) || 0),
          salary: Math.max(5_000, Number(salary) || 10_000),
          contractYears: Number(contractYears) || 3,
        });
      }
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Transfer ${person.displayName}`}
      description={`Move this ${type === 'player' ? 'player' : 'staff member'} to a new club.`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {!windowStatus.open ? (
          <div className="flex items-start gap-2.5 rounded-lg border border-[var(--warning)]/30 bg-[var(--warning)]/10 p-3 text-xs text-[var(--text)]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" />
            <p>
              The transfer window is currently closed. Transfers are only allowed during the mid-season window (weeks 18–21) or during the summer off-season.
            </p>
          </div>
        ) : null}

        <Select
          label="Destination club"
          value={targetClubId}
          onChange={(e) => setTargetClubId(e.target.value)}
          required
        >
          {clubs.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} (Budget: {formatMoney(c.transferBudget)})
            </option>
          ))}
        </Select>

        {targetClub ? (
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3 text-xs text-[var(--muted)] space-y-1">
            <div className="flex justify-between">
              <span>Transfer budget:</span>
              <span className="font-medium text-[var(--text)]">{formatMoney(targetClub.transferBudget)}</span>
            </div>
            <div className="flex justify-between">
              <span>Remaining wage room:</span>
              <span className="font-medium text-[var(--text)]">{formatMoney(remainingWageRoom)}</span>
            </div>
            {type === 'player' ? (
              <div className="flex justify-between">
                <span>Current squad size:</span>
                <span className="font-medium text-[var(--text)]">{targetSquadCount} / 28</span>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Transfer fee (€)"
            type="number"
            min={0}
            step={10000}
            value={fee}
            onChange={(e) => setFee(Number(e.target.value))}
            required
          />
          <Input
            label="Weekly salary (€)"
            type="number"
            min={1000}
            step={1000}
            value={salary}
            onChange={(e) => setSalary(Number(e.target.value))}
            required
          />
        </div>

        <Select
          label="Contract length"
          value={contractYears}
          onChange={(e) => setContractYears(Number(e.target.value))}
        >
          <option value={1}>1 Year</option>
          <option value={2}>2 Years</option>
          <option value={3}>3 Years</option>
          <option value={4}>4 Years</option>
          <option value={5}>5 Years</option>
        </Select>

        {validationError && windowStatus.open ? (
          <p className="text-xs text-[var(--danger)]">{validationError}</p>
        ) : null}

        {errorMessage ? (
          <p className="text-xs text-[var(--danger)]">{errorMessage}</p>
        ) : null}

        <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={Boolean(validationError) || isSubmitting}
          >
            {isSubmitting ? 'Transferring...' : 'Complete Transfer'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
