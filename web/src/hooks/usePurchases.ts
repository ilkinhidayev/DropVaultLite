import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';

/** The logged-in player's own purchases. The server decides whose they are from the session. */
export function usePurchases() {
  return useQuery({ queryKey: ['purchases'], queryFn: () => api.purchases(), refetchInterval: 5000 });
}
