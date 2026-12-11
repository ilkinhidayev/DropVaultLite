import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { EMPTY_FILTERS, type OfferFiltersInput } from '../api/client';
import { OfferCard } from '../components/OfferCard';
import { OfferFilters } from '../components/OfferFilters';
import { ReserveForm } from '../components/ReserveForm';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useOffers } from '../hooks/useOffers';

export function OffersPage() {
  const [filters, setFilters] = useState<OfferFiltersInput>(EMPTY_FILTERS);
  // Typing in search waits a moment before asking the server.
  const search = useDebouncedValue(filters.search, 300);
  const offers = useOffers({ ...filters, search });
  const queryClient = useQueryClient();

  // When a countdown reaches zero the drop is open: load fresh data from the server.
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['offers'] });

  return (
    <>
      <h1>Offers</h1>
      <OfferFilters value={filters} onChange={setFilters} />
      {offers.isError && <p role="alert" className="error">Could not load offers.</p>}
      {offers.data && offers.data.offers.length === 0 && <p className="muted">No offers match these filters.</p>}
      <div className="grid">
        {offers.data?.offers.map((offer) => (
          <OfferCard key={offer.id} offer={offer} serverNow={offers.data.serverNow} onOpened={refresh}>
            <ReserveForm offer={offer} />
          </OfferCard>
        ))}
      </div>
      {offers.isPending && <p>Loading…</p>}
    </>
  );
}
