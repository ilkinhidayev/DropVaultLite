import type { Offer } from '@dropvault/shared';
import type { ReactNode } from 'react';
import { categoryLabel, formatDateTime, formatPrice } from '../format';
import { useCountdown } from '../hooks/useCountdown';
import { Countdown } from './Countdown';

interface Props {
  offer: Offer;
  /** The server's time when the offer was loaded. */
  serverNow: string;
  /** Called once when the "opens in" countdown reaches zero, so the page can load fresh data. */
  onOpened?: () => void;
  /** Shown only when the offer is open and has units left (for example the reserve form). */
  children?: ReactNode;
}

export function OfferCard({ offer, serverNow, onOpened, children }: Props) {
  const opensIn = useCountdown(offer.opensAt, serverNow, onOpened);
  const upcoming = !opensIn.done;
  const soldOut = !upcoming && offer.available <= 0;

  return (
    <article className="card offer" data-testid="offer-card">
      <div className="muted">
        {offer.gameName} · {categoryLabel(offer.category)}
      </div>
      <h3>{offer.name}</h3>
      <div className="price">{formatPrice(offer.priceCents)}</div>
      {upcoming ? (
        <p>
          Opens in <Countdown secondsLeft={opensIn.secondsLeft} />
          <span className="muted block">{formatDateTime(offer.opensAt)}</span>
        </p>
      ) : soldOut ? (
        <p className="badge badge-bad">Sold out</p>
      ) : (
        <p>
          <strong>{offer.available}</strong> of {offer.stockTotal} left
        </p>
      )}
      {!upcoming && !soldOut && children}
    </article>
  );
}
