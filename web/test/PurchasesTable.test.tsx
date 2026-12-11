import type { Purchase } from '@dropvault/shared';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { PurchasesTable } from '../src/components/PurchasesTable';
import { ID } from './helpers';

const purchase = (change: Partial<Purchase>): Purchase => ({
  id: ID,
  offerName: 'Nebula Armor',
  quantity: 2,
  createdAt: '2026-12-11T12:00:00.000Z',
  status: 'confirmed',
  ...change,
});

const show = (purchases: Purchase[]) =>
  render(
    <MemoryRouter>
      <PurchasesTable purchases={purchases} />
    </MemoryRouter>,
  );

describe('PurchasesTable', () => {
  it('shows a message when there are no purchases', () => {
    show([]);
    expect(screen.getByText('You have no purchases yet.')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('shows offer, quantity, time and status for each purchase', () => {
    show([purchase({}), purchase({ id: '6b0c1d2e-3f40-4a51-8b62-7c73d84e95f0', offerName: 'Gold Pack', quantity: 3, status: 'refund_needed' })]);
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText('Nebula Armor')).toBeTruthy();
    expect(within(rows[0]!).getByText('2')).toBeTruthy();
    expect(within(rows[0]!).getByText('Confirmed')).toBeTruthy();
    expect(within(rows[1]!).getByText('Gold Pack')).toBeTruthy();
    expect(within(rows[1]!).getByText('Paid, needs refund')).toBeTruthy();
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Offer', 'Quantity', 'Time', 'Status']);
  });

  it('a pending purchase links back to its reservation so it can be paid', () => {
    show([purchase({ status: 'pending' })]);
    expect(screen.getByRole('link', { name: 'Nebula Armor' }).getAttribute('href')).toBe(`/reservations/${ID}`);
  });
});
