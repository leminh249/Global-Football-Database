import { useEffect, useRef } from 'react';
import { Button, Modal, buttonClasses } from '../../components/ui';
import type { Club, Competition } from '../../domain/types';

export type DeleteTarget =
  | { kind: 'league'; league: Competition; currentClubCount: number }
  | { kind: 'club'; club: Club };

export interface DeleteModalProps {
  open: boolean;
  target: DeleteTarget | null;
  busy?: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export function DeleteModal({
  open,
  target,
  busy = false,
  onClose,
  onConfirm,
}: DeleteModalProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      cancelRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  if (!target) return null;

  const isLeague = target.kind === 'league';
  const title = isLeague ? `Delete ${target.league.name}?` : `Delete ${target.club.name}?`;
  const confirmLabel = isLeague ? 'Delete league' : 'Delete club';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description="This removes it from the global database for future new worlds."
      footer={
        <>
          <button
            ref={cancelRef}
            type="button"
            disabled={busy}
            onClick={onClose}
            className={buttonClasses({ variant: 'secondary' })}
          >
            Cancel
          </button>
          <Button
            type="button"
            variant="danger"
            loading={busy}
            disabled={busy}
            onClick={() => void onConfirm()}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-sm text-[var(--text)]">
        {isLeague ? (
          <>
            <p>
              Deleting <strong>{target.league.name}</strong> will remove the league and{' '}
              <strong>
                {target.currentClubCount} {target.currentClubCount === 1 ? 'club' : 'clubs'}
              </strong>{' '}
              assigned to it from the global world database.
            </p>
            <p className="text-xs text-[var(--muted)]">
              Existing saved worlds stay untouched. You can restore the default database at any time using Reset to default.
            </p>
          </>
        ) : (
          <>
            <p>
              Deleting <strong>{target.club.name}</strong> will remove the club from the global world database for newly created worlds.
            </p>
            <p className="text-xs text-[var(--muted)]">
              Existing saved worlds stay untouched. Remember to add a replacement club or adjust the league&apos;s team count before creating a new world.
            </p>
          </>
        )}
      </div>
    </Modal>
  );
}
