import { Link, useParams } from 'react-router-dom';
import { ApiRequestError } from '../api/client';
import { ReservationPanel } from '../components/ReservationPanel';
import { useReservation } from '../hooks/useReservation';

/** Where the player lands after reserving and after the pay page. It always shows the server's status. */
export function ReservationPage() {
  const { id = '' } = useParams();
  const reservation = useReservation(id);

  if (reservation.isPending) return <p>Loading…</p>;
  if (reservation.isError) {
    const message = reservation.error instanceof ApiRequestError ? reservation.error.message : 'Could not load the reservation.';
    return (
      <>
        <p role="alert" className="error">
          {message}
        </p>
        <Link to="/">Back to offers</Link>
      </>
    );
  }
  return (
    <>
      <h1>Your reservation</h1>
      <ReservationPanel data={reservation.data} onExpired={() => void reservation.refetch()} />
      <p>
        <Link to="/purchases">My purchases</Link> · <Link to="/">Back to offers</Link>
      </p>
    </>
  );
}
