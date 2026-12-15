import { BillStatus, ReturnStatus } from '../types';

export function BillStatusBadge({
  status,
  returnStatus,
}: {
  status: BillStatus;
  returnStatus?: ReturnStatus;
}) {
  const styles: Record<BillStatus, string> = {
    OPEN: 'bg-amber-100 text-amber-800 border-amber-300',
    PARTIAL: 'bg-rose-100 text-rose-800 border-rose-300',
    CLOSED: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  };

  const labels: Record<BillStatus, string> = {
    OPEN:
      returnStatus === 'PARTIALLY_RETURNED'
        ? 'Open (Partial Return)'
        : 'Open',
    PARTIAL: 'Partial Bill',
    CLOSED: 'Closed',
  };

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
}
