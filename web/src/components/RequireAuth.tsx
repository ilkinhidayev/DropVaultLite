import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

/** Pages that need a login. Others are sent to the login page and come back after. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { player, loading } = useAuth();
  const location = useLocation();
  if (loading) return <p>Loading…</p>;
  if (!player) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}
