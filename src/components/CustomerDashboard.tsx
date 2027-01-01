import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CalendarCheck2,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  History,
  LayoutDashboard,
  LogOut,
  Mail,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Save,
  Search,
  Star,
  Store,
  Trash2,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../utils/api';
import { formatRequestId } from '../utils/bookingStorage';
import { getShopById, idsMatch } from '../utils/shopStorage';
import { formatIstReceiptTimestamp, getCurrentIstTime } from '../utils/timeIst';
import {
  DEFAULT_CUSTOMER_AVATAR_URL,
  resolveUserAvatar,
  type AuthUser,
  type Booking,
  type BookingStatus,
  type Business,
  type Review,
  type ShopId,
} from '../types/marketplace';
import { CancelBookingModal } from './CancelBookingModal';
import { CustomerReviewModal } from './CustomerReviewModal';
import { OwnerAvatar } from './OwnerAvatar';
import { UserAvatar } from './UserAvatar';

export type CustomerDashboardSection =
  | 'overview'
  | 'requests'
  | 'history'
  | 'providers'
  | 'profile';

interface CustomerDashboardProps {
  user: AuthUser;
  token: string;
  shops: Business[];
  bookings: Booking[];
  customerReviews: Review[];
  loadingBookings: boolean;
  bookingError: string | null;
  nowTick: Date;
  initialSection?: CustomerDashboardSection;
  onBrowseServices: () => void;
  onBookAgain: (businessId: ShopId) => void;
  onBookingCancelled: (updatedBooking: Booking) => void;
  onReviewSubmitted: (
    review: Review,
    businessId: ShopId,
    averageRating: number | null,
    reviewCount: number
  ) => void;
  onProfileUpdated: (updatedUser: AuthUser) => void;
  onLogout: () => void;
}

type RequestFilter = 'All' | BookingStatus;

interface HiredProviderSummary {
  businessId: ShopId;
  businessName: string;
  ownerName: string;
  ownerAvatar: string;
  category: string;
  area: string;
  phone: string;
  timesHired: number;
  lastCompletedAt: string;
  customerAvgRating: number | null;
  customerReviewCount: number;
}

function getStatusBadgeClasses(status: BookingStatus): string {
  switch (status) {
    case 'Completed':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Accepted':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'Rejected':
      return 'bg-red-50 text-red-700 border-red-200';
    case 'Cancelled':
      return 'bg-slate-100 text-slate-600 border-slate-200';
    case 'Pending':
    default:
      return 'bg-amber-50 text-amber-800 border-amber-200';
  }
}

function buildWhatsAppUrl(phone: string, businessName?: string): string {
  const digits = phone.replace(/\D/g, '');
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  const text = encodeURIComponent(
    `Hello ${businessName || 'there'}, I am contacting you regarding my accepted service request on LOCORA.`
  );
  return `https://wa.me/${normalized}?text=${text}`;
}

function buildTelUrl(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

function formatCurrencyInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

const NAV_ITEMS: Array<{
  id: CustomerDashboardSection;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Overview', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'requests', label: 'Sent Requests', shortLabel: 'Requests', icon: ClipboardList },
  { id: 'history', label: 'Services Taken', shortLabel: 'History', icon: History },
  { id: 'providers', label: 'My Providers', shortLabel: 'Providers', icon: Users },
  { id: 'profile', label: 'My Profile', shortLabel: 'Profile', icon: UserCircle2 },
];

/**
 * Dedicated Customer Dashboard mirroring the Owner Portal theme with:
 * - Desktop left sidebar + mobile bottom navigation bar
 * - 5 sections: Overview, Sent Requests, Services Taken / History, My Service Providers, Profile & Settings
 * - Single source of truth: derives all lists & metrics from the unified bookings array
 */
export function CustomerDashboard({
  user,
  token,
  shops,
  bookings,
  customerReviews,
  loadingBookings,
  bookingError,
  nowTick,
  initialSection = 'overview',
  onBrowseServices,
  onBookAgain,
  onBookingCancelled,
  onReviewSubmitted,
  onProfileUpdated,
  onLogout,
}: CustomerDashboardProps) {
  const [section, setSection] = useState<CustomerDashboardSection>(initialSection);
  const [requestFilter, setRequestFilter] = useState<RequestFilter>('All');

  const [bookingToCancel, setBookingToCancel] = useState<Booking | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const [bookingToReview, setBookingToReview] = useState<Booking | null>(null);

  // Profile View / Edit state
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [profileName, setProfileName] = useState(user.name);
  const [profilePhone, setProfilePhone] = useState(user.phone || '');
  const [profileEmail, setProfileEmail] = useState(user.email);
  const [profileAddress, setProfileAddress] = useState(user.address || '');
  const [profileCity, setProfileCity] = useState(user.city || '');
  const [profileBio, setProfileBio] = useState(user.bio || '');
  const [profileAvatarFile, setProfileAvatarFile] = useState<File | null>(null);
  const [removeProfilePhoto, setRemoveProfilePhoto] = useState(false);
  const [profileAvatarPreview, setProfileAvatarPreview] = useState<string>(resolveUserAvatar(user));
  const [profileUploadError, setProfileUploadError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const isCustomCustomerPhoto =
    Boolean(user.profile_image) &&
    user.profile_image !== DEFAULT_CUSTOMER_AVATAR_URL &&
    user.profile_image !== '/src/assets/images/owner_avatar_default_1797527271024.jpg';

  function resetCustomerProfileForm() {
    setProfileName(user.name);
    setProfilePhone(user.phone || '');
    setProfileEmail(user.email);
    setProfileAddress(user.address || '');
    setProfileCity(user.city || '');
    setProfileBio(user.bio || '');
    if (profileAvatarPreview.startsWith('blob:')) {
      URL.revokeObjectURL(profileAvatarPreview);
    }
    setProfileAvatarFile(null);
    setRemoveProfilePhoto(false);
    setProfileAvatarPreview(resolveUserAvatar(user));
    setProfileUploadError(null);
  }

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    if (!isEditingProfile) {
      resetCustomerProfileForm();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, isEditingProfile]);

  useEffect(() => {
    return () => {
      if (profileAvatarPreview.startsWith('blob:')) {
        URL.revokeObjectURL(profileAvatarPreview);
      }
    };
  }, [profileAvatarPreview]);

  const istClock = getCurrentIstTime(nowTick).formattedTime;

  // Derived data from single bookings list (no duplicate tables/arrays)
  const sortedBookings = useMemo(
    () =>
      [...bookings].sort(
        (a, b) =>
          new Date(b.updated_at || b.created_at).getTime() -
          new Date(a.updated_at || a.created_at).getTime()
      ),
    [bookings]
  );

  const completedBookings = useMemo(
    () =>
      bookings
        .filter((b) => b.status === 'Completed')
        .sort(
          (a, b) =>
            new Date(b.completed_at || b.updated_at || b.created_at).getTime() -
            new Date(a.completed_at || a.updated_at || a.created_at).getTime()
        ),
    [bookings]
  );

  const reviewedBusinessIds = useMemo(() => {
    const map = new Map<string, Review[]>();
    for (const rev of customerReviews) {
      const key = String(rev.business_id);
      const list = map.get(key) ?? [];
      list.push(rev);
      map.set(key, list);
    }
    return map;
  }, [customerReviews]);

  // Unique Service Providers ("From Whom") grouped from Completed bookings joined with live shop data
  const hiredProviders = useMemo<HiredProviderSummary[]>(() => {
    const grouped = new Map<string, HiredProviderSummary>();
    for (const bk of completedBookings) {
      const key = String(bk.business_id);
      const liveShop = getShopById(bk.business_id, shops);
      const reviewsForShop = reviewedBusinessIds.get(key) ?? [];
      const avgRating =
        reviewsForShop.length > 0
          ? Number(
              (
                reviewsForShop.reduce((sum, r) => sum + r.rating, 0) /
                reviewsForShop.length
              ).toFixed(1)
            )
          : null;

      const existing = grouped.get(key);
      const completedDate = bk.completed_at || bk.updated_at || bk.created_at;
      if (existing) {
        existing.timesHired += 1;
        if (new Date(completedDate).getTime() > new Date(existing.lastCompletedAt).getTime()) {
          existing.lastCompletedAt = completedDate;
        }
      } else {
        grouped.set(key, {
          businessId: bk.business_id,
          businessName: liveShop?.name || bk.business_name || 'Local Service Provider',
          ownerName: liveShop?.owner_name || bk.business_owner_name || 'Local Owner',
          ownerAvatar:
            liveShop?.owner_profile_image || bk.business_owner_profile_image || '',
          category: liveShop?.category || bk.business_category || 'Service',
          area: liveShop?.area || bk.business_area || 'Local Area',
          phone: liveShop?.phone || bk.business_phone || bk.phone,
          timesHired: 1,
          lastCompletedAt: completedDate,
          customerAvgRating: avgRating,
          customerReviewCount: reviewsForShop.length,
        });
      }
    }
    return Array.from(grouped.values()).sort(
      (a, b) =>
        new Date(b.lastCompletedAt).getTime() - new Date(a.lastCompletedAt).getTime()
    );
  }, [completedBookings, shops, reviewedBusinessIds]);

  const activeRequestCount = useMemo(
    () => bookings.filter((b) => b.status === 'Pending' || b.status === 'Accepted').length,
    [bookings]
  );

  const pendingReviewsCount = useMemo(
    () => hiredProviders.filter((p) => p.customerReviewCount === 0).length,
    [hiredProviders]
  );

  const filteredRequests = useMemo(() => {
    const base = [...bookings].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    if (requestFilter === 'All') return base;
    return base.filter((b) => b.status === requestFilter);
  }, [bookings, requestFilter]);

  async function handleConfirmCancel() {
    if (!bookingToCancel) return;
    setCancelling(true);
    setCancelError(null);
    try {
      const res = await apiRequest<{ booking: Booking }>(
        `/api/bookings/${encodeURIComponent(String(bookingToCancel.id))}/cancel`,
        {
          method: 'PATCH',
          token,
        }
      );
      onBookingCancelled(res.booking);
      setBookingToCancel(null);
    } catch (err) {
      setCancelError(
        err instanceof Error ? err.message : 'Unable to cancel this request right now.'
      );
    } finally {
      setCancelling(false);
    }
  }

  function handleCustomerAvatarChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setProfileUploadError(null);
    setProfileFeedback(null);
    if (!file) return;

    const allowed = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
    if (!allowed.has(file.type)) {
      setProfileUploadError('Invalid format. Please choose a JPG, JPEG, PNG, or WebP image.');
      event.target.value = '';
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
      setProfileUploadError(`Image is too large (${sizeMb} MB). Maximum allowed size is 2 MB.`);
      event.target.value = '';
      return;
    }

    if (profileAvatarPreview.startsWith('blob:')) {
      URL.revokeObjectURL(profileAvatarPreview);
    }
    setProfileAvatarFile(file);
    setRemoveProfilePhoto(false);
    setProfileAvatarPreview(URL.createObjectURL(file));
  }

  function handleCustomerRemovePhoto() {
    if (profileAvatarPreview.startsWith('blob:')) {
      URL.revokeObjectURL(profileAvatarPreview);
    }
    setProfileAvatarFile(null);
    setRemoveProfilePhoto(true);
    setProfileUploadError(null);
    setProfileAvatarPreview(DEFAULT_CUSTOMER_AVATAR_URL);
  }

  async function handleSaveProfile(event: FormEvent) {
    event.preventDefault();
    if (!profileName.trim()) {
      setProfileFeedback({ kind: 'error', text: 'Full name is required.' });
      return;
    }
    if (
      !profileEmail.trim() ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(profileEmail.trim().toLowerCase())
    ) {
      setProfileFeedback({ kind: 'error', text: 'Please enter a valid email address.' });
      return;
    }

    setSavingProfile(true);
    setProfileFeedback(null);
    setProfileUploadError(null);
    try {
      const formData = new FormData();
      formData.append('name', profileName.trim());
      formData.append('email', profileEmail.trim().toLowerCase());
      formData.append('phone', profilePhone.trim());
      formData.append('address', profileAddress.trim());
      formData.append('city', profileCity.trim());
      formData.append('bio', profileBio.trim());
      if (profileAvatarFile) {
        formData.append('profile_image', profileAvatarFile);
      } else if (removeProfilePhoto) {
        formData.append('remove_photo', 'true');
      }

      const res = await apiRequest<{ user: AuthUser; message?: string }>('/api/auth/profile', {
        method: 'PUT',
        token,
        body: formData,
      });
      setProfileAvatarFile(null);
      setRemoveProfilePhoto(false);
      setProfileAvatarPreview(resolveUserAvatar(res.user));
      setIsEditingProfile(false);
      onProfileUpdated(res.user);
      setProfileFeedback({
        kind: 'success',
        text: res.message || 'Profile updated successfully.',
      });
    } catch (err) {
      setProfileFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not update your profile.',
      });
    } finally {
      setSavingProfile(false);
    }
  }

  const filterOptions: Array<{ key: RequestFilter; count: number }> = [
    { key: 'All', count: bookings.length },
    { key: 'Pending', count: bookings.filter((b) => b.status === 'Pending').length },
    { key: 'Accepted', count: bookings.filter((b) => b.status === 'Accepted').length },
    { key: 'Rejected', count: bookings.filter((b) => b.status === 'Rejected').length },
    { key: 'Cancelled', count: bookings.filter((b) => b.status === 'Cancelled').length },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24 lg:pb-10">
      {/* Prominent Welcome Header Banner */}
      <header className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5 sm:p-7 mb-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-center gap-4 sm:gap-5 min-w-0">
            <UserAvatar
              user={user}
              sizeClass="w-16 h-16 sm:w-20 sm:h-20 border-2 border-slate-200 shadow-sm"
            />

            <div className="space-y-1 min-w-0">
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-slate-900 leading-tight break-words">
                Welcome back, {user.name}
              </h1>
              <p className="text-sm sm:text-base text-slate-600 truncate">
                {user.email} <span aria-hidden="true">·</span> Manage your service requests and bookings
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-mono tabular-nums text-slate-600">
              <Clock className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              <span>{istClock}</span>
            </span>
            <button
              type="button"
              onClick={onBrowseServices}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg shadow-sm transition-colors whitespace-nowrap"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
              <span>Book a New Service</span>
            </button>
          </div>
        </div>
      </header>

      {/* Desktop Sidebar + Main Content */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Desktop Sidebar */}
        <aside
          aria-label="Customer dashboard navigation"
          className="hidden lg:flex lg:col-span-3 flex-col bg-white border border-slate-200 rounded-xl shadow-sm p-3 sticky top-20 space-y-1"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors text-left ${
                  active
                    ? 'bg-blue-50 text-blue-800 font-semibold border border-blue-100'
                    : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900 border border-transparent'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="pt-2 mt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onLogout}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium text-red-700 hover:bg-red-50 transition-colors text-left"
            >
              <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Logout</span>
            </button>
          </div>
        </aside>

        {/* Main Panel */}
        <div className="lg:col-span-9 space-y-6">
          {(bookingError || cancelError) && (
            <div
              role="alert"
              className="p-4 text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl"
            >
              {cancelError || bookingError}
            </div>
          )}

          {loadingBookings && bookings.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-600">
              Loading your dashboard...
            </div>
          ) : null}

          {/* 1. OVERVIEW */}
          {section === 'overview' && (
            <section className="space-y-6">
              {/* 4-Column Summary Strip mirroring Owner Portal */}
              <div className="grid grid-cols-2 md:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y md:divide-y-0 md:divide-x divide-slate-200 shadow-sm overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    setRequestFilter('Pending');
                    setSection('requests');
                  }}
                  className="p-5 text-left hover:bg-slate-50 transition-colors space-y-1"
                >
                  <p className="text-xs font-medium text-slate-500">Active Requests</p>
                  <p className="text-2xl font-bold text-blue-700 tabular-nums">
                    {activeRequestCount}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setSection('history')}
                  className="p-5 text-left hover:bg-slate-50 transition-colors space-y-1"
                >
                  <p className="text-xs font-medium text-slate-500">Completed Services</p>
                  <p className="text-2xl font-bold text-emerald-700 tabular-nums">
                    {completedBookings.length}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setSection('providers')}
                  className="p-5 text-left hover:bg-slate-50 transition-colors space-y-1"
                >
                  <p className="text-xs font-medium text-slate-500">Unique Providers Hired</p>
                  <p className="text-2xl font-bold text-slate-900 tabular-nums">
                    {hiredProviders.length}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setSection('history')}
                  className="p-5 text-left hover:bg-slate-50 transition-colors space-y-1"
                >
                  <p className="text-xs font-medium text-slate-500">Pending Reviews</p>
                  <p className="text-2xl font-bold text-amber-700 tabular-nums">
                    {pendingReviewsCount}
                  </p>
                </button>
              </div>

              {/* Recent Activity Feed */}
              <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">Recent Activity</h2>
                    <p className="text-xs text-slate-500">Latest status updates on your bookings</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSection('requests')}
                    className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap"
                  >
                    View all requests
                  </button>
                </div>

                {sortedBookings.length === 0 ? (
                  <div className="p-10 text-center space-y-3">
                    <CalendarCheck2 className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
                    <p className="text-sm font-semibold text-slate-900">
                      You haven&apos;t booked any services yet
                    </p>
                    <p className="text-xs text-slate-600 max-w-sm mx-auto">
                      Discover trusted local electricians, plumbers, mechanics, and more near you.
                    </p>
                    <button
                      type="button"
                      onClick={onBrowseServices}
                      className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                    >
                      Browse Providers
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {sortedBookings.slice(0, 6).map((bk) => (
                      <div
                        key={bk.id}
                        className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-900 truncate">
                              {bk.business_name}
                            </span>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${getStatusBadgeClasses(
                                bk.status
                              )}`}
                            >
                              {bk.status}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 line-clamp-1">{bk.message}</p>
                        </div>
                        <div className="text-xs text-slate-500 sm:text-right shrink-0 tabular-nums">
                          <p>{formatRequestId(bk.id)}</p>
                          <p>{formatIstReceiptTimestamp(bk.updated_at || bk.created_at)}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* 2. SENT REQUESTS */}
          {section === 'requests' && (
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="text-lg font-bold text-slate-900">My Service Requests</h2>
                <div className="flex flex-wrap items-center gap-1.5">
                  {filterOptions.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setRequestFilter(opt.key)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                        requestFilter === opt.key
                          ? 'bg-blue-700 text-white border-blue-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {opt.key} <span className="opacity-80 tabular-nums">({opt.count})</span>
                    </button>
                  ))}
                </div>
              </div>

              {filteredRequests.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                  <p className="text-sm font-semibold text-slate-900">
                    {bookings.length === 0
                      ? "You haven't booked any services yet"
                      : `No ${requestFilter.toLowerCase()} requests`}
                  </p>
                  <p className="text-xs text-slate-600">
                    {bookings.length === 0
                      ? 'Browse local providers and send your first service request.'
                      : 'Try choosing another status filter to view your other bookings.'}
                  </p>
                  {bookings.length === 0 ? (
                    <button
                      type="button"
                      onClick={onBrowseServices}
                      className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                    >
                      Browse Providers
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setRequestFilter('All')}
                      className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                    >
                      Show All Requests
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredRequests.map((bk) => (
                    <article
                      key={bk.id}
                      className="bg-white border border-slate-200 rounded-xl shadow-sm p-5 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[11px] font-semibold border border-blue-100">
                              {bk.business_category || 'Service'}
                            </span>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${getStatusBadgeClasses(
                                bk.status
                              )}`}
                            >
                              {bk.status}
                            </span>
                            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                              {formatRequestId(bk.id)}
                            </span>
                          </div>
                          <h3 className="text-base font-bold text-slate-900">
                            {bk.business_name}
                          </h3>
                          <p className="text-xs text-slate-500">
                            Requested slot:{' '}
                            <span className="font-medium text-slate-700">{bk.preferred_date}</span>
                            {bk.business_area && (
                              <>
                                {' '}
                                <span aria-hidden="true">·</span> {bk.business_area}
                              </>
                            )}
                          </p>
                        </div>

                        <div className="text-xs text-slate-500 sm:text-right shrink-0 tabular-nums">
                          Sent {new Date(bk.created_at).toLocaleDateString('en-IN')}
                        </div>
                      </div>

                      <p className="text-sm text-slate-700 leading-relaxed">{bk.message}</p>

                      {/* Owner Response / Status Update */}
                      <div
                        className={`text-xs rounded-lg px-3.5 py-2 border ${
                          bk.status === 'Completed'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : bk.status === 'Accepted'
                              ? 'bg-blue-50 border-blue-200 text-blue-800'
                              : bk.status === 'Rejected'
                                ? 'bg-red-50 border-red-200 text-red-800'
                                : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        <span className="font-semibold">
                          {bk.status === 'Accepted'
                            ? `Your request has been accepted by ${bk.business_name}.`
                            : bk.status === 'Rejected'
                              ? `Your request has been rejected by ${bk.business_name}.`
                              : bk.status === 'Completed'
                                ? `Your service request from ${bk.business_name} has been completed.`
                                : bk.status === 'Cancelled'
                                  ? 'You cancelled this request.'
                                  : 'Waiting for the shop owner to accept or reject your request.'}
                        </span>
                        {(bk.status === 'Accepted' && bk.accepted_at) ||
                        (bk.status === 'Rejected' && bk.rejected_at) ||
                        (bk.status === 'Completed' && bk.completed_at) ? (
                          <span className="ml-1.5 opacity-80 tabular-nums">
                            ·{' '}
                            {formatIstReceiptTimestamp(
                              bk.status === 'Completed'
                                ? bk.completed_at!
                                : bk.status === 'Accepted'
                                  ? bk.accepted_at!
                                  : bk.rejected_at!
                            )}
                          </span>
                        ) : null}
                      </div>

                      {/* Action Buttons: Cancel (Pending only) | Contact Provider (Accepted only) */}
                      {(bk.status === 'Pending' || bk.status === 'Accepted') && (
                        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
                          {bk.status === 'Pending' && (
                            <button
                              type="button"
                              onClick={() => {
                                setCancelError(null);
                                setBookingToCancel(bk);
                              }}
                              className="px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors"
                            >
                              Cancel Request
                            </button>
                          )}

                          {bk.status === 'Accepted' && bk.business_phone && (
                            <>
                              <a
                                href={buildTelUrl(bk.business_phone)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                              >
                                <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Call Provider</span>
                              </a>
                              <a
                                href={buildWhatsAppUrl(bk.business_phone, bk.business_name)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
                              >
                                <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>WhatsApp</span>
                              </a>
                            </>
                          )}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* 3. SERVICES TAKEN / HISTORY */}
          {section === 'history' && (
            <section className="space-y-4">
              <div className="space-y-0.5">
                <h2 className="text-lg font-bold text-slate-900">Services Taken &amp; History</h2>
                <p className="text-xs text-slate-600">
                  Completed bookings in reverse chronological order. Rate any service to help local
                  neighbors.
                </p>
              </div>

              {completedBookings.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                  <History className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
                  <p className="text-sm font-semibold text-slate-900">No completed services yet</p>
                  <p className="text-xs text-slate-600">
                    Once a provider marks your request as completed, it will appear here with a
                    review button.
                  </p>
                  <button
                    type="button"
                    onClick={onBrowseServices}
                    className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                  >
                    Browse Providers
                  </button>
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl shadow-sm divide-y divide-slate-200">
                  {completedBookings.map((bk) => {
                    const existingReviews = reviewedBusinessIds.get(String(bk.business_id)) ?? [];
                    const latestReview = existingReviews[0];
                    return (
                      <div
                        key={bk.id}
                        className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-bold text-slate-900">
                              {bk.business_name}
                            </h3>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${getStatusBadgeClasses(
                                bk.status
                              )}`}
                            >
                              {bk.status}
                            </span>
                            {typeof bk.amount_paid === 'number' && bk.amount_paid >= 0 && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-800 tabular-nums">
                                Paid {formatCurrencyInr(bk.amount_paid)}
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-slate-700">{bk.message}</p>
                          <p className="text-xs text-slate-500 tabular-nums">
                            {bk.business_category || 'Service'} <span aria-hidden="true">·</span>{' '}
                            Completed on{' '}
                            {formatIstReceiptTimestamp(
                              bk.completed_at || bk.updated_at || bk.created_at
                            )}
                          </p>
                          {latestReview && (
                            <p className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 pt-0.5">
                              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                              You rated {latestReview.rating}/5
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setBookingToReview(bk)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
                          >
                            <Star className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{latestReview ? 'Write Another Review' : 'Rate & Review'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* 4. MY SERVICE PROVIDERS ("From Whom") */}
          {section === 'providers' && (
            <section className="space-y-4">
              <div className="space-y-0.5">
                <h2 className="text-lg font-bold text-slate-900">
                  My Service Providers (&ldquo;From Whom&rdquo;)
                </h2>
                <p className="text-xs text-slate-600">
                  Unique local providers derived from your completed services.
                </p>
              </div>

              {hiredProviders.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                  <Store className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
                  <p className="text-sm font-semibold text-slate-900">No providers hired yet</p>
                  <p className="text-xs text-slate-600">
                    After completing a booking with any business, they&apos;ll appear here for quick
                    re-booking.
                  </p>
                  <button
                    type="button"
                    onClick={onBrowseServices}
                    className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                  >
                    Browse Providers
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {hiredProviders.map((provider) => (
                    <article
                      key={String(provider.businessId)}
                      className="bg-white border border-slate-200 rounded-xl shadow-sm p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center gap-3">
                          <OwnerAvatar
                            src={provider.ownerAvatar}
                            name={provider.ownerName}
                            sizeClass="w-11 h-11"
                          />
                          <div className="min-w-0">
                            <h3 className="text-base font-bold text-slate-900 truncate">
                              {provider.businessName}
                            </h3>
                            <p className="text-xs text-slate-500 truncate">
                              Owner: {provider.ownerName} · {provider.category}
                            </p>
                          </div>
                        </div>

                        <div className="space-y-1.5 text-xs text-slate-600">
                          <p className="inline-flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{provider.area}</span>
                          </p>
                          <p className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                            <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{provider.phone}</span>
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                          <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-slate-100 text-slate-800 font-semibold tabular-nums">
                            Hired {provider.timesHired}{' '}
                            {provider.timesHired === 1 ? 'time' : 'times'}
                          </span>
                          {provider.customerAvgRating !== null ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-semibold tabular-nums">
                              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                              Your avg: {provider.customerAvgRating.toFixed(1)}
                            </span>
                          ) : (
                            <span className="text-slate-400">Not rated by you yet</span>
                          )}
                        </div>
                      </div>

                      <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onBookAgain(provider.businessId)}
                          className="flex-1 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
                        >
                          Book Again
                        </button>
                        <a
                          href={buildWhatsAppUrl(provider.phone, provider.businessName)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap"
                        >
                          <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>WhatsApp</span>
                        </a>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* 5. MY PROFILE */}
          {section === 'profile' && (
            <section className="bg-white border border-slate-200 rounded-xl shadow-sm p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">My Profile</h2>
                  <p className="text-sm text-slate-600">
                    View and update your profile picture and personal contact details.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!isEditingProfile && (
                    <button
                      type="button"
                      onClick={() => {
                        setProfileFeedback(null);
                        setIsEditingProfile(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg shadow-sm transition-colors"
                    >
                      <Pencil className="w-4 h-4" aria-hidden="true" />
                      <span>Edit Profile</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onLogout}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Logout</span>
                  </button>
                </div>
              </div>

              {profileFeedback && (
                <div
                  role={profileFeedback.kind === 'error' ? 'alert' : 'status'}
                  className={`flex items-center gap-2.5 p-3.5 text-sm rounded-lg border ${
                    profileFeedback.kind === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-red-50 text-red-800 border-red-200'
                  }`}
                >
                  {profileFeedback.kind === 'success' && (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                  )}
                  <span>{profileFeedback.text}</span>
                </div>
              )}

              {!isEditingProfile ? (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-5 p-5 bg-slate-50 border border-slate-200 rounded-xl">
                    <UserAvatar
                      user={user}
                      sizeClass="w-24 h-24 border-2 border-white shadow-sm"
                    />
                    <div className="space-y-1 min-w-0">
                      <h3 className="text-xl font-bold text-slate-900 truncate">{user.name}</h3>
                      <p className="text-sm text-blue-700 font-semibold">Customer Account</p>
                      <p className="text-xs text-slate-500">
                        {isCustomCustomerPhoto
                          ? 'Custom profile photo uploaded'
                          : 'Using default customer avatar'}
                      </p>
                    </div>
                  </div>

                  <dl className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                    <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-1">
                      <dt className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                        Email Address
                      </dt>
                      <dd className="font-semibold text-slate-900 break-words">{user.email}</dd>
                    </div>
                    <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-1">
                      <dt className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                        Mobile Number
                      </dt>
                      <dd className="font-semibold text-slate-900">
                        {user.phone || 'Not added yet'}
                      </dd>
                    </div>
                    <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-1">
                      <dt className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                        Address
                      </dt>
                      <dd className="font-semibold text-slate-900">
                        {user.address || 'Not added yet'}
                      </dd>
                    </div>
                    <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-1">
                      <dt className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                        City
                      </dt>
                      <dd className="font-semibold text-slate-900">
                        {user.city || 'Not added yet'}
                      </dd>
                    </div>
                    <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-1 md:col-span-2">
                      <dt className="text-xs font-medium text-slate-500">About / Personal Note</dt>
                      <dd className="text-slate-700 leading-relaxed">
                        {user.bio || 'No personal note added yet.'}
                      </dd>
                    </div>
                  </dl>
                </div>
              ) : (
                <form onSubmit={handleSaveProfile} className="space-y-6">
                  {/* Profile Picture Upload / Change / Remove */}
                  <div className="p-5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center gap-5">
                    <UserAvatar
                      src={profileAvatarPreview}
                      name={profileName || user.name}
                      role="customer"
                      sizeClass="w-24 h-24 border-2 border-white shadow-sm"
                    />
                    <div className="space-y-2 flex-1">
                      <h3 className="text-sm font-semibold text-slate-900">Profile Photo</h3>
                      <p className="text-xs text-slate-600">
                        Upload a JPG, JPEG, PNG, or WebP image (max 2 MB). Removing your photo
                        restores the default customer avatar.
                      </p>
                      <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                        <label
                          htmlFor="cust-profile-photo-input"
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg cursor-pointer transition-colors"
                        >
                          <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {profileAvatarFile || (isCustomCustomerPhoto && !removeProfilePhoto)
                              ? 'Change Photo'
                              : 'Upload Photo'}
                          </span>
                        </label>
                        <input
                          id="cust-profile-photo-input"
                          type="file"
                          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                          onChange={handleCustomerAvatarChange}
                          className="sr-only"
                        />
                        {(Boolean(profileAvatarFile) ||
                          (isCustomCustomerPhoto && !removeProfilePhoto)) && (
                          <button
                            type="button"
                            onClick={handleCustomerRemovePhoto}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Remove Photo</span>
                          </button>
                        )}
                        {profileAvatarFile && (
                          <span className="text-xs text-emerald-700 font-medium">
                            Selected: {profileAvatarFile.name} (
                            {(profileAvatarFile.size / 1024).toFixed(0)} KB)
                          </span>
                        )}
                      </div>
                      {profileUploadError && (
                        <p role="alert" className="text-xs font-medium text-red-700">
                          {profileUploadError}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label htmlFor="prof-name" className="block text-sm font-medium text-slate-700">
                        Full Name
                      </label>
                      <input
                        id="prof-name"
                        type="text"
                        required
                        maxLength={100}
                        value={profileName}
                        onChange={(e) => setProfileName(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="prof-email" className="block text-sm font-medium text-slate-700">
                        Email Address
                      </label>
                      <input
                        id="prof-email"
                        type="email"
                        required
                        value={profileEmail}
                        onChange={(e) => setProfileEmail(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="prof-phone" className="block text-sm font-medium text-slate-700">
                        Mobile Number
                      </label>
                      <input
                        id="prof-phone"
                        type="tel"
                        maxLength={30}
                        value={profilePhone}
                        onChange={(e) => setProfilePhone(e.target.value)}
                        placeholder="+91 98XXX XXXXX"
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="prof-city" className="block text-sm font-medium text-slate-700">
                        City
                      </label>
                      <input
                        id="prof-city"
                        type="text"
                        maxLength={100}
                        value={profileCity}
                        onChange={(e) => setProfileCity(e.target.value)}
                        placeholder="e.g. Bengaluru"
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="prof-address" className="block text-sm font-medium text-slate-700">
                      Address
                    </label>
                    <textarea
                      id="prof-address"
                      rows={2}
                      maxLength={250}
                      value={profileAddress}
                      onChange={(e) => setProfileAddress(e.target.value)}
                      placeholder="House/Flat No., Street, Locality"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="prof-bio" className="block text-sm font-medium text-slate-700">
                      About / Personal Note <span className="font-normal text-slate-400">(Optional)</span>
                    </label>
                    <textarea
                      id="prof-bio"
                      rows={2}
                      maxLength={400}
                      value={profileBio}
                      onChange={(e) => setProfileBio(e.target.value)}
                      placeholder="Preferred visit timings or landmarks for service providers..."
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div className="pt-3 flex flex-wrap items-center justify-end gap-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        resetCustomerProfileForm();
                        setIsEditingProfile(false);
                        setProfileFeedback(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                      <span>Cancel</span>
                    </button>
                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg shadow-sm transition-colors"
                    >
                      <Save className="w-4 h-4" aria-hidden="true" />
                      <span>{savingProfile ? 'Saving Changes...' : 'Save Changes'}</span>
                    </button>
                  </div>
                </form>
              )}
            </section>
          )}
        </div>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Customer dashboard mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-slate-200 px-2 py-1.5 grid grid-cols-5 gap-1 shadow-[0_-4px_12px_rgba(15,23,42,0.06)]"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg text-[10px] font-semibold transition-colors ${
                active ? 'text-blue-700 bg-blue-50' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              <span className="truncate">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Cancel Booking Confirmation Dialog */}
      {bookingToCancel && (
        <CancelBookingModal
          booking={bookingToCancel}
          cancelling={cancelling}
          onConfirm={handleConfirmCancel}
          onClose={() => setBookingToCancel(null)}
        />
      )}

      {/* Rate & Review Modal */}
      {bookingToReview && (
        <CustomerReviewModal
          booking={bookingToReview}
          token={token}
          onClose={() => setBookingToReview(null)}
          onSubmitted={(review, bizId, avg, count) => {
            onReviewSubmitted(review, bizId, avg, count);
            setBookingToReview(null);
          }}
        />
      )}
    </div>
  );
}

// Re-export helper for external badge consistency
export function isCustomerReviewForShop(review: Review, businessId: ShopId): boolean {
  return idsMatch(review.business_id, businessId);
}
