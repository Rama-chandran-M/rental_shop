import { env } from '../config/env';
import { IdCardType } from '../types';

export function formatCurrency(
  amount: number,
  symbol: string = env.currencySymbol,
): string {
  return `${symbol}${Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDateTime(iso: string | Date | null | undefined): string {
  if (!iso) return '—';
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Formats a Date into `YYYY-MM-DDTHH:mm` for `<input type="datetime-local" />` in local timezone.
 */
export function toDateTimeLocalValue(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatIdCardType(type: IdCardType): string {
  switch (type) {
    case 'AADHAAR':
      return 'Aadhaar Card';
    case 'DRIVING_LICENSE':
      return 'Driving License';
    case 'VOTER_ID':
      return 'Voter ID';
    default:
      return type;
  }
}
