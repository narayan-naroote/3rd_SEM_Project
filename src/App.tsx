import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { AboutUsPage } from './components/AboutUsPage';
import { AuthPage } from './components/AuthPage';
import { CustomerPortal } from './components/CustomerPortal';
import { LandingPage } from './components/LandingPage';
import { Navbar, type AppPage } from './components/Navbar';
import { OwnerPortal } from './components/OwnerPortal';
import { apiRequest } from './utils/api';
import type { AuthUser, BookingStatus, Notification, UserRole } from './types/marketplace';

/**
 * Root application shell managing active view, in-memory authentication state,
 * persistent user favorites, home-to-customer search routing, 10-second notification polling,
 * and live toast alerts.
 */
export default function App() {
  const [currentPage, setCurrentPage] = useState<AppPage>('landing');
  const [preferredAuthRole, setPreferredAuthRole] = useState<UserRole>('customer');
  const [postAuthPage, setPostAuthPage] = useState<AppPage | null>(null);

  // Search & shop modal handoff from Home Hero to Customer Portal
  const [customerInitialSearch, setCustomerInitialSearch] = useState('');
  const [customerInitialCategory, setCustomerInitialCategory] = useState('All');
  const [customerInitialShopId, setCustomerInitialShopId] = useState<number | null>(null);

  // Auth state stored strictly in React memory
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);

  // Persistent Favorites state synced with SQLite
  const [favoriteIds, setFavoriteIds] = useState<number[]>([]);

  // Persistent two-way notifications & live toast pop-up state
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const latestKnownNotifIdRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 5000);
  }, []);

  const fetchNotifications = useCallback(
    async (announceNew: boolean) => {
      if (!user || !token) return;
      try {
        const res = await apiRequest<{ notifications: Notification[]; unreadCount: number }>(
          `/api/notifications/${user.id}`,
          { token }
        );
        setNotifications(res.notifications);
        setUnreadCount(res.unreadCount);

        const newest = res.notifications[0];
        if (
          announceNew &&
          newest &&
          newest.is_read === 0 &&
          latestKnownNotifIdRef.current !== null &&
          newest.id > latestKnownNotifIdRef.current
        ) {
          showToast(newest.message);
        }
        if (newest) {
          latestKnownNotifIdRef.current = newest.id;
        } else {
          latestKnownNotifIdRef.current = 0;
        }
      } catch {
        // Ignore transient background poll errors
      }
    },
    [user, token, showToast]
  );

  // Load favorites + poll notifications immediately on login and every 10 seconds while signed in
  useEffect(() => {
    if (!user || !token) {
      setNotifications([]);
      setUnreadCount(0);
      setFavoriteIds([]);
      latestKnownNotifIdRef.current = null;
      return;
    }

    apiRequest<{ favoriteIds: number[] }>('/api/favorites', { token })
      .then((res) => setFavoriteIds(res.favoriteIds))
      .catch(() => setFavoriteIds([]));

    fetchNotifications(false);
    const intervalId = window.setInterval(() => {
      fetchNotifications(true);
    }, 10_000);

    return () => window.clearInterval(intervalId);
  }, [user, token, fetchNotifications]);

  async function handleToggleFavorite(businessId: number) {
    if (!user || !token) {
      showToast('Please sign in to save your favorite shops.');
      handleOpenAuthWithRole('customer', currentPage === 'auth' ? 'landing' : currentPage);
      return;
    }

    const wasFavorited = favoriteIds.includes(businessId);
    setFavoriteIds((prev) =>
      wasFavorited ? prev.filter((id) => id !== businessId) : [...prev, businessId]
    );

    try {
      await apiRequest(`/api/favorites/${businessId}`, {
        method: wasFavorited ? 'DELETE' : 'POST',
        token,
      });
      showToast(wasFavorited ? 'Removed from favorites.' : 'Saved to your favorites.');
    } catch {
      // Revert optimistic update on failure
      setFavoriteIds((prev) =>
        wasFavorited ? [...prev, businessId] : prev.filter((id) => id !== businessId)
      );
      showToast('Could not update favorites right now.');
    }
  }

  async function handleMarkNotificationRead(notificationId: number) {
    if (!token) return;
    try {
      await apiRequest(`/api/notifications/${notificationId}/read`, {
        method: 'PATCH',
        token,
      });
      setNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, is_read: 1 } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch {
      // No-op on transient failure
    }
  }

  async function handleMarkAllNotificationsRead() {
    if (!user || !token) return;
    try {
      await apiRequest(`/api/notifications/user/${user.id}/read-all`, {
        method: 'PATCH',
        token,
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
      setUnreadCount(0);
    } catch {
      // No-op on transient failure
    }
  }

  function handleOpenAuthWithRole(role: UserRole, redirectTo?: AppPage) {
    setPreferredAuthRole(role);
    setPostAuthPage(redirectTo ?? (role === 'owner' ? 'owner' : 'customer'));
    setCurrentPage('auth');
  }

  function handleAuthSuccess(authenticatedUser: AuthUser, authToken: string) {
    latestKnownNotifIdRef.current = null;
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
    setFavoriteIds([]);
    setNotifications([]);
    setUnreadCount(0);
    latestKnownNotifIdRef.current = null;
    setCurrentPage('landing');
  }

  function handleSearchFromHome(searchQuery: string, category = 'All') {
    setCustomerInitialSearch(searchQuery);
    setCustomerInitialCategory(category);
    setCustomerInitialShopId(null);
    setCurrentPage('customer');
  }

  function handleOpenShopFromHome(shopId: number) {
    setCustomerInitialSearch('');
    setCustomerInitialCategory('All');
    setCustomerInitialShopId(shopId);
    setCurrentPage('customer');
  }

  function handleBookingSubmitted(businessName: string) {
    showToast(`Service request sent to ${businessName}. The shop owner has been notified.`);
    fetchNotifications(false);
  }

  function handleOwnerStatusUpdated(status: BookingStatus, customerName: string) {
    if (status === 'Accepted') {
      showToast(`Accepted ${customerName}'s request. Notification sent to customer.`);
    } else if (status === 'Completed') {
      showToast(`Marked ${customerName}'s request as Completed. Notification sent to customer.`);
    }
    fetchNotifications(false);
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Navbar
        currentPage={currentPage}
        user={user}
        notifications={notifications}
        unreadCount={unreadCount}
        onNavigate={(page) => {
          setPostAuthPage(null);
          if (page === 'customer' && currentPage !== 'customer') {
            setCustomerInitialSearch('');
            setCustomerInitialCategory('All');
            setCustomerInitialShopId(null);
          }
          setCurrentPage(page);
        }}
        onLogout={handleLogout}
        onMarkNotificationRead={handleMarkNotificationRead}
        onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
      />

      <div className="flex-1">
        {currentPage === 'landing' && (
          <LandingPage
            favoriteIds={favoriteIds}
            onToggleFavorite={handleToggleFavorite}
            onNavigate={(page) => setCurrentPage(page)}
            onOpenAuthWithRole={(role) => handleOpenAuthWithRole(role)}
            onSearchFromHome={handleSearchFromHome}
            onOpenShopFromHome={handleOpenShopFromHome}
          />
        )}

        {currentPage === 'about' && (
          <AboutUsPage onNavigate={(page) => setCurrentPage(page)} />
        )}

        {currentPage === 'customer' && (
          <CustomerPortal
            user={user}
            token={token}
            favoriteIds={favoriteIds}
            onToggleFavorite={handleToggleFavorite}
            initialSearch={customerInitialSearch}
            initialCategory={customerInitialCategory}
            initialShopId={customerInitialShopId}
            onClearInitialShopId={() => setCustomerInitialShopId(null)}
            onRequireCustomerAuth={() => handleOpenAuthWithRole('customer', 'customer')}
            onBookingSubmitted={handleBookingSubmitted}
          />
        )}

        {currentPage === 'owner' && (
          <OwnerPortal
            user={user}
            token={token}
            onRequireOwnerAuth={() => handleOpenAuthWithRole('owner', 'owner')}
            onStatusUpdated={handleOwnerStatusUpdated}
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

      {/* Live Toast Notification Pop-up */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-sm bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg border border-slate-700 flex items-start gap-3"
        >
          <Bell className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-xs sm:text-sm leading-relaxed flex-1">{toastMessage}</p>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            aria-label="Dismiss notification"
            className="text-slate-400 hover:text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>Local Business Market Place · Neighborhood Service Directory</p>
          <p>Operating status calculated live in Indian Standard Time (Asia/Kolkata)</p>
        </div>
      </footer>
    </div>
  );
}
