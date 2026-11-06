import { cn, formatMoney } from '../../domain/format';

export interface MoneyProps {
  value: number;
  className?: string;
}

export function Money({ value, className }: MoneyProps) {
  return <span className={cn('tabular-nums', className)}>{formatMoney(value)}</span>;
}
