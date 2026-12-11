import { Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { RequireAuth } from './components/RequireAuth';
import { LoginPage } from './pages/LoginPage';
import { OffersPage } from './pages/OffersPage';
import { PurchasesPage } from './pages/PurchasesPage';
import { ReservationPage } from './pages/ReservationPage';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<OffersPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route
          path="reservations/:id"
          element={
            <RequireAuth>
              <ReservationPage />
            </RequireAuth>
          }
        />
        <Route
          path="purchases"
          element={
            <RequireAuth>
              <PurchasesPage />
            </RequireAuth>
          }
        />
      </Route>
    </Routes>
  );
}
