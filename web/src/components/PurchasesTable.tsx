import type { Purchase } from '@dropvault/shared';
import { Link } from 'react-router-dom';
import { formatDateTime } from '../format';
import { StatusBadge } from './StatusBadge';

export function PurchasesTable({ purchases }: { purchases: Purchase[] }) {
  if (purchases.length === 0) return <p className="muted">You have no purchases yet.</p>;
  return (
    <table>
      <thead>
        <tr>
          <th>Offer</th>
          <th>Quantity</th>
          <th>Time</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        {purchases.map((purchase) => (
          <tr key={purchase.id}>
            <td>{purchase.status === 'pending' ? <Link to={`/reservations/${purchase.id}`}>{purchase.offerName}</Link> : purchase.offerName}</td>
            <td>{purchase.quantity}</td>
            <td>{formatDateTime(purchase.createdAt)}</td>
            <td>
              <StatusBadge status={purchase.status} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
