import { useCallback, useEffect, useMemo, useState } from 'react';
import { Clock, Heart, Star, X } from 'lucide-react';
import { apiRequest } from '../utils/api';
import {
  loadBookingsFromStorage,
  mergeBookings,
  updateBookingStatusInStorage,
  type RequestReceiptData,
} from '../utils/bookingStorage';
import { filterShopsClient, getShopById, idsMatch } from '../utils/shopStorage';
import {
  getCurrentIstTime,
  getShopStatusSummary,
  isBusinessOpenInIst,
} from '../utils/timeIst';
import {
  BUSINESS_CATEGORIES,
  type AuthUser,
  type Booking,
  type Business,
  type EmailDeliveryResult,
  type Review,
  type ShopId,
} from '../types/marketplace';
import { BusinessDetailModal } from './BusinessDetailModal';
import { CustomerDashboard, type CustomerDashboardSection } from './CustomerDashboard';
import { OwnerAvatar } from './OwnerAvatar';
import { RequestSuccessOverlay } from './RequestSuccessOverlay';
import { SearchAutocomplete } from './SearchAutocomplete';
import { ShopImage } from './ShopImage';

interface CustomerPortalProps {
  user: AuthUser | null;
  token: string | null;
  shops: Business[];
  loadingShops: boolean;
  nowTick: Date;
  liveBookingEvent?: { seq: number; booking: Booking } | null;
  favoriteIds: ShopId[];
  onToggleFavorite: (businessId: ShopId) => void;
  onReviewUpdated: (businessId: ShopId, averageRating: number | null, reviewCount: number) => void;
  initialSearch?: string;
  initialCategory?: string;
  initialShopId?: ShopId | null;
  initialMode?: 'browse' | 'dashboard';
  initialSection?: CustomerDashboardSection;
  sectionRequestSeq?: number;
  onModeChange?: (mode: 'browse' | 'dashboard') => void;
  onClearInitialShopId?: () => void;
  onRequireCustomerAuth: () => void;
  onProfileUpdated?: (updatedUser: AuthUser) => void;
  onLogout?: () => void;
  onBookingSubmitted?: (businessName: string, emailStatus?: EmailDeliveryResult) => void;
}

/**
 * Customer Portal:
 * - Reads persistent shops from shared App state (loaded from localStorage['local_marketplace_shops'])
 * - Filters by search text, category, live IST Open Now status (auto-refreshed every 60s), and Favorites
 * - Displays shop banner pictures, circular owner avatars, ratings, heart toggle, and live IST Open/Closed badges
 * - Opens details modal with booking form & customer reviews
 */
export function CustomerPortal({
  user,
  token,
  shops,
  loadingShops,
  nowTick,
  liveBookingEvent,
  favoriteIds,
  onToggleFavorite,
  onReviewUpdated,
  initialSearch = '',
  initialCategory = 'All',
  initialShopId = null,
  initialMode = 'browse',
  initialSection = 'overview',
  sectionRequestSeq = 0,
  onModeChange,
  onClearInitialShopId,
  onRequireCustomerAuth,
  onProfileUpdated,
  onLogout,
  onBookingSubmitted,
}: CustomerPortalProps) {
  const [activeTab, setActiveTab] = useState<'browse' | 'dashboard'>(initialMode);
  const [dashboardSection, setDashboardSection] =
    useState<CustomerDashboardSection>(initialSection);
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [selectedCategory, setSelectedCategory] = useState(initialCategory || 'All');
  const [openNowOnly, setOpenNowOnly] = useState(false);
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  // Sync incoming mode when URL or App navigation changes
  useEffect(() => {
    setActiveTab(initialMode);
  }, [initialMode]);

  // Sync incoming section request (e.g. clicking "My Profile" in Navbar)
  useEffect(() => {
    if (sectionRequestSeq > 0) {
      setDashboardSection(initialSection);
      setActiveTab('dashboard');
    }
  }, [initialSection, sectionRequestSeq]);

  // Sync incoming search or category when navigated from the Home page Hero search bar
  useEffect(() => {
    if (initialSearch || (initialCategory && initialCategory !== 'All')) {
      setSearchQuery(initialSearch);
      setSelectedCategory(initialCategory || 'All');
      setActiveTab('browse');
      onModeChange?.('browse');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSearch, initialCategory]);

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [customerReviews, setCustomerReviews] = useState<Review[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);

  const [selectedBusiness, setSelectedBusiness] = useState<Business | null>(null);
  const [successReceipt, setSuccessReceipt] = useState<RequestReceiptData | null>(null);

  function switchTab(next: 'browse' | 'dashboard', nextSection?: CustomerDashboardSection) {
    setActiveTab(next);
    if (nextSection) setDashboardSection(nextSection);
    onModeChange?.(next);
  }

  const istClock = getCurrentIstTime(nowTick).formattedTime;

  const openShopById = useCallback(
    async (shopId: ShopId) => {
      const existing = getShopById(shopId, shops);
      if (existing) {
        setSelectedBusiness(existing);
        return;
      }
      try {
        const res = await apiRequest<{ business: Business }>(
          `/api/businesses/${encodeURIComponent(String(shopId))}`
        );
        setSelectedBusiness(res.business);
      } catch {
        // Ignore if shop was deleted
      }
    },
    [shops]
  );

  // Open a specific shop modal when navigated directly from Home shop card or autocomplete
  useEffect(() => {
    if (initialShopId) {
      switchTab('browse');
      openShopById(initialShopId);
      onClearInitialShopId?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialShopId, openShopById, onClearInitialShopId]);

  const fetchCustomerDashboardData = useCallback(async () => {
    if (!user || user.role !== 'customer' || !token) {
      setBookings([]);
      setCustomerReviews([]);
      return;
    }
    const localBookings = loadBookingsFromStorage(user.id);
    setLoadingBookings(true);
    setBookingError(null);
    try {
      const [bookingsRes, reviewsRes] = await Promise.all([
        apiRequest<{ bookings: Booking[] }>(`/api/bookings/customer/${user.id}`, { token }),
        apiRequest<{ reviews: Review[] }>('/api/reviews/mine', { token }).catch(() => ({
          reviews: [] as Review[],
        })),
      ]);
      setBookings(mergeBookings(bookingsRes.bookings, localBookings));
      setCustomerReviews(reviewsRes.reviews);
    } catch (err) {
      if (localBookings.length > 0) {
        setBookings(localBookings);
      } else {
        setBookingError(err instanceof Error ? err.message : 'Failed to load your requests.');
      }
    } finally {
      setLoadingBookings(false);
    }
  }, [user, token]);

  useEffect(() => {
    if (activeTab === 'dashboard') {
      fetchCustomerDashboardData();
    }
  }, [activeTab, fetchCustomerDashboardData]);

  // Apply live SSE booking status updates immediately without requiring a page refresh
  useEffect(() => {
    if (!liveBookingEvent || !user || user.role !== 'customer') return;
    const incoming = liveBookingEvent.booking;
    if (String(incoming.customer_id) !== String(user.id)) return;
    updateBookingStatusInStorage(incoming.id, incoming.status);
    setBookings((prev) => mergeBookings([incoming], prev));
  }, [liveBookingEvent, user]);

  const filteredBusinesses = useMemo(
    () =>
      filterShopsClient(shops, {
        search: searchQuery,
        category: selectedCategory,
        openNowOnly,
        now: nowTick,
        isOpenFn: isBusinessOpenInIst,
      }),
    [shops, searchQuery, selectedCategory, openNowOnly, nowTick]
  );

  const visibleBusinesses = favoritesOnly
    ? filteredBusinesses.filter((b) => favoriteIds.some((favId) => idsMatch(favId, b.id)))
    : filteredBusinesses;

  function handleReviewUpdated(
    businessId: ShopId,
    averageRating: number | null,
    reviewCount: number
  ) {
    onReviewUpdated(businessId, averageRating, reviewCount);
    setSelectedBusiness((prev) =>
      prev && idsMatch(prev.id, businessId)
        ? { ...prev, average_rating: averageRating, review_count: reviewCount }
        : prev
    );
  }

  function clearFilters() {
    setSearchQuery('');
    setSelectedCategory('All');
    setOpenNowOnly(false);
    setFavoritesOnly(false);
  }

  const hasActiveFilters = Boolean(
    searchQuery.trim() || selectedCategory !== 'All' || openNowOnly || favoritesOnly
  );

  // When signed in as a Customer viewing the dedicated Dashboard, render the full sidebar layout
  if (activeTab === 'dashboard' && user && user.role === 'customer' && token) {
    return (
      <>
        <CustomerDashboard
          user={user}
          token={token}
          shops={shops}
          bookings={bookings}
          customerReviews={customerReviews}
          loadingBookings={loadingBookings}
          bookingError={bookingError}
          nowTick={nowTick}
          initialSection={dashboardSection}
          onBrowseServices={() => switchTab('browse')}
          onBookAgain={(bizId) => openShopById(bizId)}
          onBookingCancelled={(updated) => {
            updateBookingStatusInStorage(updated.id, updated.status);
            setBookings((prev) => mergeBookings([updated], prev));
          }}
          onReviewSubmitted={(review, bizId, avg, count) => {
            setCustomerReviews((prev) => [review, ...prev]);
            handleReviewUpdated(bizId, avg, count);
          }}
          onProfileUpdated={(updatedUser) => onProfileUpdated?.(updatedUser)}
          onLogout={() => onLogout?.()}
        />

        {selectedBusiness && (
          <BusinessDetailModal
            business={selectedBusiness}
            allShops={shops}
            user={user}
            token={token}
            nowTick={nowTick}
            liveBookingEvent={liveBookingEvent}
            onClose={() => setSelectedBusiness(null)}
            onRequireCustomerAuth={() => {
              setSelectedBusiness(null);
              onRequireCustomerAuth();
            }}
            onBookingCreated={(newBooking, receipt, emailStatus) => {
              setBookings((prev) => mergeBookings([newBooking], prev));
              setSelectedBusiness(null);
              setSuccessReceipt(receipt);
              onBookingSubmitted?.(newBooking.business_name || receipt.shopName, emailStatus);
            }}
            onReviewAdded={(avg, count) =>
              handleReviewUpdated(selectedBusiness.id, avg, count)
            }
          />
        )}

        {successReceipt && (
          <RequestSuccessOverlay
            receipt={successReceipt}
            autoCloseSeconds={12}
            onDone={() => setSuccessReceipt(null)}
            onViewRequests={() => {
              setSuccessReceipt(null);
              switchTab('dashboard', 'requests');
            }}
          />
        )}
      </>
    );
  }

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      {/* Portal Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Customer Portal
          </h1>
          <p className="text-sm text-slate-600">
            Browse local services, check real-time IST availability, read reviews, and manage your
            service requests.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="inline-flex items-center gap-1.5 text-xs font-mono tabular-nums text-slate-600">
            <Clock className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            <span>{istClock}</span>
          </div>

          {/* Segmented Tab Controls */}
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => switchTab('browse')}
              className={`px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'browse'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Browse Businesses
            </button>
            <button
              type="button"
              onClick={() => switchTab('dashboard', 'overview')}
              className={`px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'dashboard'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              My Dashboard
            </button>
          </div>
        </div>
      </div>

      {/* TAB 1: Browse Local Businesses */}
      {activeTab === 'browse' && (
        <section className="space-y-6">
          {/* Prominent Responsive Search Bar with Live Autocomplete & Filters */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <div className="md:col-span-4">
                <SearchAutocomplete
                  value={searchQuery}
                  shops={shops}
                  nowTick={nowTick}
                  onChange={setSearchQuery}
                  onSubmitSearch={(q) => setSearchQuery(q)}
                  onSelectCategory={(category) => {
                    setSelectedCategory(category);
                    setSearchQuery('');
                  }}
                  onSelectShop={(shopId) => openShopById(shopId)}
                  placeholder="Search shop name, category, service, or area..."
                  inputClassName="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
              </div>

              <div className="md:col-span-3">
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  aria-label="Filter by category"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                >
                  <option value="All">All Categories</option>
                  {BUSINESS_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <button
                  type="button"
                  aria-pressed={openNowOnly}
                  onClick={() => setOpenNowOnly((prev) => !prev)}
                  className={`w-full px-3 py-2.5 text-sm font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    openNowOnly
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  Open Now Only
                </button>
              </div>

              <div className="md:col-span-2">
                <button
                  type="button"
                  aria-pressed={favoritesOnly}
                  onClick={() => setFavoritesOnly((prev) => !prev)}
                  className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-sm font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    favoritesOnly
                      ? 'bg-red-600 text-white border-red-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <Heart
                    className={`w-3.5 h-3.5 ${favoritesOnly ? 'fill-white' : 'text-red-500'}`}
                    aria-hidden="true"
                  />
                  <span>Favorites</span>
                </button>
              </div>

              <div className="md:col-span-1">
                <button
                  type="button"
                  disabled={!hasActiveFilters}
                  onClick={clearFilters}
                  aria-label="Clear filters"
                  title="Clear filters"
                  className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-45 disabled:hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                  <span className="md:hidden">Clear Filters</span>
                </button>
              </div>
            </div>
          </div>

          {/* Results Summary */}
          {!loadingShops && (
            <p className="text-xs text-slate-500 tabular-nums">
              Showing {visibleBusinesses.length} local{' '}
              {visibleBusinesses.length === 1 ? 'business' : 'businesses'}
              {openNowOnly ? ' open right now in IST' : ''}
              {favoritesOnly ? ' from your favorites' : ''}
            </p>
          )}

          {loadingShops ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3, 4, 5, 6].map((slot) => (
                <div
                  key={slot}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden h-96 animate-pulse"
                >
                  <div className="h-44 bg-slate-200" />
                  <div className="p-5 space-y-3">
                    <div className="h-4 bg-slate-200 rounded w-3/4" />
                    <div className="h-3 bg-slate-200 rounded w-1/2" />
                    <div className="h-10 bg-slate-200 rounded" />
                  </div>
                </div>
              ))}
            </div>
          ) : visibleBusinesses.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <p className="text-base font-semibold text-slate-900">No matching businesses found</p>
              <p className="text-sm text-slate-600">
                {favoritesOnly
                  ? 'You have not saved any matching shops to your favorites yet. Tap the Heart icon on any shop card.'
                  : openNowOnly
                  ? 'No listed shops matching your search are currently open in IST. Try clearing filters.'
                  : 'Try adjusting your search keyword or selecting All Categories.'}
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                >
                  Clear Filters
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {visibleBusinesses.map((business) => {
                const statusSummary = getShopStatusSummary(
                  business.open_time,
                  business.close_time,
                  nowTick,
                  business.weekly_hours
                );
                const { isOpen, hoursLabel } = statusSummary;
                const isFavorited = favoriteIds.some((favId) => idsMatch(favId, business.id));

                return (
                  <article
                    key={business.id}
                    className="bg-white border border-slate-200 rounded-xl shadow-sm hover:border-slate-300 transition-colors overflow-hidden flex flex-col justify-between"
                  >
                    <div>
                      {/* Shop Banner Image + Heart Toggle */}
                      <div className="relative h-44 bg-slate-100 border-b border-slate-100 overflow-hidden">
                        <ShopImage
                          src={business.shop_image}
                          category={business.category}
                          alt={`${business.name} storefront`}
                          className="w-full h-full object-cover"
                        />

                        <button
                          type="button"
                          onClick={() => onToggleFavorite(business.id)}
                          aria-label={
                            isFavorited
                              ? `Remove ${business.name} from favorites`
                              : `Save ${business.name} to favorites`
                          }
                          aria-pressed={isFavorited}
                          className="absolute top-3 right-3 w-9 h-9 rounded-full bg-white/95 hover:bg-white border border-slate-200 shadow-sm flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                        >
                          <Heart
                            className={`w-4 h-4 ${
                              isFavorited
                                ? 'fill-red-500 text-red-500'
                                : 'text-slate-600 hover:text-red-500'
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                      </div>

                      <div className="p-5 space-y-2.5">
                        {/* Card Header: Title + Crisp Live IST OPEN NOW / CLOSED Badge */}
                        <div className="space-y-1.5">
                          <h2 className="text-base font-bold text-slate-900 leading-snug">
                            {business.name}
                          </h2>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-bold tracking-wide border whitespace-nowrap ${
                                isOpen
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-red-50 text-red-700 border-red-200'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  isOpen ? 'bg-emerald-600' : 'bg-red-600'
                                }`}
                                aria-hidden="true"
                              />
                              {statusSummary.badgeLabel}
                            </span>
                            <span className="text-xs text-slate-600 font-medium tabular-nums">
                              {statusSummary.statusDetail}
                            </span>
                          </div>
                        </div>

                        {/* Metadata Line with Category, Area & Rating */}
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-slate-500">
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold border border-blue-100">
                            {business.category}
                          </span>
                          <span>{business.area}</span>
                          {business.review_count > 0 && business.average_rating !== null && (
                            <span className="inline-flex items-center gap-1 text-slate-800 font-semibold tabular-nums">
                              <Star
                                className="w-3.5 h-3.5 fill-amber-400 text-amber-500"
                                aria-hidden="true"
                              />
                              {business.average_rating.toFixed(1)} ({business.review_count})
                            </span>
                          )}
                        </div>

                        {/* Description */}
                        <p className="text-sm text-slate-600 line-clamp-2 leading-relaxed">
                          {business.description}
                        </p>
                      </div>
                    </div>

                    {/* Footer: Owner Avatar, Phone, Hours & Action */}
                    <div className="px-5 pb-5 pt-3 border-t border-slate-100 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <OwnerAvatar
                            src={business.owner_profile_image}
                            name={business.owner_name || 'Local Owner'}
                            sizeClass="w-7 h-7"
                          />
                          <span className="text-xs font-medium text-slate-700 truncate">
                            {business.owner_name || 'Local Owner'}
                          </span>
                        </div>
                        <span className="font-mono tabular-nums text-xs text-slate-700 shrink-0">
                          {business.phone}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                        <span className="text-slate-500">Operating Hours</span>
                        <span className="tabular-nums text-slate-800 font-medium">
                          {hoursLabel}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSelectedBusiness(business)}
                        className="w-full py-2 px-4 text-sm font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
                      >
                        View &amp; Book
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: Unauthenticated / Owner role guard for Customer Dashboard */}
      {activeTab === 'dashboard' && (
        <section className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-slate-900">
                {user?.role === 'owner'
                  ? 'Customer Dashboard is for Customer Accounts'
                  : 'Sign in as a Customer to access your dashboard'}
              </h2>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                {user?.role === 'owner'
                  ? 'You are currently signed in as a Business Owner. Switch to a Customer account to track personal bookings and reviews.'
                  : 'Track active requests, review completed services, re-book providers, and manage your profile.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onRequireCustomerAuth}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
            >
              Sign In / Register as Customer
            </button>
          </div>
        </section>
      )}

      {/* Business Details, Booking & Reviews Modal */}
      {selectedBusiness && (
        <BusinessDetailModal
          business={selectedBusiness}
          allShops={shops}
          user={user}
          token={token}
          nowTick={nowTick}
          liveBookingEvent={liveBookingEvent}
          onClose={() => setSelectedBusiness(null)}
          onRequireCustomerAuth={() => {
            setSelectedBusiness(null);
            onRequireCustomerAuth();
          }}
          onBookingCreated={(newBooking, receipt, emailStatus) => {
            setBookings((prev) => mergeBookings([newBooking], prev));
            setSelectedBusiness(null);
            setSuccessReceipt(receipt);
            onBookingSubmitted?.(newBooking.business_name || receipt.shopName, emailStatus);
          }}
          onReviewAdded={(avg, count) =>
            handleReviewUpdated(selectedBusiness.id, avg, count)
          }
        />
      )}

      {/* Full-Screen Payment-App-Style Booking Confirmation Overlay */}
      {successReceipt && (
        <RequestSuccessOverlay
          receipt={successReceipt}
          autoCloseSeconds={12}
          onDone={() => {
            setSuccessReceipt(null);
          }}
          onViewRequests={() => {
            setSuccessReceipt(null);
            switchTab('dashboard', 'requests');
          }}
        />
      )}
    </main>
  );
}
