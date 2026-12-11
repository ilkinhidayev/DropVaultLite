import type { ReservationResponse } from '@dropvault/shared';
import { useState } from 'react';
import { ApiRequestError } from '../api/client';
import { useCountdown } from '../hooks/useCountdown';
import { useCheckout } from '../hooks/useReservation';
import { Countdown } from './Countdown';
import { StatusBadge } from './StatusBadge';

interface Props {
  data: ReservationResponse;
  /** Called when "reservation ends in" reaches zero, so the page can ask the server for the real status. */
  onExpired?: () => void;
}

/**
 * One reservation: its status from the server, "reservation ends in" while it is pending
 * (the same countdown hook as "opens in"), and the Pay button. Paying only opens the pay page;
 * the status changes when the server receives the payment webhook, never here.
 */
export function ReservationPanel({ data, onExpired }: Props) {
  const { reservation, purchaseStatus, serverNow } = data;
  const endsIn = useCountdown(reservation.expiresAt, serverNow, onExpired);
  const checkout = useCheckout();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pending = purchaseStatus === 'pending';
  const timeIsUp = pending && endsIn.done;

  async function pay() {
    setBusy(true);
    setError(null);
    try {
      const { payUrl } = await checkout.start(reservation.id);
      window.location.assign(payUrl);
    } catch (caught) {
      setError(caught instanceof ApiRequestError ? caught.message : 'Could not start the payment.');
      setBusy(false);
    }
  }

  return (
    <section className="card" aria-label="Reservation">
      <p>
        Status: <StatusBadge status={timeIsUp ? 'expired' : purchaseStatus} />
      </p>
      <p>Quantity: {reservation.quantity}</p>
      {pending && !timeIsUp && (
        <p>
          Reservation ends in <Countdown secondsLeft={endsIn.secondsLeft} />
        </p>
      )}
      {timeIsUp && <p className="muted">The time is up. The units were released.</p>}
      {pending && (
        <button type="button" onClick={pay} disabled={busy || timeIsUp}>
          Pay
        </button>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  );
}
