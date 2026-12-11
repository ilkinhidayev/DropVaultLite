import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OfferCard } from '../src/components/OfferCard';
import { SERVER_NOW, makeOffer } from './helpers';

describe('OfferCard', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(SERVER_NOW));
  });
  afterEach(() => vi.useRealTimers());

  const action = <button>Reserve now</button>;

  it('an upcoming offer shows "opens in" and no reserve button', () => {
    render(
      <OfferCard offer={makeOffer({ opensAt: '2026-12-11T12:02:00.000Z', available: 10 })} serverNow={SERVER_NOW}>
        {action}
      </OfferCard>,
    );
    expect(screen.getByText(/Opens in/)).toBeTruthy();
    expect(screen.getByText('02:00')).toBeTruthy();
    expect(screen.queryByText('Reserve now')).toBeNull();
    expect(screen.queryByText(/left/)).toBeNull();
  });

  it('a live offer shows how many units are left and the reserve button', () => {
    render(
      <OfferCard offer={makeOffer({ available: 4, stockTotal: 10 })} serverNow={SERVER_NOW}>
        {action}
      </OfferCard>,
    );
    expect(screen.getByText('4')).toBeTruthy();
    expect(screen.getByText(/of 10 left/)).toBeTruthy();
    expect(screen.getByText('Reserve now')).toBeTruthy();
    expect(screen.queryByText(/Opens in/)).toBeNull();
  });

  it('a sold-out live offer is labeled and has no reserve button', () => {
    render(
      <OfferCard offer={makeOffer({ available: 0 })} serverNow={SERVER_NOW}>
        {action}
      </OfferCard>,
    );
    expect(screen.getByText('Sold out')).toBeTruthy();
    expect(screen.queryByText('Reserve now')).toBeNull();
  });

  it('shows name, game, category and the price from cents', () => {
    render(<OfferCard offer={makeOffer({ priceCents: 1299, category: 'currency_pack' })} serverNow={SERVER_NOW} />);
    expect(screen.getByText('Nebula Armor')).toBeTruthy();
    expect(screen.getByText(/Starforge Online/)).toBeTruthy();
    expect(screen.getByText(/Currency pack/)).toBeTruthy();
    expect(screen.getByText('$12.99')).toBeTruthy();
  });

  it('when the countdown ends the card opens by itself and tells the page once', () => {
    const onOpened = vi.fn();
    render(
      <OfferCard offer={makeOffer({ opensAt: '2026-12-11T12:00:03.000Z', available: 10 })} serverNow={SERVER_NOW} onOpened={onOpened}>
        {action}
      </OfferCard>,
    );
    expect(screen.queryByText('Reserve now')).toBeNull();
    act(() => void vi.advanceTimersByTime(3000));
    expect(onOpened).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Reserve now')).toBeTruthy();
    expect(screen.queryByText(/Opens in/)).toBeNull();
  });
});
