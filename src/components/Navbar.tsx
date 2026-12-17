import type { AuthUser } from '../types/marketplace';

export type AppPage = 'landing' | 'customer' | 'owner' | 'auth';

interface NavbarProps {
  currentPage: AppPage;
  user: AuthUser | null;
  onNavigate: (page: AppPage) => void;
  onLogout: () => void;
}

/**
 * Top navigation bar following a clean 3-zone structure:
 * Zone 1: Brand wordmark | Zone 2: Single-line navigation links | Zone 3: Primary auth action
 */
export function Navbar({ currentPage, user, onNavigate, onLogout }: NavbarProps) {
  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="text-base sm:text-lg font-bold tracking-tight text-slate-900 hover:text-blue-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
        >
          Local Business Marketplace
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav
          aria-label="Primary Navigation"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
        >
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className={`py-1 whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded ${
              currentPage === 'landing'
                ? 'text-blue-700 underline underline-offset-8 decoration-2'
                : ''
            }`}
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => onNavigate('customer')}
            className={`py-1 whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded ${
              currentPage === 'customer'
                ? 'text-blue-700 underline underline-offset-8 decoration-2'
                : ''
            }`}
          >
            Customer Portal
          </button>
          <button
            type="button"
            onClick={() => onNavigate('owner')}
            className={`py-1 whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded ${
              currentPage === 'owner'
                ? 'text-blue-700 underline underline-offset-8 decoration-2'
                : ''
            }`}
          >
            Owner Portal
          </button>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          {user ? (
            <button
              type="button"
              onClick={onLogout}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              Sign Out ({user.name.split(' ')[0]})
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('auth')}
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              Sign In
            </button>
          )}
        </div>
      </div>

      {/* Compact mobile navigation row */}
      <div className="md:hidden border-t border-slate-100 px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium text-slate-600">
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className={`whitespace-nowrap shrink-0 py-1 ${
            currentPage === 'landing' ? 'text-blue-700 font-semibold' : ''
          }`}
        >
          Home
        </button>
        <button
          type="button"
          onClick={() => onNavigate('customer')}
          className={`whitespace-nowrap shrink-0 py-1 ${
            currentPage === 'customer' ? 'text-blue-700 font-semibold' : ''
          }`}
        >
          Customer Portal
        </button>
        <button
          type="button"
          onClick={() => onNavigate('owner')}
          className={`whitespace-nowrap shrink-0 py-1 ${
            currentPage === 'owner' ? 'text-blue-700 font-semibold' : ''
          }`}
        >
          Owner Portal
        </button>
      </div>
    </header>
  );
}
