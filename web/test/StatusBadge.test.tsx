import { PURCHASE_STATUSES } from '@dropvault/shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusBadge } from '../src/components/StatusBadge';

describe('StatusBadge', () => {
  const labels = {
    pending: 'Pending',
    confirmed: 'Confirmed',
    failed: 'Failed',
    expired: 'Expired',
    refund_needed: 'Paid, needs refund',
  };

  it.each(Object.entries(labels))('%s is shown as "%s"', (status, text) => {
    render(<StatusBadge status={status as keyof typeof labels} />);
    expect(screen.getByText(text)).toBeTruthy();
  });

  it('has a label for every status the server can send', () => {
    for (const status of PURCHASE_STATUSES) expect(labels[status]).toBeTruthy();
  });
});
