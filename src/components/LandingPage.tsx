import { useState } from 'react';
import { ArrowRight, Clock, Heart, MapPin, Search, Star, Store } from 'lucide-react';
import { idsMatch } from '../utils/shopStorage';
import { getCurrentIstTime, getShopStatusSummary } from '../utils/timeIst';
import type {
  AuthUser,
  BookingStatus,
  Business,
  Notification,
  ShopId,
} from '../types/marketplace';
import type { AppPage } from './Navbar';
import { OwnerAvatar } from './OwnerAvatar';
import { OwnerRequestNotifications } from './OwnerRequestNotifications';
import { SearchAutocomplete } from './SearchAutocomplete';
import { ShopImage } from './ShopImage';

interface LandingPageProps {
  shops: Business[];
  loadingShops: boolean;
  nowTick: Date;
  favoriteIds: ShopId[];
  user?: AuthUser | null;
  notifications?: Notification[];
  unreadCount?: number;
  updatingBookingId?: ShopId | null;
  onMarkNotificationRead?: (id: number) => void;
  onMarkAllNotificationsRead?: () => void;
  onUpdateBookingStatus?: (bookingId: ShopId, status: BookingStatus) => void;
  onToggleFavorite: (businessId: ShopId) => void;
  onNavigate: (page: AppPage) => void;
  onOpenAuthWithRole: (role: 'customer' | 'owner') => void;
  onSearchFromHome: (searchQuery: string, category?: string) => void;
  onOpenShopFromHome: (shopId: ShopId) => void;
}

const QUICK_CATEGORIES = [
  'Electrician',
  'Plumber',
  'Mechanic',
  'Grocery',
  'Bakery & Cafe',
  'Pharmacy',
  'Salon & Grooming',
  'Mobile & Computer Repair',
] as const;

/**
 * Clean, attractive Home Page arranged top-to-bottom:
 * 1. Hero Section with "Local Business Market Place", subtitle, live autocomplete search, and category chips
 * 2. All Local Shops & Services Grid (reads persisted shops from App state / localStorage with live IST status)
 * 3. Portal Cards (2-column section linking to Customer Portal and Business Owner Portal)
 */
export function LandingPage({
  shops,
  loadingShops,
  nowTick,
  favoriteIds,
  user = null,
  notifications = [],
  unreadCount = 0,
  updatingBookingId = null,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onUpdateBookingStatus,
  onToggleFavorite,
  onNavigate,
  onOpenAuthWithRole,
  onSearchFromHome,
  onOpenShopFromHome,
}: LandingPageProps) {
  const [heroSearch, setHeroSearch] = useState('');
  const istClock = getCurrentIstTime(nowTick).formattedTime;
  const isOwner = user?.role === 'owner';
  const ownedBusinessCount = isOwner
    ? shops.filter((s) => String(s.owner_id) === String(user.id)).length
    : 0;

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-14">
      {/* 1. HERO SECTION */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 shadow-sm">
        <div className="max-w-3xl mx-auto text-center space-y-6">
          <div className="space-y-3">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-blue-700">
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="tabular-nums">Live IST Status · {istClock}</span>
            </p>
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-[1.12] [text-wrap:balance]">
              Local Business <span className="text-[#4ADE80]">Market Place</span>
            </h1>
            <p className="text-base sm:text-lg text-slate-600">
              Find trusted local shops and services near you
            </p>
          </div>

          {/* Google/YouTube-Style Live Autocomplete Search Bar */}
          <div className="text-left">
            <SearchAutocomplete
              value={heroSearch}
              shops={shops}
              nowTick={nowTick}
              onChange={setHeroSearch}
              onSubmitSearch={(q) => onSearchFromHome(q)}
              onSelectCategory={(cat) => onSearchFromHome('', cat)}
              onSelectShop={(shopId) => onOpenShopFromHome(shopId)}
              showSearchButton
              placeholder="Search services, shops, or areas... (e.g. Electrician, Bakery, Pune)"
            />
          </div>

          {/* Quick-Click Category Chips */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {QUICK_CATEGORIES.map((category) => (
              <button
                key={category}
                type="button"
                onClick={() => onSearchFromHome('', category)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 border border-slate-200 hover:border-blue-200 rounded-lg transition-colors whitespace-nowrap"
              >
                {category}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* OWNER-ONLY: Unified All-Business Request Notifications on Home Page */}
      {isOwner && onMarkNotificationRead && onMarkAllNotificationsRead && onUpdateBookingStatus && (
        <OwnerRequestNotifications
          notifications={notifications}
          unreadCount={unreadCount}
          ownedBusinessCount={ownedBusinessCount}
          updatingBookingId={updatingBookingId}
          heading="All Business Request Notifications"
          compact
          onMarkRead={onMarkNotificationRead}
          onMarkAllRead={onMarkAllNotificationsRead}
          onUpdateStatus={onUpdateBookingStatus}
          onOpenOwnerPortal={() => onNavigate('owner')}
        />
      )}

      {/* 2. ALL LOCAL SHOPS & SERVICES GRID (15+ DIVERSE SHOPS) */}
      <section aria-labelledby="all-shops-heading" className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="space-y-1">
            <h2
              id="all-shops-heading"
              className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900"
            >
              All Local Shops &amp; Services
            </h2>
            <p className="text-sm text-slate-600">
              Browse all {shops.length || '15+'} neighborhood shops with live IST operating hours,
              owner profiles, and verified ratings.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('customer')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
          >
            <span>Open Full Filter View</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {loadingShops ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map((slot) => (
              <div
                key={slot}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden h-80 animate-pulse"
              >
                <div className="h-44 bg-slate-200" />
                <div className="p-5 space-y-3">
                  <div className="h-4 bg-slate-200 rounded w-3/4" />
                  <div className="h-3 bg-slate-200 rounded w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {shops.map((shop) => {
              const statusSummary = getShopStatusSummary(
                shop.open_time,
                shop.close_time,
                nowTick,
                shop.weekly_hours
              );
              const { isOpen } = statusSummary;
              const isFavorited = favoriteIds.some((favId) => idsMatch(favId, shop.id));

              return (
                <article
                  key={shop.id}
                  className="bg-white border border-slate-200 rounded-xl shadow-sm hover:border-blue-300 transition-colors overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    {/* Shop Picture + Favorite Heart Toggle */}
                    <div className="relative h-44 bg-slate-100 border-b border-slate-100 overflow-hidden">
                      <ShopImage
                        src={shop.shop_image}
                        category={shop.category}
                        alt={`${shop.name} storefront`}
                        className="w-full h-full object-cover"
                      />

                      <button
                        type="button"
                        onClick={() => onToggleFavorite(shop.id)}
                        aria-label={
                          isFavorited
                            ? `Remove ${shop.name} from favorites`
                            : `Save ${shop.name} to favorites`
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
                      {/* Title + Crisp Live IST OPEN NOW / CLOSED Badge & Today's Hours */}
                      <div className="space-y-1.5">
                        <h3 className="text-base font-bold text-slate-900 leading-snug">
                          {shop.name}
                        </h3>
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
                            {statusSummary.isClosedToday
                              ? statusSummary.statusDetail
                              : statusSummary.hoursLabel}
                          </span>
                        </div>
                      </div>

                      {/* Category Badge + Area + Star Rating */}
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold border border-blue-100">
                          {shop.category}
                        </span>
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                          <span>{shop.area}</span>
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-xs pt-0.5">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-800 tabular-nums">
                          <Star
                            className="w-3.5 h-3.5 fill-amber-400 text-amber-500"
                            aria-hidden="true"
                          />
                          {shop.average_rating !== null && shop.review_count > 0 ? (
                            <>
                              {shop.average_rating.toFixed(1)} ★{' '}
                              <span className="font-normal text-slate-500">
                                ({shop.review_count})
                              </span>
                            </>
                          ) : (
                            <span className="font-normal text-slate-500">No reviews yet</span>
                          )}
                        </span>
                        <span className="text-slate-400 text-[11px] font-medium">IST</span>
                      </div>
                    </div>
                  </div>

                  {/* Card Footer: Circular Owner Profile Picture + View & Book */}
                  <div className="px-5 pb-5 pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <OwnerAvatar
                        src={shop.owner_profile_image}
                        name={shop.owner_name || 'Local Owner'}
                        sizeClass="w-7 h-7"
                      />
                      <span className="text-xs font-medium text-slate-700 truncate">
                        {shop.owner_name || 'Local Owner'}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenShopFromHome(shop.id)}
                      className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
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

      {/* 3. PORTAL CARDS (2-COLUMN SECTION) */}
      <section aria-labelledby="portals-heading" className="border-t border-slate-200 pt-10 space-y-6">
        <div className="space-y-1">
          <h2 id="portals-heading" className="text-2xl font-bold tracking-tight text-slate-900">
            Dedicated Portals
          </h2>
          <p className="text-sm text-slate-600">
            Switch between browsing local services and managing your own business storefront.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm flex flex-col justify-between gap-6">
            <div className="space-y-2.5">
              <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
                <Search className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="text-xl font-bold text-slate-900">Customer Portal</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Browse, search &amp; book services. Filter by category, Open Now in IST, or saved
                favorites and track every request.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => onNavigate('customer')}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <span>Open Customer Portal</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onOpenAuthWithRole('customer')}
                className="text-sm font-medium text-slate-700 hover:text-blue-700 transition-colors whitespace-nowrap shrink-0"
              >
                Customer Sign Up
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm flex flex-col justify-between gap-6">
            <div className="space-y-2.5">
              <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-800 flex items-center justify-center">
                <Store className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="text-xl font-bold text-slate-900">Business Owner Portal</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Register your shop, manage hours &amp; accept requests. Upload storefront photos and
                notify customers automatically.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => onNavigate('owner')}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <span>Open Owner Portal</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onOpenAuthWithRole('owner')}
                className="text-sm font-medium text-slate-700 hover:text-blue-700 transition-colors whitespace-nowrap shrink-0"
              >
                Owner Sign Up
              </button>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
