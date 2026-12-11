import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';

/** One reservation with the status from the server. Checked again every 2 seconds while it is pending. */
export function useReservation(id: string) {
  return useQuery({
    queryKey: ['reservation', id],
    queryFn: () => api.reservation(id),
    refetchInterval: (query) => (query.state.data?.purchaseStatus === 'pending' ? 2000 : false),
  });
}

export function useCheckout() {
  // Not a cache: it only asks the server for the pay page address.
  return { start: (reservationId: string) => api.checkout(reservationId) };
}
