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
      description="This action cannot be undone."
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
              Deleting <strong>{target.league.name}</strong> will permanently remove the league and{' '}
              <strong>
                {target.currentClubCount} {target.currentClubCount === 1 ? 'club' : 'clubs'}
              </strong>{' '}
              currently competing in it, along with their squads, staff, fixtures, and standings.
            </p>
            <p className="text-xs text-[var(--muted)]">
              Match and competition history for deleted clubs and this league is permanent and cannot be recovered.
            </p>
          </>
        ) : (
          <>
            <p>
              Deleting <strong>{target.club.name}</strong> will permanently remove the club, release its players as free agents, delete its staff, and clear its fixtures and standings.
            </p>
            <p className="text-xs text-[var(--muted)]">
              Match and season history for this club is permanent and cannot be recovered.
            </p>
          </>
        )}
      </div>
    </Modal>
  );
}
