import AlertTriangle from 'lucide-react/icons/alert-triangle';
import Info from 'lucide-react/icons/info';
import X from 'lucide-react/icons/x';
import { useCareerStore } from '../../store/careerStore';

export function ErrorBanner() {
  const error = useCareerStore((state) => state.error);
  const restoredFromBackup = useCareerStore((state) => state.restoredFromBackup);
  const dismissError = useCareerStore((state) => state.dismissError);

  if (!error && !restoredFromBackup) return null;

  return (
    <div className="space-y-2">
      {error ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-4 py-3 text-sm text-red-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="min-w-0 flex-1 leading-6">{error}</p>
          <button
            type="button"
            onClick={dismissError}
            aria-label="Dismiss error"
            className="rounded-md p-1 text-red-200/80 transition-colors hover:bg-red-500/10 hover:text-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {restoredFromBackup ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 text-sm text-sky-200"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="min-w-0 flex-1 leading-6">
            Loaded the most recent backup because the current save was unreadable.
          </p>
        </div>
      ) : null}
    </div>
  );
}
