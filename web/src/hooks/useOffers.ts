import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, type OfferFiltersInput } from '../api/client';

/** Offers matching the filters. The server does the filtering. Refreshes now and then so availability stays current. */
export function useOffers(filters: OfferFiltersInput) {
  return useQuery({
    queryKey: ['offers', filters],
    queryFn: () => api.offers(filters),
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  });
}

export function useGames() {
  return useQuery({ queryKey: ['games'], queryFn: () => api.games(), staleTime: Infinity });
}
