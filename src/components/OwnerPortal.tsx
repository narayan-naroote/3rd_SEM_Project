import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Clock, ImagePlus, Loader2, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { ApiError, apiRequest, apiRequestWithProgress } from '../utils/api';
import { pickFallbackShopImage } from '../data/mediaCatalog';
import {
  loadBookingsFromStorage,
  mergeBookings,
  updateBookingStatusInStorage,
} from '../utils/bookingStorage';
import {
  compressImageToFile,
  getShopById,
  idsMatch,
} from '../utils/shopStorage';
import {
  DAY_LABELS,
  DAY_ORDER_MON_FIRST,
  getCurrentIstTime,
  getShopLiveStatus,
  getShopStatusSummary,
} from '../utils/timeIst';
import {
  BUSINESS_CATEGORIES,
  resolveUserAvatar,
  type AuthUser,
  type Booking,
  type BookingStatus,
  type Business,
  type DayOfWeekKey,
  type EmailDeliveryResult,
  type Notification,
  type ShopId,
  type WeeklyHours,
} from '../types/marketplace';
import { OwnerAvatar } from './OwnerAvatar';
import { OwnerProfileSettings } from './OwnerProfileSettings';
import { OwnerRequestNotifications } from './OwnerRequestNotifications';
import { ShopImage } from './ShopImage';
import { UserAvatar } from './UserAvatar';

interface OwnerPortalProps {
  user: AuthUser | null;
  token: string | null;
  allShops: Business[];
  nowTick: Date;
  liveBookingEvent?: { seq: number; booking: Booking } | null;
  notifications?: Notification[];
  unreadCount?: number;
  updatingBookingId?: ShopId | null;
  onMarkNotificationRead?: (id: number) => void;
  onMarkAllNotificationsRead?: () => void;
  onUpdateBookingStatus?: (bookingId: ShopId, status: BookingStatus) => void;
  onShopCreated: (shop: Business) => void;
  onShopUpdated: (shop: Business) => void;
  onShopDeleted: (shopId: ShopId) => void;
  onUserUpdated?: (user: AuthUser) => void;
  initialTab?: 'dashboard' | 'profile';
  tabRequestSeq?: number;
  onRequireOwnerAuth: () => void;
  onStatusUpdated?: (
    status: BookingStatus,
    customerName: string,
    emailStatus?: EmailDeliveryResult
  ) => void;
}

interface BusinessFormState {
  name: string;
  category: string;
  area: string;
  phone: string;
  description: string;
  open_time: string;
  close_time: string;
}

function buildUniformWeeklyHours(open: string, close: string): WeeklyHours {
  const result: WeeklyHours = {};
  for (const day of DAY_ORDER_MON_FIRST) {
    result[day] = { open, close, closed: false };
  }
  return result;
}

const MAX_SHOP_IMAGE_BYTES = 2 * 1024 * 1024;
const ALLOWED_SHOP_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const INITIAL_FORM_STATE: BusinessFormState = {
  name: '',
  category: BUSINESS_CATEGORIES[0],
  area: '',
  phone: '',
  description: '',
  open_time: '09:30',
  close_time: '18:00',
};

/**
 * Business Owner Portal:
 * - Register/Add Shop and Edit Shop forms with Shop Picture upload + live preview (owner avatar comes from My Profile)
 * - Update operating hours (open_time / close_time) anytime with live IST Open/Closed calculation
 * - Delete listings and accept/complete incoming customer booking requests
 */
export function OwnerPortal({
  user,
  token,
  allShops,
  nowTick,
  liveBookingEvent,
  notifications,
  unreadCount = 0,
  updatingBookingId: externalUpdatingBookingId,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onUpdateBookingStatus,
  onShopCreated,
  onShopUpdated,
  onShopDeleted,
  onUserUpdated,
  initialTab = 'dashboard',
  tabRequestSeq = 0,
  onRequireOwnerAuth,
  onStatusUpdated,
}: OwnerPortalProps) {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'profile'>(initialTab);
  const [bookings, setBookings] = useState<Booking[]>([]);

  useEffect(() => {
    if (tabRequestSeq > 0) {
      setActiveTab(initialTab);
    }
  }, [initialTab, tabRequestSeq]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingBusinessId, setEditingBusinessId] = useState<ShopId | null>(null);
  const [formState, setFormState] = useState<BusinessFormState>(INITIAL_FORM_STATE);
  const [useCustomWeeklyHours, setUseCustomWeeklyHours] = useState(false);
  const [weeklyHoursState, setWeeklyHoursState] = useState<WeeklyHours>(() =>
    buildUniformWeeklyHours(INITIAL_FORM_STATE.open_time, INITIAL_FORM_STATE.close_time)
  );

  // Shop image upload & preview state (owner profile photo always comes from the owner's account)
  const [shopImageFile, setShopImageFile] = useState<File | null>(null);
  const [shopImageInfo, setShopImageInfo] = useState<string | null>(null);
  const [shopImageError, setShopImageError] = useState<string | null>(null);
  const [optimizingImage, setOptimizingImage] = useState(false);
  const [shopImagePreview, setShopImagePreview] = useState<string>(() =>
    pickFallbackShopImage(INITIAL_FORM_STATE.category, allShops.map((s) => s.shop_image))
  );

  const [saving, setSaving] = useState(false);
  const [saveStatusText, setSaveStatusText] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const submittingRef = useRef(false);
  const formRequestIdRef = useRef<string>('');
  const pendingCompressionRef = useRef<Promise<File | null> | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<ShopId | null>(null);
  const [updatingBookingId, setUpdatingBookingId] = useState<ShopId | null>(null);
  const [requestStatusFilter, setRequestStatusFilter] = useState<
    'All' | 'Pending' | 'Accepted' | 'Rejected' | 'Completed'
  >('All');
  const [selectedRequestShopId, setSelectedRequestShopId] = useState<string>('All');

  const isOwnerAuthenticated = Boolean(user && user.role === 'owner' && token);

  // Derive the owner's businesses strictly by owner_id so owners never see other owners' shops
  const businesses = user
    ? allShops.filter((biz) => String(biz.owner_id) === String(user.id))
    : [];

  // Revoke object URLs created for image previews on unmount/change
  useEffect(() => {
    return () => {
      if (shopImagePreview.startsWith('blob:')) URL.revokeObjectURL(shopImagePreview);
    };
  }, [shopImagePreview]);

  const loadOwnerBookings = useCallback(async () => {
    if (!user || user.role !== 'owner' || !token) return;
    setLoading(true);
    setError(null);
    const ownedShopIds = new Set(
      allShops
        .filter((biz) => String(biz.owner_id) === String(user.id))
        .map((biz) => String(biz.id))
    );
    const localMatchingBookings = loadBookingsFromStorage().filter((bk) =>
      ownedShopIds.has(String(bk.business_id))
    );

    try {
      const bookingRes = await apiRequest<{ bookings: Booking[] }>(
        `/api/bookings/owner/${user.id}`,
        { token }
      );
      setBookings(mergeBookings(bookingRes.bookings, localMatchingBookings));
    } catch (err) {
      if (localMatchingBookings.length > 0) {
        setBookings(localMatchingBookings);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load incoming requests.');
      }
    } finally {
      setLoading(false);
    }
  }, [user, token, allShops]);

  useEffect(() => {
    if (isOwnerAuthenticated) {
      loadOwnerBookings();
    }
  }, [isOwnerAuthenticated, loadOwnerBookings]);

  // Apply live SSE booking events immediately without requiring a page refresh
  useEffect(() => {
    if (!liveBookingEvent || !user || user.role !== 'owner') return;
    const incoming = liveBookingEvent.booking;
    const ownedShopIds = new Set(
      allShops
        .filter((biz) => String(biz.owner_id) === String(user.id))
        .map((biz) => String(biz.id))
    );
    const belongsToOwner =
      ownedShopIds.has(String(incoming.business_id)) ||
      (incoming.business_owner_id !== undefined &&
        String(incoming.business_owner_id) === String(user.id));
    if (!belongsToOwner) return;

    setBookings((prev) => mergeBookings([incoming], prev));
    updateBookingStatusInStorage(incoming.id, incoming.status);
  }, [liveBookingEvent, user, allShops]);

  function openAddForm() {
    setEditingBusinessId(null);
    setFormState(INITIAL_FORM_STATE);
    setUseCustomWeeklyHours(false);
    setWeeklyHoursState(
      buildUniformWeeklyHours(INITIAL_FORM_STATE.open_time, INITIAL_FORM_STATE.close_time)
    );
    setShopImageFile(null);
    setShopImageInfo(null);
    setShopImageError(null);
    setOptimizingImage(false);
    pendingCompressionRef.current = null;
    formRequestIdRef.current =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    setShopImagePreview(
      pickFallbackShopImage(INITIAL_FORM_STATE.category, allShops.map((s) => s.shop_image))
    );
    setSaveStatusText(null);
    setUploadProgress(null);
    setShowForm(true);
    setError(null);
  }

  function openEditForm(business: Business) {
    setEditingBusinessId(business.id);
    setFormState({
      name: business.name,
      category: business.category,
      area: business.area,
      phone: business.phone,
      description: business.description,
      open_time: business.open_time,
      close_time: business.close_time,
    });
    const baseWeekly = buildUniformWeeklyHours(business.open_time, business.close_time);
    if (business.weekly_hours) {
      for (const day of DAY_ORDER_MON_FIRST) {
        if (business.weekly_hours[day]) {
          baseWeekly[day] = { ...business.weekly_hours[day] };
        }
      }
      setUseCustomWeeklyHours(true);
    } else {
      setUseCustomWeeklyHours(false);
    }
    setWeeklyHoursState(baseWeekly);
    setShopImageFile(null);
    setShopImageInfo(null);
    setShopImageError(null);
    setOptimizingImage(false);
    pendingCompressionRef.current = null;
    formRequestIdRef.current = '';
    setShopImagePreview(
      business.shop_image || pickFallbackShopImage(business.category, allShops.map((s) => s.shop_image))
    );
    setSaveStatusText(null);
    setUploadProgress(null);
    setShowForm(true);
    setError(null);
  }

  function updateDayHour(
    day: DayOfWeekKey,
    patch: Partial<{ open: string; close: string; closed: boolean }>
  ) {
    setWeeklyHoursState((prev) => ({
      ...prev,
      [day]: {
        open: prev[day]?.open ?? formState.open_time,
        close: prev[day]?.close ?? formState.close_time,
        closed: prev[day]?.closed ?? false,
        ...patch,
      },
    }));
  }

  function handleShopImageChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    if (!file) return;
    setShopImageError(null);

    if (!ALLOWED_SHOP_IMAGE_TYPES.includes(file.type)) {
      setShopImageError('Please select a JPG, PNG, or WebP image file.');
      event.target.value = '';
      return;
    }

    // Immediate local preview without blocking the UI
    setShopImagePreview(URL.createObjectURL(file));
    setShopImageFile(file);
    setOptimizingImage(true);
    setShopImageInfo(`Optimizing ${formatFileSize(file.size)}...`);

    // Compress & resize right away in the background so submitting is near-instant
    const compressionTask = compressImageToFile(file, {
      maxWidth: 1024,
      maxHeight: 1024,
      quality: 0.8,
      maxBytes: MAX_SHOP_IMAGE_BYTES,
    })
      .then((optimized) => {
        if (optimized.size > MAX_SHOP_IMAGE_BYTES) {
          setShopImageFile(null);
          setShopImageInfo(null);
          setShopImageError(
            `Image is too large (${formatFileSize(optimized.size)}). Maximum allowed size is 2 MB.`
          );
          return null;
        }
        setShopImageFile(optimized);
        if (optimized.size < file.size) {
          setShopImageInfo(
            `${optimized.name} (${formatFileSize(file.size)} → ${formatFileSize(optimized.size)})`
          );
        } else {
          setShopImageInfo(`${optimized.name} (${formatFileSize(optimized.size)})`);
        }
        return optimized;
      })
      .catch(() => {
        if (file.size > MAX_SHOP_IMAGE_BYTES) {
          setShopImageFile(null);
          setShopImageInfo(null);
          setShopImageError(
            `Image is too large (${formatFileSize(file.size)}). Maximum allowed size is 2 MB.`
          );
          return null;
        }
        setShopImageInfo(`${file.name} (${formatFileSize(file.size)})`);
        return file;
      })
      .finally(() => {
        setOptimizingImage(false);
        pendingCompressionRef.current = null;
      });

    pendingCompressionRef.current = compressionTask;
  }

  async function handleFormSubmit(event: FormEvent) {
    event.preventDefault();
    // Synchronous ref lock stops rapid double-clicks before React flushes state
    if (!token || !user || submittingRef.current) return;
    submittingRef.current = true;

    setSaving(true);
    setError(null);
    setSaveStatusText('Saving your shop details...');
    setUploadProgress(shopImageFile ? 0 : null);

    try {
      // Wait for background image optimization only if the user clicked Submit while still compressing
      let fileToUpload = shopImageFile;
      if (pendingCompressionRef.current) {
        setSaveStatusText('Optimizing shop photo...');
        fileToUpload = await pendingCompressionRef.current;
      }

      if (shopImageError) {
        throw new Error(shopImageError);
      }
      if (fileToUpload && fileToUpload.size > MAX_SHOP_IMAGE_BYTES) {
        throw new Error('Shop photo must be 2 MB or smaller.');
      }

      const accountOwnerAvatar = resolveUserAvatar(user);
      const nextWeeklyHoursPayload = useCustomWeeklyHours ? weeklyHoursState : null;

      const formData = new FormData();
      formData.append('name', formState.name.trim());
      formData.append('category', formState.category.trim());
      formData.append('area', formState.area.trim());
      formData.append('phone', formState.phone.trim());
      formData.append('description', formState.description.trim());
      formData.append('open_time', formState.open_time.trim());
      formData.append('close_time', formState.close_time.trim());
      formData.append(
        'weekly_hours',
        nextWeeklyHoursPayload ? JSON.stringify(nextWeeklyHoursPayload) : ''
      );

      if (editingBusinessId === null && formRequestIdRef.current) {
        formData.append('client_request_id', formRequestIdRef.current);
      }

      if (fileToUpload) {
        formData.append('shop_image', fileToUpload);
        setSaveStatusText('Uploading shop photo (0%)...');
      } else {
        setSaveStatusText('Saving your shop details...');
      }

      const onProgress = fileToUpload
        ? (percent: number) => {
            setUploadProgress(percent);
            setSaveStatusText(
              percent < 100
                ? `Uploading shop photo (${percent}%)...`
                : 'Saving your shop details...'
            );
          }
        : undefined;

      if (editingBusinessId !== null) {
        const res = await apiRequestWithProgress<{ business: Business }>(
          `/api/businesses/${encodeURIComponent(String(editingBusinessId))}`,
          {
            method: 'PUT',
            token,
            body: formData,
            timeoutMs: 30000,
            onUploadProgress: onProgress,
          }
        );
        const existingLocal = getShopById(editingBusinessId, allShops);
        const savedShop: Business = {
          ...res.business,
          shop_image:
            res.business.shop_image ||
            existingLocal?.shop_image ||
            pickFallbackShopImage(formState.category, allShops.map((s) => s.shop_image)),
          owner_profile_image:
            res.business.owner_profile_image || accountOwnerAvatar,
        };
        onShopUpdated(savedShop);
      } else {
        const res = await apiRequestWithProgress<{ business: Business; deduplicated?: boolean }>(
          '/api/businesses',
          {
            method: 'POST',
            token,
            body: formData,
            timeoutMs: 30000,
            onUploadProgress: onProgress,
          }
        );
        const createdShop: Business = {
          ...res.business,
          shop_image:
            res.business.shop_image ||
            pickFallbackShopImage(formState.category, allShops.map((s) => s.shop_image)),
          owner_profile_image: res.business.owner_profile_image || accountOwnerAvatar,
        };
        onShopCreated(createdShop);
      }

      setSaveStatusText('Shop registered successfully!');
      setShowForm(false);
      setEditingBusinessId(null);
      setFormState(INITIAL_FORM_STATE);
      setShopImageFile(null);
      setShopImageInfo(null);
      setShopImageError(null);
      formRequestIdRef.current = '';
      setUploadProgress(null);
      setSaveStatusText(null);
    } catch (err) {
      // Preserve every form field so the owner never loses shop details on error/timeout
      const message =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Failed to save shop details. Please try again.';
      setError(message);
      setSaveStatusText(null);
      setUploadProgress(null);
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  }

  async function handleDeleteBusiness(id: ShopId) {
    if (!token) return;
    setError(null);
    try {
      await apiRequest(`/api/businesses/${encodeURIComponent(String(id))}`, {
        method: 'DELETE',
        token,
      });
    } catch {
      // Proceed to remove from localStorage even if already absent on server
    }
    onShopDeleted(id);
    setBookings((prev) => prev.filter((item) => !idsMatch(item.business_id, id)));
    setConfirmDeleteId(null);
  }

  async function handleUpdateBookingStatus(bookingId: ShopId, status: BookingStatus) {
    if (!token) return;
    setUpdatingBookingId(bookingId);
    setError(null);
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
      setBookings((prev) =>
        prev.map((item) => (idsMatch(item.id, bookingId) ? res.booking : item))
      );
      onStatusUpdated?.(status, res.booking.customer_name, res.emailStatus);
    } catch (err) {
      const targetBooking = bookings.find((item) => idsMatch(item.id, bookingId));
      const errMsg = err instanceof Error ? err.message : '';
      const isLocalOnly =
        targetBooking && /not found|invalid|failed to fetch|network/i.test(errMsg);

      if (isLocalOnly) {
        updateBookingStatusInStorage(bookingId, status);
        setBookings((prev) =>
          prev.map((item) => (idsMatch(item.id, bookingId) ? { ...item, status } : item))
        );
        onStatusUpdated?.(status, targetBooking.customer_name);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to update booking status.');
      }
    } finally {
      setUpdatingBookingId(null);
    }
  }

  if (!isOwnerAuthenticated) {
    return (
      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-14">
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-8 sm:p-10 text-center space-y-4">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Business Owner Portal
          </h1>
          <p className="text-sm sm:text-base text-slate-600 max-w-lg mx-auto">
            {user?.role === 'customer'
              ? 'You are currently signed in with a Customer account. Sign in or register with a Business Owner account to add and manage business listings.'
              : 'Sign in or create a Business Owner account to list your local services, upload shop and profile images, set IST operating hours, and respond to customer requests.'}
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onRequireOwnerAuth}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
            >
              Sign In / Register as Business Owner
            </button>
          </div>
        </div>
      </main>
    );
  }

  const istClock = getCurrentIstTime(nowTick).formattedTime;
  const openCount = businesses.filter(
    (b) => getShopLiveStatus(b.open_time, b.close_time, nowTick, b.weekly_hours) === 'Open'
  ).length;
  const pendingCount = bookings.filter((bk) => bk.status === 'Pending').length;
  const completedCount = bookings.filter((bk) => bk.status === 'Completed').length;

  const ownerDisplayName =
    user?.name?.trim() && !user.name.trim().includes('@')
      ? user.name.trim()
      : 'Business Owner';

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      {/* Header with Live Owner Profile Picture & Registered Name */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="flex items-center gap-4 min-w-0">
          <UserAvatar
            user={user}
            sizeClass="w-12 h-12 sm:w-14 sm:h-14 border-2 border-slate-200 shadow-sm"
          />
          <div className="space-y-0.5 min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 truncate">
              {ownerDisplayName}
            </h1>
            <p className="text-sm text-slate-600 truncate">
              Manage your shops, profile photo, hours, and customer requests.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="inline-flex items-center gap-1.5 text-xs font-mono tabular-nums text-slate-600">
            <Clock className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            <span>{istClock}</span>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'dashboard'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Dashboard &amp; Listings
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'profile'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              My Profile
            </button>
          </div>

          {activeTab === 'dashboard' && (
            <button
              type="button"
              onClick={openAddForm}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg shadow-sm transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Register / Add Shop</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-4 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg"
        >
          {error}
        </div>
      )}

      {activeTab === 'profile' && user && token ? (
        <OwnerProfileSettings
          user={user}
          token={token}
          primaryBusiness={businesses[0] ?? null}
          onSaved={(updatedUser, updatedBusiness) => {
            onUserUpdated?.(updatedUser);
            if (updatedBusiness) {
              const exists = allShops.some((s) => idsMatch(s.id, updatedBusiness.id));
              if (exists) {
                onShopUpdated(updatedBusiness);
              } else {
                onShopCreated(updatedBusiness);
              }
            }
          }}
        />
      ) : (
        <>
          {/* 4-Column Summary Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Your Businesses</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums">{businesses.length}</p>
        </div>
        <div className="p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Open Now (IST)</p>
          <p className="text-2xl font-bold text-emerald-700 tabular-nums">{openCount}</p>
        </div>
        <div className="p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Pending Requests</p>
          <p className="text-2xl font-bold text-amber-700 tabular-nums">{pendingCount}</p>
        </div>
        <div className="p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Completed Jobs</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums">{completedCount}</p>
        </div>
      </section>

      {/* Register / Add or Edit Shop Form with Live Image Previews */}
      {showForm && (
        <section className="bg-white border border-slate-200 rounded-xl shadow-sm p-6 space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <h2 className="text-lg font-bold text-slate-900">
              {editingBusinessId !== null ? 'Edit Shop Details & Hours' : 'Register / Add New Shop'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditingBusinessId(null);
              }}
              className="text-sm font-medium text-slate-500 hover:text-slate-900"
            >
              Cancel
            </button>
          </div>

          <form onSubmit={handleFormSubmit} className="space-y-6">
            {/* Shop Picture Upload with Live Preview (Owner profile photo is pulled automatically from My Profile) */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
              <label
                htmlFor="shop-image-input"
                className="block text-sm font-semibold text-slate-800"
              >
                Shop Picture (Card Banner)
              </label>
              <div className="flex flex-wrap items-center gap-4">
                <div className="w-28 h-20 rounded-lg overflow-hidden border border-slate-200 bg-white shrink-0">
                  <img
                    src={shopImagePreview}
                    alt="Shop preview"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="space-y-1.5 min-w-0 flex-1">
                  <label
                    htmlFor="shop-image-input"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg cursor-pointer transition-colors"
                  >
                    <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{shopImageFile ? 'Change Shop Photo' : 'Upload Shop Photo'}</span>
                  </label>
                  <input
                    id="shop-image-input"
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                    onChange={handleShopImageChange}
                    disabled={saving}
                    className="sr-only"
                  />
                  <p className="text-xs text-slate-500">
                    {shopImageInfo || 'JPG, PNG, or WebP (max 2 MB · auto-optimized)'}
                  </p>
                  {shopImageError && (
                    <p role="alert" className="text-xs font-medium text-red-700">
                      {shopImageError}
                    </p>
                  )}
                  <p className="text-xs text-slate-500">
                    Your personal profile photo is automatically linked from your account. Change it anytime in My Profile.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="biz-name" className="block text-sm font-medium text-slate-700">
                  Business Name
                </label>
                <input
                  id="biz-name"
                  type="text"
                  required
                  maxLength={120}
                  value={formState.name}
                  onChange={(e) => setFormState((s) => ({ ...s, name: e.target.value }))}
                  placeholder="e.g. Shree Ganesh Electricals"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="biz-category" className="block text-sm font-medium text-slate-700">
                  Category
                </label>
                <select
                  id="biz-category"
                  value={formState.category}
                  onChange={(e) => {
                    const nextCategory = e.target.value;
                    setFormState((s) => ({ ...s, category: nextCategory }));
                    if (editingBusinessId === null && !shopImageFile) {
                      setShopImagePreview(
                        pickFallbackShopImage(
                          nextCategory,
                          allShops.map((s) => s.shop_image)
                        )
                      );
                    }
                  }}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {BUSINESS_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="biz-area" className="block text-sm font-medium text-slate-700">
                  Area / Location
                </label>
                <input
                  id="biz-area"
                  type="text"
                  required
                  maxLength={120}
                  value={formState.area}
                  onChange={(e) => setFormState((s) => ({ ...s, area: e.target.value }))}
                  placeholder="e.g. Koramangala, Bengaluru"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="biz-phone" className="block text-sm font-medium text-slate-700">
                  Contact Phone
                </label>
                <input
                  id="biz-phone"
                  type="tel"
                  required
                  maxLength={30}
                  value={formState.phone}
                  onChange={(e) => setFormState((s) => ({ ...s, phone: e.target.value }))}
                  placeholder="+91 98XXX XXXXX"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="biz-open" className="block text-sm font-medium text-slate-700">
                  Opening Time (IST, 24h)
                </label>
                <input
                  id="biz-open"
                  type="time"
                  required
                  value={formState.open_time}
                  onChange={(e) => setFormState((s) => ({ ...s, open_time: e.target.value }))}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="biz-close" className="block text-sm font-medium text-slate-700">
                  Closing Time (IST, 24h)
                </label>
                <input
                  id="biz-close"
                  type="time"
                  required
                  value={formState.close_time}
                  onChange={(e) => setFormState((s) => ({ ...s, close_time: e.target.value }))}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            {/* Optional Per-Day Weekly Schedule (IST) */}
            <div className="space-y-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <span className="block text-sm font-semibold text-slate-800">
                    Different hours by day of the week
                  </span>
                  <span className="block text-xs text-slate-500">
                    Enable to set Sunday hours, weekly holidays, or overnight shifts (IST).
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={useCustomWeeklyHours}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setUseCustomWeeklyHours(checked);
                    if (checked) {
                      setWeeklyHoursState((prev) => ({
                        ...buildUniformWeeklyHours(formState.open_time, formState.close_time),
                        ...prev,
                      }));
                    }
                  }}
                  className="w-4 h-4 accent-blue-700 shrink-0"
                />
              </label>

              {useCustomWeeklyHours && (
                <div className="pt-2 border-t border-slate-200 space-y-2">
                  {DAY_ORDER_MON_FIRST.map((dayKey) => {
                    const dayEntry = weeklyHoursState[dayKey] ?? {
                      open: formState.open_time,
                      close: formState.close_time,
                      closed: false,
                    };
                    return (
                      <div
                        key={dayKey}
                        className="grid grid-cols-12 gap-2 items-center text-xs sm:text-sm"
                      >
                        <span className="col-span-4 sm:col-span-3 font-medium text-slate-700">
                          {DAY_LABELS[dayKey]}
                        </span>
                        <label className="col-span-3 sm:col-span-2 inline-flex items-center gap-1.5 text-xs text-slate-600">
                          <input
                            type="checkbox"
                            checked={Boolean(dayEntry.closed)}
                            onChange={(e) =>
                              updateDayHour(dayKey, { closed: e.target.checked })
                            }
                            className="accent-red-600"
                          />
                          <span>Closed</span>
                        </label>
                        <div className="col-span-5 sm:col-span-7 flex items-center gap-2">
                          <input
                            type="time"
                            disabled={Boolean(dayEntry.closed)}
                            aria-label={`${DAY_LABELS[dayKey]} opening time`}
                            value={dayEntry.open}
                            onChange={(e) =>
                              updateDayHour(dayKey, { open: e.target.value })
                            }
                            className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded disabled:opacity-50"
                          />
                          <span className="text-slate-400">–</span>
                          <input
                            type="time"
                            disabled={Boolean(dayEntry.closed)}
                            aria-label={`${DAY_LABELS[dayKey]} closing time`}
                            value={dayEntry.close}
                            onChange={(e) =>
                              updateDayHour(dayKey, { close: e.target.value })
                            }
                            className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded disabled:opacity-50"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="biz-desc" className="block text-sm font-medium text-slate-700">
                Service Description
              </label>
              <textarea
                id="biz-desc"
                rows={3}
                required
                maxLength={600}
                value={formState.description}
                onChange={(e) => setFormState((s) => ({ ...s, description: e.target.value }))}
                placeholder="Describe the services you provide, coverage area, and specialties..."
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {(saving || saveStatusText) && (
              <div className="space-y-2 p-3.5 bg-blue-50 border border-blue-200 rounded-lg">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-blue-900">
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                    <span>{saveStatusText || 'Saving your shop details...'}</span>
                  </span>
                  {uploadProgress !== null && (
                    <span className="tabular-nums">{uploadProgress}%</span>
                  )}
                </div>
                {uploadProgress !== null && (
                  <div className="w-full h-1.5 bg-blue-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-700 transition-all duration-150"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setShowForm(false);
                  setEditingBusinessId(null);
                  setSaveStatusText(null);
                  setUploadProgress(null);
                }}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || optimizingImage}
                className="inline-flex items-center justify-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>
                  {saving
                    ? 'Saving your shop details...'
                    : optimizingImage
                      ? 'Optimizing photo...'
                      : editingBusinessId !== null
                        ? 'Save Changes & Hours'
                        : 'Publish Shop'}
                </span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Owner's Businesses Section */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900">Your Listed Businesses</h2>

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
            Loading your dashboard...
          </div>
        ) : businesses.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
            <p className="text-base font-semibold text-slate-900">No businesses listed yet</p>
            <p className="text-sm text-slate-600">
              Click &ldquo;Register / Add Shop&rdquo; to publish your first listing.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {businesses.map((business) => {
              const statusSummary = getShopStatusSummary(
                business.open_time,
                business.close_time,
                nowTick,
                business.weekly_hours
              );
              const { isOpen, hoursLabel } = statusSummary;
              const isConfirmingDelete = idsMatch(confirmDeleteId, business.id);

              return (
                <article
                  key={business.id}
                  className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <div className="h-36 bg-slate-100 border-b border-slate-100 overflow-hidden">
                      <ShopImage
                        src={business.shop_image}
                        category={business.category}
                        alt={`${business.name} banner`}
                        className="w-full h-full object-cover"
                      />
                    </div>

                    <div className="p-5 space-y-2.5">
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <OwnerAvatar
                            src={business.owner_profile_image}
                            name={business.owner_name || 'Local Owner'}
                            sizeClass="w-8 h-8"
                          />
                          <h3 className="text-base font-bold text-slate-900 truncate">
                            {business.name}
                          </h3>
                        </div>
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

                      <p className="text-xs font-medium text-slate-500">
                        {business.category} <span aria-hidden="true">·</span> {business.area}{' '}
                        <span aria-hidden="true">·</span>{' '}
                        <span className="font-mono tabular-nums">{business.phone}</span>
                      </p>

                      <p className="text-sm text-slate-600 leading-relaxed">{business.description}</p>

                      <p className="text-xs text-slate-700 font-medium tabular-nums">
                        Hours: {hoursLabel}
                        {business.review_count > 0 && business.average_rating !== null && (
                          <>
                            {' '}
                            <span aria-hidden="true">·</span>{' '}
                            <span className="inline-flex items-center gap-1">
                              <Star
                                className="w-3.5 h-3.5 fill-amber-400 text-amber-500 inline"
                                aria-hidden="true"
                              />
                              {business.average_rating.toFixed(1)} ({business.review_count})
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="px-5 pb-5 pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => openEditForm(business)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Edit Details, Photos &amp; Hours</span>
                    </button>

                    {isConfirmingDelete ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleDeleteBusiness(business.id)}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(business.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Authoritative Customer Service Requests (all real bookings for this owner's businesses) */}
      <section className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Customer Service Requests
              </h2>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-200 tabular-nums">
                {bookings.filter((b) => b.status === 'Pending').length} pending
              </span>
            </div>
            <p className="text-xs text-slate-600">
              All real incoming customer requests across your registered businesses · newest first
            </p>
          </div>

          {businesses.length > 1 && (
            <select
              aria-label="Filter requests by business"
              value={selectedRequestShopId}
              onChange={(e) => setSelectedRequestShopId(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="All">All my businesses ({businesses.length})</option>
              {businesses.map((biz) => (
                <option key={biz.id} value={String(biz.id)}>
                  {biz.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Status Filter Tabs */}
        {(() => {
          const shopScoped =
            selectedRequestShopId === 'All'
              ? bookings
              : bookings.filter((b) => String(b.business_id) === selectedRequestShopId);
          const counts = {
            All: shopScoped.length,
            Pending: shopScoped.filter((b) => b.status === 'Pending').length,
            Accepted: shopScoped.filter((b) => b.status === 'Accepted').length,
            Rejected: shopScoped.filter((b) => b.status === 'Rejected').length,
            Completed: shopScoped.filter((b) => b.status === 'Completed').length,
          };
          const filteredBookings =
            requestStatusFilter === 'All'
              ? shopScoped
              : shopScoped.filter((b) => b.status === requestStatusFilter);
          const activeUpdatingId = externalUpdatingBookingId ?? updatingBookingId;
          const statusAction = onUpdateBookingStatus ?? handleUpdateBookingStatus;

          return (
            <>
              <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center gap-1.5 bg-white">
                {(['All', 'Pending', 'Accepted', 'Rejected', 'Completed'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setRequestStatusFilter(tab)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                      requestStatusFilter === tab
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {tab} <span className="opacity-80 tabular-nums">({counts[tab]})</span>
                  </button>
                ))}
              </div>

              {loading && bookings.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Loading customer service requests...
                </div>
              ) : filteredBookings.length === 0 ? (
                <div className="p-8 text-center space-y-1">
                  <p className="text-sm font-semibold text-slate-900">
                    {shopScoped.length === 0
                      ? 'No incoming requests yet'
                      : `No ${requestStatusFilter.toLowerCase()} requests`}
                  </p>
                  <p className="text-xs text-slate-600">
                    {shopScoped.length === 0
                      ? 'When customers submit a service request for any of your businesses, full request details will appear here automatically.'
                      : 'Choose another status tab to inspect other requests.'}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {filteredBookings.map((booking) => {
                    const isUpdating = String(activeUpdatingId) === String(booking.id);
                    const statusClasses =
                      booking.status === 'Completed'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : booking.status === 'Accepted'
                          ? 'bg-blue-50 text-blue-700 border-blue-200'
                          : booking.status === 'Rejected'
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : booking.status === 'Cancelled'
                              ? 'bg-slate-100 text-slate-600 border-slate-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200';
                    const timestampIso = booking.created_at;

                    return (
                      <article
                        key={booking.id}
                        className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                      >
                        <div className="space-y-2 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-900">
                              {booking.customer_name}
                            </span>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${statusClasses}`}
                            >
                              {booking.status}
                            </span>
                            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                              REQ-{String(booking.id).padStart(4, '0')}
                            </span>
                          </div>

                          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-xs sm:text-sm">
                            <div className="flex items-baseline gap-1.5 min-w-0">
                              <dt className="font-semibold text-slate-500 shrink-0">Shop:</dt>
                              <dd className="font-semibold text-slate-900 truncate">
                                {booking.business_name}
                              </dd>
                            </div>
                            <div className="flex items-baseline gap-1.5 min-w-0">
                              <dt className="font-semibold text-slate-500 shrink-0">Email:</dt>
                              <dd className="text-slate-700 truncate">
                                {booking.customer_email || 'Not provided'}
                              </dd>
                            </div>
                            <div className="flex items-baseline gap-1.5 min-w-0">
                              <dt className="font-semibold text-slate-500 shrink-0">Mobile:</dt>
                              <dd className="font-mono tabular-nums text-slate-700 truncate">
                                {booking.phone || 'Not provided'}
                              </dd>
                            </div>
                            <div className="flex items-baseline gap-1.5 min-w-0">
                              <dt className="font-semibold text-slate-500 shrink-0">Received:</dt>
                              <dd className="text-slate-700 tabular-nums truncate">
                                {new Date(timestampIso).toLocaleString('en-IN', {
                                  dateStyle: 'medium',
                                  timeStyle: 'short',
                                })}
                              </dd>
                            </div>
                          </dl>

                          <p className="text-xs text-slate-500">
                            Service:{' '}
                            <span className="font-medium text-slate-700">
                              {booking.business_category || 'Local Service'}
                            </span>{' '}
                            <span aria-hidden="true">·</span> Preferred slot:{' '}
                            <span className="font-medium text-slate-700">
                              {booking.preferred_date}
                            </span>
                          </p>

                          <p className="text-sm text-slate-800 whitespace-pre-wrap">
                            {booking.message}
                          </p>

                          {(booking.accepted_at || booking.rejected_at || booking.completed_at) && (
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              {booking.status === 'Accepted' && booking.accepted_at
                                ? `Accepted on ${new Date(booking.accepted_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}`
                                : booking.status === 'Rejected' && booking.rejected_at
                                  ? `Rejected on ${new Date(booking.rejected_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}`
                                  : booking.status === 'Completed' && booking.completed_at
                                    ? `Completed on ${new Date(booking.completed_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}`
                                    : null}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {booking.status === 'Pending' && (
                            <>
                              <button
                                type="button"
                                disabled={isUpdating}
                                onClick={() => statusAction(booking.id, 'Accepted')}
                                className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                              >
                                Accept Request
                              </button>
                              <button
                                type="button"
                                disabled={isUpdating}
                                onClick={() => statusAction(booking.id, 'Rejected')}
                                className="px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                              >
                                Reject Request
                              </button>
                            </>
                          )}

                          {booking.status === 'Accepted' && (
                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() => statusAction(booking.id, 'Completed')}
                              className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                            >
                              Mark as Complete
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          );
        })()}
      </section>

      {/* Unified Real-Time Notifications Inbox */}
      {notifications && onMarkNotificationRead && onMarkAllNotificationsRead && (
        <OwnerRequestNotifications
          notifications={notifications}
          unreadCount={unreadCount}
          ownedBusinessCount={businesses.length}
          updatingBookingId={externalUpdatingBookingId ?? updatingBookingId}
          heading="Recent Request Notifications"
          onMarkRead={onMarkNotificationRead}
          onMarkAllRead={onMarkAllNotificationsRead}
          onUpdateStatus={onUpdateBookingStatus ?? handleUpdateBookingStatus}
        />
      )}
        </>
      )}
    </main>
  );
}
