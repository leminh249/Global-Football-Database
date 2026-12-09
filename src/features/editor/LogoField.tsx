import ImagePlus from 'lucide-react/icons/image-plus';
import Trash2 from 'lucide-react/icons/trash-2';
import { useId, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Button, buttonClasses } from '../../components/ui';
import { cn } from '../../domain/format';
import { processLogoFile } from './logoUpload';

export interface LogoFieldProps {
  label?: string;
  value: string | null;
  alt: string;
  onChange: (value: string | null) => void;
  disabled?: boolean;
}

export function LogoField({
  label = 'Logo',
  value,
  alt,
  onChange,
  disabled = false,
}: LogoFieldProps) {
  const inputId = useId();
  const errorId = `${inputId}-error`;
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setError(null);
    setProcessing(true);
    try {
      const dataUrl = await processLogoFile(file);
      onChange(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Choose a PNG, JPEG, WebP or SVG under 2 MB.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <span className="block text-sm font-medium text-[var(--text)]">{label}</span>
      <div className="flex items-center gap-4">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-2)]">
          {value ? (
            <img src={value} alt={alt} className="h-16 w-16 object-contain p-1" />
          ) : (
            <span className="px-1 text-center text-[11px] text-[var(--muted)]" aria-label={alt}>
              No logo
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <input
              id={inputId}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              disabled={disabled || processing}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              onChange={handleFileChange}
              className="peer sr-only"
            />
            <label
              htmlFor={inputId}
              className={cn(
                buttonClasses({ variant: 'secondary', size: 'sm' }),
                'cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--accent)] peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[var(--bg)]',
                (disabled || processing) && 'pointer-events-none opacity-50',
              )}
            >
              <ImagePlus className="h-4 w-4" aria-hidden="true" />
              {processing ? 'Processing...' : 'Choose image'}
            </label>
          </div>
          {value ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled || processing}
              onClick={() => {
                setError(null);
                onChange(null);
              }}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Remove logo
            </Button>
          ) : null}
        </div>
      </div>
      {error ? (
        <p id={errorId} className="text-xs text-[var(--danger)]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
