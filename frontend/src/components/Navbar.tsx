import { Link } from 'react-router-dom';
import { Film, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface NavbarProps {
  currentView: string;
  onNavigate: (view: string) => void;
}

export function Navbar({ currentView, onNavigate }: NavbarProps) {
  const { user, logout } = useAuth();
  const moviesActive = ['movies', 'movie-details', 'booking'].includes(currentView);
  const bookingsActive = ['bookings', 'confirmation'].includes(currentView);

  return (
    <header className="cinema-header">
      <nav className="cinema-nav" aria-label="Main navigation">
        <button className="cinema-brand" onClick={() => onNavigate('movies')}>
          <Film size={21} aria-hidden="true" /> CineSpot
        </button>
        <div className="cinema-nav-links">
          <button aria-current={moviesActive ? 'page' : undefined} onClick={() => onNavigate('movies')}>Movies</button>
          {user && <button aria-current={bookingsActive ? 'page' : undefined} onClick={() => onNavigate('bookings')}>My bookings</button>}
          {user?.role === 'ADMIN' && <button aria-current={currentView === 'admin' ? 'page' : undefined} onClick={() => onNavigate('admin')}>Admin</button>}
          {user?.role === 'ADMIN' && currentView === 'admin' && <Link to="/admin/theatres">Theatres</Link>}
          {user
            ? <button className="cinema-account" onClick={logout} aria-label="Sign out" title={'Sign out of ' + user.name}><LogOut size={17} aria-hidden="true" /></button>
            : <button className="cinema-account" aria-current={currentView === 'login' ? 'page' : undefined} onClick={() => onNavigate('login')}>Sign in</button>}
        </div>
      </nav>
    </header>
  );
}
