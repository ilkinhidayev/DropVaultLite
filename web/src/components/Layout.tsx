import { Link, Outlet } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

export function Layout() {
  const { player, logout } = useAuth();
  return (
    <>
      <header className="header">
        <Link to="/" className="brand">
          DropVault Lite
        </Link>
        <nav>
          <Link to="/">Offers</Link>
          {player && <Link to="/purchases">My purchases</Link>}
        </nav>
        <div className="who">
          {player ? (
            <>
              <span>{player.displayName}</span>
              <button type="button" onClick={logout}>
                Log out
              </button>
            </>
          ) : (
            <Link to="/login">Log in</Link>
          )}
        </div>
      </header>
      <main className="main">
        <Outlet />
      </main>
    </>
  );
}
