import { Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { OffersPage } from './pages/OffersPage';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<OffersPage />} />
        <Route path="login" element={<LoginPage />} />
      </Route>
    </Routes>
  );
}
