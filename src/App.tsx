import { useState } from 'react';
import { AuthPage } from './components/AuthPage';
import { CustomerPortal } from './components/CustomerPortal';
import { LandingPage } from './components/LandingPage';
import { Navbar, type AppPage } from './components/Navbar';
import { OwnerPortal } from './components/OwnerPortal';
import type { AuthUser, UserRole } from './types/marketplace';

/**
 * Root application shell managing active view and in-memory authentication state.
 */
export default function App() {
  const [currentPage, setCurrentPage] = useState<AppPage>('landing');
  const [preferredAuthRole, setPreferredAuthRole] = useState<UserRole>('customer');
  const [postAuthPage, setPostAuthPage] = useState<AppPage | null>(null);

  // Auth state is stored strictly in React memory (not localStorage)
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);

  function handleOpenAuthWithRole(role: UserRole, redirectTo?: AppPage) {
    setPreferredAuthRole(role);
    setPostAuthPage(redirectTo ?? (role === 'owner' ? 'owner' : 'customer'));
    setCurrentPage('auth');
  }

  function handleAuthSuccess(authenticatedUser: AuthUser, authToken: string) {
    setUser(authenticatedUser);
    setToken(authToken);

    if (postAuthPage) {
      setCurrentPage(postAuthPage);
      setPostAuthPage(null);
      return;
    }

    setCurrentPage(authenticatedUser.role === 'owner' ? 'owner' : 'customer');
  }

  function handleLogout() {
    setUser(null);
    setToken(null);
    setCurrentPage('landing');
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Navbar
        currentPage={currentPage}
        user={user}
        onNavigate={(page) => {
          setPostAuthPage(null);
          setCurrentPage(page);
        }}
        onLogout={handleLogout}
      />

      <div className="flex-1">
        {currentPage === 'landing' && (
          <LandingPage
            onNavigate={(page) => setCurrentPage(page)}
            onOpenAuthWithRole={(role) => handleOpenAuthWithRole(role)}
          />
        )}

        {currentPage === 'customer' && (
          <CustomerPortal
            user={user}
            token={token}
            onRequireCustomerAuth={() => handleOpenAuthWithRole('customer', 'customer')}
          />
        )}

        {currentPage === 'owner' && (
          <OwnerPortal
            user={user}
            token={token}
            onRequireOwnerAuth={() => handleOpenAuthWithRole('owner', 'owner')}
          />
        )}

        {currentPage === 'auth' && (
          <AuthPage
            initialRole={preferredAuthRole}
            onAuthSuccess={handleAuthSuccess}
            onCancel={() => setCurrentPage('landing')}
          />
        )}
      </div>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>Local Business Marketplace · Neighborhood Service Directory</p>
          <p>Operating status calculated live in Indian Standard Time (Asia/Kolkata)</p>
        </div>
      </footer>
    </div>
  );
}
