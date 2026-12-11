import type { PurchaseStatus } from '@dropvault/shared';

const LABELS: Record<PurchaseStatus, { text: string; className: string }> = {
  pending: { text: 'Pending', className: 'badge-wait' },
  confirmed: { text: 'Confirmed', className: 'badge-ok' },
  failed: { text: 'Failed', className: 'badge-bad' },
  expired: { text: 'Expired', className: 'badge-neutral' },
  refund_needed: { text: 'Paid, needs refund', className: 'badge-bad' },
};

export function StatusBadge({ status }: { status: PurchaseStatus }) {
  const { text, className } = LABELS[status];
  return <span className={`badge ${className}`}>{text}</span>;
}
