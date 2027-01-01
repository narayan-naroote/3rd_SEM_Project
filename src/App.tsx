import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { AboutUsPage } from './components/AboutUsPage';
import { AuthPage } from './components/AuthPage';
import { BrandLogo } from './components/BrandLogo';
import { CustomerPortal } from './components/CustomerPortal';
import { LandingPage } from './components/LandingPage';
import { Navbar, type AppPage } from './components/Navbar';
import { OwnerPortal } from './components/OwnerPortal';
import {
  ApiError,
  apiRequest,
  clearStoredAuthToken,
  getStoredAuthToken,
  saveStoredAuthToken,
} from './utils/api';
import { updateBookingStatusInStorage } from './utils/bookingStorage';
import { calculateShopRating, loadAllReviewsFromStorage } from './utils/reviewStorage';
import {
  idsMatch,
  loadShopsFromStorage,
  migrateLegacyStoredShops,
  saveShopsToStorage,
} from './utils/shopStorage';
import { msUntilNextMinute } from './utils/timeIst';
import type {
  AuthUser,
  Booking,
  BookingStatus,
  Business,
  EmailDeliveryResult,
  Notification,
  ShopId,
  UserRole,
} from './types/marketplace';

/**
 * Root application shell managing:
 * - Persistent shop list stored in localStorage ('local_marketplace_shops'), seeded from backend only when empty
 * - Single synchronized 60-second live IST timer (nowTick) shared across Navbar, Home, Customer & Owner portals
 * - Active view, in-memory authentication state, favorites, notification polling, and live toast alerts
 */
function resolveRouteFromPath(pathname: string): {
  page: AppPage;
  customerMode: 'browse' | 'dashboard';
  authMode?: 'login' | 'register';
} {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/customer/dashboard') return { page: 'customer', customerMode: 'dashboard' };
  if (clean === '/customer') return { page: 'customer', customerMode: 'browse' };
  if (clean === '/owner/dashboard' || clean === '/owner') {
    return { page: 'owner', customerMode: 'browse' };
  }
  if (clean === '/about') return { page: 'about', customerMode: 'browse' };
  if (clean === '/signup') return { page: 'auth', customerMode: 'browse', authMode: 'register' };
  if (clean === '/login' || clean === '/auth') {
    return { page: 'auth', customerMode: 'browse', authMode: 'login' };
  }
  return { page: 'landing', customerMode: 'browse' };
}

function buildPathForRoute(page: AppPage, customerMode: 'browse' | 'dashboard'): string {
  switch (page) {
    case 'customer':
      return customerMode === 'dashboard' ? '/customer/dashboard' : '/customer';
    case 'owner':
      return '/owner/dashboard';
    case 'about':
      return '/about';
    case 'auth':
      return '/auth';
    case 'landing':
    default:
      return '/';
  }
}

export default function App() {
  const initialRoute = useRef(
    typeof window !== 'undefined'
      ? resolveRouteFromPath(window.location.pathname)
      : { page: 'landing' as AppPage, customerMode: 'browse' as const }
  );
  const [currentPage, setCurrentPage] = useState<AppPage>(initialRoute.current.page);
  const [customerMode, setCustomerMode] = useState<'browse' | 'dashboard'>(
    initialRoute.current.customerMode
  );
  const [preferredAuthRole, setPreferredAuthRole] = useState<UserRole>('customer');
  const [preferredAuthMode, setPreferredAuthMode] = useState<'login' | 'register'>(
    initialRoute.current.authMode ?? 'login'
  );
  const [postAuthPage, setPostAuthPage] = useState<AppPage | null>(null);
  const [customerProfileRequestSeq, setCustomerProfileRequestSeq] = useState(0);
  const [ownerProfileRequestSeq, setOwnerProfileRequestSeq] = useState(0);

  const navigateTo = useCallback(
    (page: AppPage, mode: 'browse' | 'dashboard' = 'browse', replace = false) => {
      setCurrentPage(page);
      if (page === 'customer') {
        setCustomerMode(mode);
      }
      if (typeof window !== 'undefined') {
        const targetPath = buildPathForRoute(page, page === 'customer' ? mode : 'browse');
        if (window.location.pathname !== targetPath) {
          if (replace) {
            window.history.replaceState({}, '', targetPath);
          } else {
            window.history.pushState({}, '', targetPath);
          }
        }
      }
    },
    []
  );

  // Sync app view when browser back/forward buttons are used
  useEffect(() => {
    const onPopState = () => {
      const next = resolveRouteFromPath(window.location.pathname);
      setCurrentPage(next.page);
      setCustomerMode(next.customerMode);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Centralized live clock aligned to exact IST minute rollovers + tab focus/visibility sync
  const [nowTick, setNowTick] = useState<Date>(() => new Date());

  useEffect(() => {
    let timeoutId: number | null = null;
    const scheduleNextTick = () => {
      const now = new Date();
      timeoutId = window.setTimeout(() => {
        setNowTick(new Date());
        scheduleNextTick();
      }, msUntilNextMinute(now));
    };

    const handleSyncNow = () => {
      setNowTick(new Date());
    };

    scheduleNextTick();
    window.addEventListener('focus', handleSyncNow);
    document.addEventListener('visibilitychange', handleSyncNow);

    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      window.removeEventListener('focus', handleSyncNow);
      document.removeEventListener('visibilitychange', handleSyncNow);
    };
  }, []);

  // Load shops from localStorage immediately on mount; only fall back to API seeds if localStorage is null
  const [shops, setShops] = useState<Business[]>([]);
  const [loadingShops, setLoadingShops] = useState<boolean>(true);

  useEffect(() => {
    let active = true;
    const stored = loadShopsFromStorage();

    if (stored !== null) {
      const migrated = migrateLegacyStoredShops(stored);
      // Sync recalculated ratings from any reviews saved in localStorage
      const savedReviews = loadAllReviewsFromStorage();
      const syncedShops = migrated.shops.map((shop) => {
        const shopReviews = savedReviews.filter((r) => idsMatch(r.business_id, shop.id));
        if (shopReviews.length === 0) return shop;
        const stats = calculateShopRating(shopReviews);
        return {
          ...shop,
          average_rating: stats.average_rating,
          review_count: Math.max(shop.review_count || 0, stats.review_count),
        };
      });
      setShops(syncedShops);
      if (migrated.changed) {
        saveShopsToStorage(syncedShops);
      }
      setLoadingShops(false);
    } else {
      setLoadingShops(true);
    }

    apiRequest<{ businesses: Business[] }>('/api/businesses')
      .then((res) => {
        if (!active) return;
        setShops(res.businesses);
        saveShopsToStorage(res.businesses);
      })
      .catch(() => {
        if (active && stored === null) setShops([]);
      })
      .finally(() => {
        if (active) setLoadingShops(false);
      });

    return () => {
      active = false;
    };
  }, []);

  // Search & shop modal handoff from Home Hero to Customer Portal
  const [customerInitialSearch, setCustomerInitialSearch] = useState('');
  const [customerInitialCategory, setCustomerInitialCategory] = useState('All');
  const [customerInitialShopId, setCustomerInitialShopId] = useState<ShopId | null>(null);

  // Persistent auth state restored automatically via HttpOnly session cookie
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);

  // Persistent Favorites state synced with SQLite (plus local fallback for locally registered shops)
  const [favoriteIds, setFavoriteIds] = useState<ShopId[]>([]);

  // Persistent two-way notifications, live SSE booking sync & toast pop-up state
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [updatingBookingId, setUpdatingBookingId] = useState<ShopId | null>(null);
  const [toast, setToast] = useState<{ title?: string; message: string } | null>(null);
  const [liveBookingEvent, setLiveBookingEvent] = useState<{
    seq: number;
    booking: Booking;
  } | null>(null);
  const latestKnownNotifIdRef = useRef<number | null>(null);
  const liveEventSeqRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, title?: string) => {
    setToast({ title, message });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 5500);
  }, []);

  const [sessionError, setSessionError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);

  const restoreSession = useCallback(async (isActiveRef?: { current: boolean }) => {
    const storedToken = getStoredAuthToken();
    setAuthLoading(true);
    try {
      const res = await apiRequest<{ user: AuthUser; token: string }>('/api/auth/me', {
        token: storedToken,
      });
      if (isActiveRef && !isActiveRef.current) return;
      setSessionError(null);
      setUser(res.user);
      setToken(res.token);
      if (res.token) {
        saveStoredAuthToken(res.token);
      }
    } catch (err) {
      if (isActiveRef && !isActiveRef.current) return;
      const isUnauthorized = err instanceof ApiError && err.status === 401;
      if (isUnauthorized) {
        if (storedToken) {
          clearStoredAuthToken();
        }
        setSessionError(null);
        return;
      }
      // Keep the stored token intact on transient network/server errors and offer retry
      if (storedToken) {
        setSessionError(
          err instanceof ApiError
            ? err.message
            : 'Unable to load your account information right now. Please retry.'
        );
      }
    } finally {
      if (!isActiveRef || isActiveRef.current) {
        setAuthLoading(false);
      }
    }
  }, []);

  // Restore active persistent session on initial load (cookie + Bearer token fallback for iframes)
  useEffect(() => {
    const activeRef = { current: true };
    void restoreSession(activeRef);
    return () => {
      activeRef.current = false;
    };
  }, [restoreSession]);

  // Shop mutation handlers that immediately update BOTH React state and localStorage
  const handleShopCreated = useCallback(
    (newShop: Business) => {
      setShops((prev) => {
        const next = [newShop, ...prev.filter((s) => !idsMatch(s.id, newShop.id))];
        saveShopsToStorage(next);
        return next;
      });
      showToast(`"${newShop.name}" is now live in the marketplace.`, 'Shop registered successfully!');
    },
    [showToast]
  );

  const handleShopUpdated = useCallback(
    (updatedShop: Business) => {
      setShops((prev) => {
        const next = prev.map((s) => (idsMatch(s.id, updatedShop.id) ? updatedShop : s));
        saveShopsToStorage(next);
        return next;
      });
      showToast(`"${updatedShop.name}" details and hours updated.`);
    },
    [showToast]
  );

  const handleShopDeleted = useCallback(
    (shopId: ShopId) => {
      setShops((prev) => {
        const next = prev.filter((s) => !idsMatch(s.id, shopId));
        saveShopsToStorage(next);
        return next;
      });
      showToast('Shop listing removed.');
    },
    [showToast]
  );

  const handleShopReviewUpdated = useCallback(
    (businessId: ShopId, averageRating: number | null, reviewCount: number) => {
      setShops((prev) => {
        const next = prev.map((item) =>
          idsMatch(item.id, businessId)
            ? { ...item, average_rating: averageRating, review_count: reviewCount }
            : item
        );
        saveShopsToStorage(next);
        return next;
      });
    },
    []
  );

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
          showToast(newest.message, newest.title);
        }
        if (newest) {
          latestKnownNotifIdRef.current = newest.id;
        } else {
          latestKnownNotifIdRef.current = 0;
        }
      } catch {
        // Ignore transient background fetch errors
      }
    },
    [user, token, showToast]
  );

  // Load favorites + offline notifications immediately on login and subscribe to real-time SSE stream
  useEffect(() => {
    if (!user || !token) {
      setNotifications([]);
      setUnreadCount(0);
      setFavoriteIds([]);
      setLiveBookingEvent(null);
      latestKnownNotifIdRef.current = null;
      return;
    }

    apiRequest<{ favoriteIds: number[] }>('/api/favorites', { token })
      .then((res) => setFavoriteIds(res.favoriteIds))
      .catch(() => setFavoriteIds([]));

    fetchNotifications(false);

    const stream = new EventSource('/api/events/stream', { withCredentials: true });

    stream.onmessage = (event: MessageEvent) => {
      try {
        const payload = JSON.parse(event.data) as {
          type?: string;
          notification?: Notification;
          notificationId?: number;
          all?: boolean;
          unreadCount?: number;
          booking?: Booking;
          business?: Business;
        };

        if (payload.type === 'business_updated' && payload.business) {
          const updatedBiz = payload.business;
          setShops((prev) => {
            const exists = prev.some((s) => idsMatch(s.id, updatedBiz.id));
            const next = exists
              ? prev.map((s) => (idsMatch(s.id, updatedBiz.id) ? updatedBiz : s))
              : [updatedBiz, ...prev];
            saveShopsToStorage(next);
            return next;
          });
          return;
        }

        if (payload.type === 'notification' && payload.notification) {
          const incomingNotif = payload.notification;
          setNotifications((prev) => {
            if (prev.some((item) => item.id === incomingNotif.id)) {
              return prev;
            }
            return [incomingNotif, ...prev];
          });
          if (typeof payload.unreadCount === 'number') {
            setUnreadCount(payload.unreadCount);
          } else if (incomingNotif.is_read === 0) {
            setUnreadCount((count) => count + 1);
          }
          latestKnownNotifIdRef.current = Math.max(
            latestKnownNotifIdRef.current ?? 0,
            incomingNotif.id
          );
          showToast(incomingNotif.message, incomingNotif.title);
          return;
        }

        if (payload.type === 'notifications_read') {
          if (payload.all) {
            setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
          } else if (typeof payload.notificationId === 'number') {
            setNotifications((prev) =>
              prev.map((n) => (n.id === payload.notificationId ? { ...n, is_read: 1 } : n))
            );
          }
          if (typeof payload.unreadCount === 'number') {
            setUnreadCount(payload.unreadCount);
          }
          return;
        }

        if (
          (payload.type === 'booking_created' || payload.type === 'booking_updated') &&
          payload.booking
        ) {
          const updatedBooking = payload.booking;
          if (payload.type === 'booking_updated') {
            setNotifications((prev) =>
              prev.map((n) =>
                n.booking_id !== null && idsMatch(n.booking_id, updatedBooking.id)
                  ? { ...n, booking_status: updatedBooking.status }
                  : n
              )
            );
          }
          liveEventSeqRef.current += 1;
          setLiveBookingEvent({ seq: liveEventSeqRef.current, booking: updatedBooking });
        }
      } catch {
        // Ignore malformed event payloads
      }
    };

    return () => {
      stream.onmessage = null;
      stream.close();
    };
  }, [user, token, fetchNotifications, showToast]);

  async function handleToggleFavorite(businessId: ShopId) {
    if (!user || !token) {
      showToast('Please sign in to save your favorite shops.');
      handleOpenAuthWithRole('customer', currentPage === 'auth' ? 'landing' : currentPage);
      return;
    }

    const wasFavorited = favoriteIds.some((favId) => idsMatch(favId, businessId));
    setFavoriteIds((prev) =>
      wasFavorited ? prev.filter((id) => !idsMatch(id, businessId)) : [...prev, businessId]
    );

    try {
      await apiRequest(`/api/favorites/${encodeURIComponent(String(businessId))}`, {
        method: wasFavorited ? 'DELETE' : 'POST',
        token,
      });
      showToast(wasFavorited ? 'Removed from favorites.' : 'Saved to your favorites.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      // Keep favorite toggle working cleanly for locally registered shops not yet in SQLite
      if (/not found|invalid/i.test(msg)) {
        showToast(wasFavorited ? 'Removed from favorites.' : 'Saved to your favorites.');
        return;
      }
      // Revert optimistic update on genuine failure
      setFavoriteIds((prev) =>
        wasFavorited ? [...prev, businessId] : prev.filter((id) => !idsMatch(id, businessId))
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
    setPreferredAuthMode('login');
    setPostAuthPage(redirectTo ?? (role === 'owner' ? 'owner' : 'customer'));
    navigateTo('auth');
  }

  function handleAuthSuccess(authenticatedUser: AuthUser, authToken: string) {
    latestKnownNotifIdRef.current = null;
    setSessionError(null);
    setCustomerProfileRequestSeq(0);
    setOwnerProfileRequestSeq(0);
    setAuthLoading(false);
    setUser(authenticatedUser);
    setToken(authToken);
    if (authToken) {
      saveStoredAuthToken(authToken);
    }

    if (postAuthPage && postAuthPage !== 'auth') {
      if (postAuthPage === 'owner' && authenticatedUser.role === 'owner') {
        setPostAuthPage(null);
        navigateTo('owner', 'browse', true);
        return;
      }
      if (postAuthPage === 'customer' && authenticatedUser.role === 'customer') {
        setPostAuthPage(null);
        navigateTo('customer', 'dashboard', true);
        return;
      }
      if (postAuthPage === 'landing' || postAuthPage === 'about') {
        setPostAuthPage(null);
        navigateTo(postAuthPage, 'browse', true);
        return;
      }
    }

    setPostAuthPage(null);
    if (authenticatedUser.role === 'owner') {
      navigateTo('owner', 'browse', true);
    } else {
      navigateTo('customer', 'dashboard', true);
    }
  }

  async function handleLogout() {
    const activeToken = token || getStoredAuthToken();
    setUser(null);
    setToken(null);
    setSessionError(null);
    setCustomerProfileRequestSeq(0);
    setOwnerProfileRequestSeq(0);
    clearStoredAuthToken();
    setFavoriteIds([]);
    setNotifications([]);
    setUnreadCount(0);
    setLiveBookingEvent(null);
    latestKnownNotifIdRef.current = null;
    navigateTo('landing', 'browse', true);

    try {
      await apiRequest('/api/auth/logout', {
        method: 'POST',
        token: activeToken,
      });
    } catch {
      // Cookie and local state already cleared
    }
  }

  function handleSearchFromHome(searchQuery: string, category = 'All') {
    setCustomerInitialSearch(searchQuery);
    setCustomerInitialCategory(category);
    setCustomerInitialShopId(null);
    navigateTo('customer', 'browse');
  }

  function handleOpenShopFromHome(shopId: ShopId) {
    setCustomerInitialSearch('');
    setCustomerInitialCategory('All');
    setCustomerInitialShopId(shopId);
    navigateTo('customer', 'browse');
  }

  function formatEmailDeliveryNote(emailStatus?: EmailDeliveryResult): string {
    if (!emailStatus) return '';
    if (emailStatus.status === 'sent') return ' Email sent.';
    if (emailStatus.status === 'failed') return ' Email delivery failed.';
    return ' Email service not configured.';
  }

  function handleBookingSubmitted(businessName: string, emailStatus?: EmailDeliveryResult) {
    fetchNotifications(false);
    const emailNote = formatEmailDeliveryNote(emailStatus);
    if (emailNote) {
      showToast(`In-app notification sent to ${businessName}.${emailNote}`, 'Request Sent');
    }
  }

  function handleOwnerStatusUpdated(
    status: BookingStatus,
    customerName: string,
    emailStatus?: EmailDeliveryResult
  ) {
    const emailNote = formatEmailDeliveryNote(emailStatus);
    if (status === 'Accepted') {
      showToast(
        `Accepted ${customerName}'s request. In-app notification sent.${emailNote}`,
        'Request Accepted'
      );
    } else if (status === 'Rejected') {
      showToast(
        `Rejected ${customerName}'s request. In-app notification sent.${emailNote}`,
        'Request Rejected'
      );
    } else if (status === 'Completed') {
      showToast(
        `Marked ${customerName}'s request as Completed. In-app notification sent.${emailNote}`,
        'Request Completed'
      );
    }
    fetchNotifications(false);
  }

  const handleOwnerUpdateBookingStatus = useCallback(
    async (bookingId: ShopId, status: BookingStatus) => {
      if (!token) return;
      setUpdatingBookingId(bookingId);
      try {
        const res = await apiRequest<{
          booking: Booking;
          emailStatus?: EmailDeliveryResult;
        }>(`/api/bookings/${encodeURIComponent(String(bookingId))}/status`, {
          method: 'PATCH',
          token,
          body: { status },
        });
        updateBookingStatusInStorage(bookingId, res.booking.status);
        setNotifications((prev) =>
          prev.map((n) =>
            n.booking_id !== null && idsMatch(n.booking_id, bookingId)
              ? { ...n, booking_status: res.booking.status }
              : n
          )
        );
        liveEventSeqRef.current += 1;
        setLiveBookingEvent({ seq: liveEventSeqRef.current, booking: res.booking });
        handleOwnerStatusUpdated(status, res.booking.customer_name, res.emailStatus);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to update booking status.';
        showToast(message, 'Update Failed');
      } finally {
        setUpdatingBookingId(null);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [token, showToast]
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Navbar
        currentPage={currentPage}
        user={user}
        nowTick={nowTick}
        notifications={notifications}
        unreadCount={unreadCount}
        onNavigate={(page) => {
          setPostAuthPage(null);
          if (page === 'customer' && currentPage !== 'customer') {
            setCustomerInitialSearch('');
            setCustomerInitialCategory('All');
            setCustomerInitialShopId(null);
            navigateTo('customer', user?.role === 'customer' ? 'dashboard' : 'browse');
            return;
          }
          navigateTo(page);
        }}
        onOpenProfile={() => {
          if (!user) {
            navigateTo('auth');
            return;
          }
          if (user.role === 'owner') {
            setOwnerProfileRequestSeq((n) => n + 1);
            navigateTo('owner', 'browse');
          } else {
            setCustomerProfileRequestSeq((n) => n + 1);
            navigateTo('customer', 'dashboard');
          }
        }}
        onLogout={handleLogout}
        onMarkNotificationRead={handleMarkNotificationRead}
        onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
      />

      <div className="flex-1">
        {sessionError && !user && (
          <div
            role="alert"
            className="max-w-6xl mx-auto px-4 sm:px-6 pt-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-xl">
              <span>{sessionError}</span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void restoreSession()}
                  className="px-3 py-1 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => setSessionError(null)}
                  className="px-2 py-1 text-xs font-medium text-amber-800 hover:text-amber-950"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        )}
        {currentPage === 'landing' && (
          <LandingPage
            shops={shops}
            loadingShops={loadingShops}
            nowTick={nowTick}
            favoriteIds={favoriteIds}
            user={user}
            notifications={notifications}
            unreadCount={unreadCount}
            updatingBookingId={updatingBookingId}
            onMarkNotificationRead={handleMarkNotificationRead}
            onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
            onUpdateBookingStatus={handleOwnerUpdateBookingStatus}
            onToggleFavorite={handleToggleFavorite}
            onNavigate={(page) =>
              navigateTo(
                page,
                page === 'customer' && user?.role === 'customer' ? 'dashboard' : 'browse'
              )
            }
            onOpenAuthWithRole={(role) => handleOpenAuthWithRole(role)}
            onSearchFromHome={handleSearchFromHome}
            onOpenShopFromHome={handleOpenShopFromHome}
          />
        )}

        {currentPage === 'about' && (
          <AboutUsPage onNavigate={(page) => navigateTo(page)} />
        )}

        {currentPage === 'customer' &&
          (authLoading && customerMode === 'dashboard' && !user ? (
            <main className="max-w-6xl mx-auto px-4 sm:px-6 py-20 flex flex-col items-center justify-center gap-3 text-slate-600">
              <div className="w-8 h-8 rounded-full border-2 border-slate-200 border-t-blue-700 animate-spin" aria-hidden="true" />
              <p className="text-sm font-medium">Loading your account...</p>
            </main>
          ) : (
            <CustomerPortal
              user={user}
              token={token}
              shops={shops}
              loadingShops={loadingShops}
              nowTick={nowTick}
              liveBookingEvent={liveBookingEvent}
              favoriteIds={favoriteIds}
              onToggleFavorite={handleToggleFavorite}
              onReviewUpdated={handleShopReviewUpdated}
              initialSearch={customerInitialSearch}
              initialCategory={customerInitialCategory}
              initialShopId={customerInitialShopId}
              initialMode={customerMode}
              initialSection={customerProfileRequestSeq > 0 ? 'profile' : 'overview'}
              sectionRequestSeq={customerProfileRequestSeq}
              onModeChange={(mode) => {
                setCustomerMode(mode);
                if (typeof window !== 'undefined') {
                  const target = buildPathForRoute('customer', mode);
                  if (window.location.pathname !== target) {
                    window.history.pushState({}, '', target);
                  }
                }
              }}
              onClearInitialShopId={() => setCustomerInitialShopId(null)}
              onRequireCustomerAuth={() => handleOpenAuthWithRole('customer', 'customer')}
              onProfileUpdated={(updatedUser) => {
                setUser(updatedUser);
                showToast('Profile updated successfully.', 'Profile Saved');
              }}
              onLogout={handleLogout}
              onBookingSubmitted={handleBookingSubmitted}
            />
          ))}

        {currentPage === 'owner' &&
          (authLoading && !user ? (
            <main className="max-w-6xl mx-auto px-4 sm:px-6 py-20 flex flex-col items-center justify-center gap-3 text-slate-600">
              <div className="w-8 h-8 rounded-full border-2 border-slate-200 border-t-blue-700 animate-spin" aria-hidden="true" />
              <p className="text-sm font-medium">Loading your account...</p>
            </main>
          ) : (
            <OwnerPortal
              user={user}
              token={token}
              allShops={shops}
              nowTick={nowTick}
              liveBookingEvent={liveBookingEvent}
              notifications={notifications}
              unreadCount={unreadCount}
              updatingBookingId={updatingBookingId}
              onMarkNotificationRead={handleMarkNotificationRead}
              onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
              onUpdateBookingStatus={handleOwnerUpdateBookingStatus}
              onShopCreated={handleShopCreated}
              onShopUpdated={handleShopUpdated}
              onShopDeleted={handleShopDeleted}
              onUserUpdated={(updatedUser) => {
                setUser(updatedUser);
                setShops((prev) =>
                  prev.map((shop) =>
                    String(shop.owner_id) === String(updatedUser.id)
                      ? {
                          ...shop,
                          owner_name: updatedUser.name,
                          owner_profile_image: updatedUser.profile_image || shop.owner_profile_image,
                        }
                      : shop
                  )
                );
                showToast('Profile updated successfully.', 'Profile Saved');
              }}
              initialTab={ownerProfileRequestSeq > 0 ? 'profile' : 'dashboard'}
              tabRequestSeq={ownerProfileRequestSeq}
              onRequireOwnerAuth={() => handleOpenAuthWithRole('owner', 'owner')}
              onStatusUpdated={handleOwnerStatusUpdated}
            />
          ))}

        {currentPage === 'auth' && (
          <AuthPage
            initialRole={preferredAuthRole}
            initialMode={preferredAuthMode}
            onAuthSuccess={handleAuthSuccess}
            onCancel={() => navigateTo('landing')}
          />
        )}
      </div>

      {/* Live Toast Notification Pop-up */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-sm bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg border border-slate-700 flex items-start gap-3"
        >
          <Bell className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="flex-1 space-y-0.5">
            {toast.title && (
              <p className="text-xs font-bold text-white leading-tight">{toast.title}</p>
            )}
            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">{toast.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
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
          <div className="flex items-center gap-3">
            <BrandLogo variant="full" size="sm" />
            <span className="hidden sm:inline text-slate-300" aria-hidden="true">|</span>
            <span className="hidden sm:inline">Neighborhood Service Directory</span>
          </div>
          <p>Operating status calculated live in Indian Standard Time (Asia/Kolkata)</p>
        </div>
      </footer>
    </div>
  );
}
