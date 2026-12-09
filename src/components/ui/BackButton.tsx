import ArrowLeft from 'lucide-react/icons/arrow-left';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { buttonClasses } from './buttonStyles';

export interface BackButtonProps {
  fallbackTo: string;
  fallbackLabel: string;
  label?: string;
  className?: string;
}

export function BackButton({
  fallbackTo,
  fallbackLabel,
  label = 'Back',
  className,
}: BackButtonProps) {
  const navigate = useNavigate();
  const location = useLocation();
  // React Router tracks in-app history depth in window.history.state.idx (falls back to location.key in MemoryRouter).
  const hasHistory =
    typeof window !== 'undefined' && typeof window.history.state?.idx === 'number'
      ? window.history.state.idx > 0
      : location.key !== 'default';

  const classes = buttonClasses({ variant: 'secondary', size: 'sm', className });

  if (hasHistory) {
    return (
      <button type="button" onClick={() => navigate(-1)} className={classes}>
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {label}
      </button>
    );
  }

  return (
    <Link to={fallbackTo} className={classes}>
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      {fallbackLabel}
    </Link>
  );
}
