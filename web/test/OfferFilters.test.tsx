import { fireEvent, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { EMPTY_FILTERS, type OfferFiltersInput } from '../src/api/client';
import { OfferFilters } from '../src/components/OfferFilters';
import { OffersPage } from '../src/pages/OffersPage';
import { ID, SERVER_NOW, makeOffer, renderApp, stubFetch } from './helpers';

const games = { games: [{ id: ID, name: 'Starforge Online' }] };

function Harness({ onChange }: { onChange: (value: OfferFiltersInput) => void }) {
  const [value, setValue] = useState(EMPTY_FILTERS);
  return (
    <OfferFilters
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

describe('OfferFilters', () => {
  it('reports each change the player makes', async () => {
    stubFetch(() => ({ body: games }));
    const seen: OfferFiltersInput[] = [];
    renderApp(<Harness onChange={(value) => seen.push(value)} />);
    await screen.findByRole('option', { name: 'Starforge Online' });

    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'dragon' } });
    fireEvent.change(screen.getByLabelText('Game'), { target: { value: ID } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'bundle' } });
    fireEvent.change(screen.getByLabelText('Opens from'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('Opens until'), { target: { value: '2026-12-31' } });
    fireEvent.click(screen.getByLabelText('Live only'));

    expect(seen.at(-1)).toEqual({ search: 'dragon', gameId: ID, category: 'bundle', openFrom: '2026-12-01', openTo: '2026-12-31', liveOnly: true });
  });

  it('offers the three categories and the games from the server', async () => {
    stubFetch(() => ({ body: games }));
    renderApp(<Harness onChange={() => undefined} />);
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(
      expect.arrayContaining(['All categories', 'Currency pack', 'Skin', 'Bundle', 'All games']),
    );
    expect(await screen.findByRole('option', { name: 'Starforge Online' })).toBeTruthy();
  });
});

describe('OffersPage filtering', () => {
  const reply = (offers: unknown[]) => ({ body: { offers, serverNow: SERVER_NOW } });

  it('a changed filter is sent to the server, not applied in the browser', async () => {
    const calls = stubFetch((url) => (url.startsWith('/api/games') ? { body: games } : reply([makeOffer()])));
    renderApp(<OffersPage />);
    await screen.findByText('Nebula Armor');

    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'skin' } });
    fireEvent.click(screen.getByLabelText('Live only'));

    await waitFor(() => expect(calls.some((c) => c.url === '/api/offers?category=skin&liveOnly=true')).toBe(true));
  });

  it('waits for the player to stop typing before it searches', async () => {
    const calls = stubFetch((url) => (url.startsWith('/api/games') ? { body: games } : reply([makeOffer()])));
    renderApp(<OffersPage />);
    await screen.findByText('Nebula Armor');
    const before = calls.length;

    for (const text of ['d', 'dr', 'dra', 'drag']) fireEvent.change(screen.getByLabelText('Search'), { target: { value: text } });
    await waitFor(() => expect(calls.some((c) => c.url === '/api/offers?search=drag')).toBe(true));
    const searches = calls.slice(before).filter((c) => c.url.includes('search='));
    expect(searches.map((c) => c.url)).toEqual(['/api/offers?search=drag']);
  });

  it('shows a message when nothing matches', async () => {
    stubFetch((url) => (url.startsWith('/api/games') ? { body: games } : reply([])));
    renderApp(<OffersPage />);
    expect(await screen.findByText('No offers match these filters.')).toBeTruthy();
  });

  it('shows an error when the offers cannot be loaded', async () => {
    stubFetch((url) => (url.startsWith('/api/games') ? { body: games } : { status: 500, body: { error: { code: 'invalid_request', message: 'x' } } }));
    renderApp(<OffersPage />);
    expect((await screen.findByRole('alert')).textContent).toBe('Could not load offers.');
  });
});
