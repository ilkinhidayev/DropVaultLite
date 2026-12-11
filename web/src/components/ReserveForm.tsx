import { MAX_QUANTITY, MIN_QUANTITY, type Offer } from '@dropvault/shared';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiRequestError } from '../api/client';
import { useAuth } from '../hooks/useAuth';
import { useReserve } from '../hooks/useReserve';

/** Quantity picker (1 to 3) and the Reserve button, shown on an open offer with units left. */
export function ReserveForm({ offer }: { offer: Offer }) {
  const { player } = useAuth();
  const navigate = useNavigate();
  const reserve = useReserve();
  const [quantity, setQuantity] = useState(MIN_QUANTITY);

  if (!player) {
    return (
      <p>
        <Link to="/login" state={{ from: '/' }}>
          Log in
        </Link>{' '}
        to reserve.
      </p>
    );
  }

  const max = Math.max(MIN_QUANTITY, Math.min(MAX_QUANTITY, offer.available));
  const options = Array.from({ length: max - MIN_QUANTITY + 1 }, (_, i) => MIN_QUANTITY + i);
  const error = reserve.error instanceof ApiRequestError ? reserve.error.message : reserve.error ? 'Could not reserve.' : null;

  function submit() {
    reserve.mutate(
      { offerId: offer.id, quantity },
      { onSuccess: (result) => navigate(`/reservations/${result.reservation.id}`) },
    );
  }

  return (
    <div>
      <div className="reserve">
        <label>
          Quantity
          <select value={quantity} onChange={(e) => setQuantity(Number(e.target.value))}>
            {options.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={submit} disabled={reserve.isPending}>
          Reserve
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}
