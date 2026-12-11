import { PurchasesTable } from '../components/PurchasesTable';
import { usePurchases } from '../hooks/usePurchases';

export function PurchasesPage() {
  const purchases = usePurchases();
  return (
    <>
      <h1>My purchases</h1>
      {purchases.isPending && <p>Loading…</p>}
      {purchases.isError && <p role="alert" className="error">Could not load your purchases.</p>}
      {purchases.data && <PurchasesTable purchases={purchases.data.purchases} />}
    </>
  );
}
