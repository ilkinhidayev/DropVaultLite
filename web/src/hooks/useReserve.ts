import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';

/** Reserves units of an offer. Afterwards the offer lists are loaded again, because availability changed. */
export function useReserve() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ offerId, quantity }: { offerId: string; quantity: number }) => api.reserve(offerId, quantity),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['offers'] }),
  });
}
