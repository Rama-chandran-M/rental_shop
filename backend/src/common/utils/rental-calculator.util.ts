export interface RentalRuleConfig {
  baseDayHours: number;
  graceHours: number;
  minRentalDays: number;
}

export interface RentalDurationBreakdown {
  elapsedMs: number;
  elapsedHours: number;
  billedDays: number;
  humanDuration: string;
}

/**
 * Formats an elapsed duration in milliseconds into a concise human-readable string.
 */
export function formatElapsedDuration(elapsedMs: number): string {
  const totalMinutes = Math.max(0, Math.floor(elapsedMs / (1000 * 60)));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    return `${days}d ${hours}h ${minutes}m`;
  }
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m`;
}

/**
 * Computes billable rental days using the configured daily cycle and grace period.
 * Example (base=24h, grace=2h, min=1):
 *   0..26h -> 1 day
 *   >26..50h -> 2 days
 *   >50..74h -> 3 days
 */
export function calculateRentalDuration(
  rentedAt: Date,
  asOfDate: Date,
  rules: RentalRuleConfig,
): RentalDurationBreakdown {
  const elapsedMs = Math.max(0, asOfDate.getTime() - rentedAt.getTime());
  const elapsedHours = Number((elapsedMs / (1000 * 60 * 60)).toFixed(4));
  const firstDayCutoff = rules.baseDayHours + rules.graceHours;

  let billedDays = rules.minRentalDays;
  if (elapsedHours > firstDayCutoff) {
    billedDays =
      rules.minRentalDays +
      Math.ceil((elapsedHours - firstDayCutoff) / rules.baseDayHours);
  }

  return {
    elapsedMs,
    elapsedHours: Number(elapsedHours.toFixed(2)),
    billedDays,
    humanDuration: formatElapsedDuration(elapsedMs),
  };
}

/**
 * Computes rental amount for a specific quantity and daily rate.
 */
export function calculateLineAmount(
  billedDays: number,
  quantity: number,
  dailyRate: number,
): number {
  return Number((billedDays * quantity * dailyRate).toFixed(2));
}
