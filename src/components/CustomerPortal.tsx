import { useCallback, useEffect, useState } from 'react';
import { Clock, Search, Star, X } from 'lucide-react';
import { apiRequest } from '../utils/api';
import {
  formatOperatingHours,
  getCurrentIstTime,
  isBusinessOpenInIst,
} from '../utils/timeIst';
import {
  BUSINESS_CATEGORIES,
  DEFAULT_OWNER_AVATAR,
  DEFAULT_SHOP_IMAGE,
  type AuthUser,
  type Booking,
  type Business,
} from '../types/marketplace';
import { BusinessDetailModal } from './BusinessDetailModal';

interface CustomerPortalProps {
  user: AuthUser | null;
  token: string | null;
  onRequireCustomerAuth: () => void;
}

/**
 * Customer Portal:
 * - Prominent search bar & filters querying GET /api/businesses?search=...&category=...&openNow=...
 * - Displays shop banner pictures, circular owner avatars, ratings, and live IST Open/Closed badges
 * - Opens details modal with booking form & customer reviews
 * - "My Requests" tab displaying Pending / Accepted / Completed statuses
 */
export function CustomerPortal({
  user,
  token,
  onRequireCustomerAuth,
}: CustomerPortalProps) {
  const [activeTab, setActiveTab] = useState<'browse' | 'requests'>('browse');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [openNowOnly, setOpenNowOnly] = useState(false);

  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [loadingBusinesses, setLoadingBusinesses] = useState(true);
  const [businessError, setBusinessError] = useState<string | null>(null);

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);

  const [selectedBusiness, setSelectedBusiness] = useState<Business | null>(null);
  const [nowTick, setNowTick] = useState(() => new Date());

  // Recalculate IST clock & Open/Closed badges every 60 seconds
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowTick(new Date());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const istClock = getCurrentIstTime(nowTick).formattedTime;

  const fetchBusinesses = useCallback(async () => {
    setLoadingBusinesses(true);
    setBusinessError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set('search', searchQuery.trim());
      if (selectedCategory !== 'All') params.set('category', selectedCategory);
      if (openNowOnly) params.set('openNow', 'true');
      const query = params.toString();
      const res = await apiRequest<{ businesses: Business[] }>(
        `/api/businesses${query ? `?${query}` : ''}`
      );
      setBusinesses(res.businesses);
    } catch (err) {
      setBusinessError(err instanceof Error ? err.message : 'Failed to load businesses.');
    } finally {
      setLoadingBusinesses(false);
    }
  }, [searchQuery, selectedCategory, openNowOnly]);

  const fetchCustomerBookings = useCallback(async () => {
    if (!user || user.role !== 'customer' || !token) {
      setBookings([]);
      return;
    }
    setLoadingBookings(true);
    setBookingError(null);
    try {
      const res = await apiRequest<{ bookings: Booking[] }>(
        `/api/bookings/customer/${user.id}`,
        { token }
      );
      setBookings(res.bookings);
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Failed to load your requests.');
    } finally {
      setLoadingBookings(false);
    }
  }, [user, token]);

  useEffect(() => {
    fetchBusinesses();
  }, [fetchBusinesses]);

  useEffect(() => {
    if (activeTab === 'requests') {
      fetchCustomerBookings();
    }
  }, [activeTab, fetchCustomerBookings]);

  function handleReviewUpdated(
    businessId: number,
    averageRating: number | null,
    reviewCount: number
  ) {
    setBusinesses((prev) =>
      prev.map((item) =>
        item.id === businessId
          ? { ...item, average_rating: averageRating, review_count: reviewCount }
          : item
      )
    );
    setSelectedBusiness((prev) =>
      prev && prev.id === businessId
        ? { ...prev, average_rating: averageRating, review_count: reviewCount }
        : prev
    );
  }

  function clearFilters() {
    setSearchQuery('');
    setSelectedCategory('All');
    setOpenNowOnly(false);
  }

  const hasActiveFilters = Boolean(
    searchQuery.trim() || selectedCategory !== 'All' || openNowOnly
  );

  function getStatusBadgeClasses(status: Booking['status']): string {
    if (status === 'Completed') {
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    }
    if (status === 'Accepted') {
      return 'bg-blue-50 text-blue-700 border-blue-200';
    }
    return 'bg-amber-50 text-amber-800 border-amber-200';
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
              onClick={() => setActiveTab('browse')}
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
              onClick={() => setActiveTab('requests')}
              className={`px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'requests'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              My Requests
            </button>
          </div>
        </div>
      </div>

      {/* TAB 1: Browse Local Businesses */}
      {activeTab === 'browse' && (
        <section className="space-y-6">
          {/* Prominent Responsive Search Bar & Filters */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <div className="md:col-span-5 relative">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search shop name, category, service, or area..."
                  aria-label="Search businesses"
                  className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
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
                  className={`w-full px-3.5 py-2.5 text-sm font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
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
                  disabled={!hasActiveFilters}
                  onClick={clearFilters}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-45 disabled:hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                  <span>Clear Filters</span>
                </button>
              </div>
            </div>
          </div>

          {/* Results Summary */}
          {!loadingBusinesses && !businessError && (
            <p className="text-xs text-slate-500 tabular-nums">
              Showing {businesses.length} local {businesses.length === 1 ? 'business' : 'businesses'}
              {openNowOnly ? ' open right now in IST' : ''}
            </p>
          )}

          {businessError && (
            <div
              role="alert"
              className="p-4 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg"
            >
              {businessError}
            </div>
          )}

          {loadingBusinesses ? (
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
          ) : businesses.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <p className="text-base font-semibold text-slate-900">No matching businesses found</p>
              <p className="text-sm text-slate-600">
                {openNowOnly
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
              {businesses.map((business) => {
                const isOpen = isBusinessOpenInIst(business.open_time, business.close_time, nowTick);
                const hoursLabel = formatOperatingHours(business.open_time, business.close_time);

                return (
                  <article
                    key={business.id}
                    className="bg-white border border-slate-200 rounded-xl shadow-sm hover:border-slate-300 transition-colors overflow-hidden flex flex-col justify-between"
                  >
                    <div>
                      {/* Shop Banner Image */}
                      <div className="relative h-44 bg-slate-100 border-b border-slate-100 overflow-hidden">
                        <img
                          src={business.shop_image || DEFAULT_SHOP_IMAGE}
                          alt={`${business.name} storefront`}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            if (!e.currentTarget.src.endsWith(DEFAULT_SHOP_IMAGE)) {
                              e.currentTarget.src = DEFAULT_SHOP_IMAGE;
                            }
                          }}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="p-5 space-y-2.5">
                        {/* Card Header: Title + Green/Red Open/Closed Badge */}
                        <div className="flex items-start justify-between gap-3">
                          <h2 className="text-base font-bold text-slate-900 leading-snug">
                            {business.name}
                          </h2>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold border whitespace-nowrap shrink-0 ${
                              isOpen
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-red-50 text-red-700 border-red-200'
                            }`}
                          >
                            {isOpen ? 'Open' : 'Closed'}
                          </span>
                        </div>

                        {/* Unboxed Metadata Line with Rating */}
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-slate-500">
                          <span>{business.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{business.area}</span>
                          {business.review_count > 0 && business.average_rating !== null && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-slate-800 font-semibold tabular-nums">
                                <Star
                                  className="w-3.5 h-3.5 fill-amber-400 text-amber-500"
                                  aria-hidden="true"
                                />
                                {business.average_rating.toFixed(1)} ({business.review_count})
                              </span>
                            </>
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
                          <img
                            src={business.owner_profile_image || DEFAULT_OWNER_AVATAR}
                            alt={business.owner_name || 'Business Owner'}
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              if (!e.currentTarget.src.endsWith(DEFAULT_OWNER_AVATAR)) {
                                e.currentTarget.src = DEFAULT_OWNER_AVATAR;
                              }
                            }}
                            className="w-7 h-7 rounded-full object-cover border border-slate-200 shrink-0"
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
                        View Details &amp; Book Slot
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: Customer's Submitted Requests */}
      {activeTab === 'requests' && (
        <section className="space-y-4">
          {!user || user.role !== 'customer' ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-slate-900">
                  Sign in as a Customer to view your requests
                </h2>
                <p className="text-sm text-slate-600">
                  Your submitted service bookings and their live approval statuses appear here.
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
          ) : loadingBookings ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
              Loading your requests...
            </div>
          ) : bookingError ? (
            <div
              role="alert"
              className="p-4 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg"
            >
              {bookingError}
            </div>
          ) : bookings.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <p className="text-base font-semibold text-slate-900">No service requests yet</p>
              <p className="text-sm text-slate-600">
                Browse local businesses and submit your first booking request.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('browse')}
                className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
              >
                Browse Services
              </button>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
              <div className="divide-y divide-slate-200">
                {bookings.map((booking) => (
                  <div
                    key={booking.id}
                    className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h3 className="text-base font-bold text-slate-900">
                          {booking.business_name}
                        </h3>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold border ${getStatusBadgeClasses(
                            booking.status
                          )}`}
                        >
                          {booking.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        {booking.business_category} <span aria-hidden="true">·</span>{' '}
                        {booking.business_area} <span aria-hidden="true">·</span> Preferred date:{' '}
                        <span className="text-slate-700 font-medium">{booking.preferred_date}</span>
                      </p>
                      <p className="text-sm text-slate-700 pt-1">{booking.message}</p>
                    </div>

                    <div className="text-xs text-slate-500 sm:text-right shrink-0 space-y-1">
                      {booking.business_phone && (
                        <p className="font-mono tabular-nums text-slate-700">
                          {booking.business_phone}
                        </p>
                      )}
                      <p className="tabular-nums">
                        Requested {new Date(booking.created_at).toLocaleDateString('en-IN')}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Business Details, Booking & Reviews Modal */}
      {selectedBusiness && (
        <BusinessDetailModal
          business={selectedBusiness}
          user={user}
          token={token}
          onClose={() => setSelectedBusiness(null)}
          onRequireCustomerAuth={() => {
            setSelectedBusiness(null);
            onRequireCustomerAuth();
          }}
          onBookingCreated={(newBooking) => {
            setBookings((prev) => [newBooking, ...prev]);
          }}
          onReviewAdded={(avg, count) =>
            handleReviewUpdated(selectedBusiness.id, avg, count)
          }
        />
      )}
    </main>
  );
}
