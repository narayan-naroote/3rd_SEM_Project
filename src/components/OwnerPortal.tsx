import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Clock, ImagePlus, Pencil, Plus, Star, Trash2, UserCircle2 } from 'lucide-react';
import { apiRequest } from '../utils/api';
import { formatOperatingHours, getCurrentIstTime, isBusinessOpenInIst } from '../utils/timeIst';
import {
  BUSINESS_CATEGORIES,
  DEFAULT_OWNER_AVATAR,
  DEFAULT_SHOP_IMAGE,
  type AuthUser,
  type Booking,
  type BookingStatus,
  type Business,
} from '../types/marketplace';

interface OwnerPortalProps {
  user: AuthUser | null;
  token: string | null;
  onRequireOwnerAuth: () => void;
  onStatusUpdated?: (status: BookingStatus, customerName: string) => void;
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
 * - Register/Add Shop and Edit Shop forms with Multer Shop Picture & Owner Profile Picture uploads + live previews
 * - Update operating hours (open_time / close_time) anytime with live IST Open/Closed calculation
 * - Delete listings and accept/complete incoming customer booking requests
 */
export function OwnerPortal({
  user,
  token,
  onRequireOwnerAuth,
  onStatusUpdated,
}: OwnerPortalProps) {
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingBusinessId, setEditingBusinessId] = useState<number | null>(null);
  const [formState, setFormState] = useState<BusinessFormState>(INITIAL_FORM_STATE);

  // Image upload & preview states
  const [shopImageFile, setShopImageFile] = useState<File | null>(null);
  const [shopImagePreview, setShopImagePreview] = useState<string>(DEFAULT_SHOP_IMAGE);
  const [ownerAvatarFile, setOwnerAvatarFile] = useState<File | null>(null);
  const [ownerAvatarPreview, setOwnerAvatarPreview] = useState<string>(
    user?.profile_image || DEFAULT_OWNER_AVATAR
  );

  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [updatingBookingId, setUpdatingBookingId] = useState<number | null>(null);
  const [nowTick, setNowTick] = useState(() => new Date());

  const isOwnerAuthenticated = Boolean(user && user.role === 'owner' && token);

  // Recalculate IST Open/Closed status every 60 seconds
  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Revoke object URLs created for image previews on unmount/change
  useEffect(() => {
    return () => {
      if (shopImagePreview.startsWith('blob:')) URL.revokeObjectURL(shopImagePreview);
    };
  }, [shopImagePreview]);

  useEffect(() => {
    return () => {
      if (ownerAvatarPreview.startsWith('blob:')) URL.revokeObjectURL(ownerAvatarPreview);
    };
  }, [ownerAvatarPreview]);

  const loadOwnerDashboard = useCallback(async () => {
    if (!user || user.role !== 'owner' || !token) return;
    setLoading(true);
    setError(null);
    try {
      const [bizRes, bookingRes] = await Promise.all([
        apiRequest<{ businesses: Business[] }>('/api/businesses/mine', { token }),
        apiRequest<{ bookings: Booking[] }>(`/api/bookings/owner/${user.id}`, { token }),
      ]);
      setBusinesses(bizRes.businesses);
      setBookings(bookingRes.bookings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Owner Dashboard.');
    } finally {
      setLoading(false);
    }
  }, [user, token]);

  useEffect(() => {
    if (isOwnerAuthenticated) {
      loadOwnerDashboard();
    }
  }, [isOwnerAuthenticated, loadOwnerDashboard]);

  function openAddForm() {
    setEditingBusinessId(null);
    setFormState(INITIAL_FORM_STATE);
    setShopImageFile(null);
    setShopImagePreview(DEFAULT_SHOP_IMAGE);
    setOwnerAvatarFile(null);
    setOwnerAvatarPreview(user?.profile_image || DEFAULT_OWNER_AVATAR);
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
    setShopImageFile(null);
    setShopImagePreview(business.shop_image || DEFAULT_SHOP_IMAGE);
    setOwnerAvatarFile(null);
    setOwnerAvatarPreview(business.owner_profile_image || DEFAULT_OWNER_AVATAR);
    setShowForm(true);
    setError(null);
  }

  function handleShopImageChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    if (!file) return;
    setShopImageFile(file);
    setShopImagePreview(URL.createObjectURL(file));
  }

  function handleOwnerAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    if (!file) return;
    setOwnerAvatarFile(file);
    setOwnerAvatarPreview(URL.createObjectURL(file));
  }

  async function handleFormSubmit(event: FormEvent) {
    event.preventDefault();
    if (!token) return;

    setSaving(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append('name', formState.name);
      formData.append('category', formState.category);
      formData.append('area', formState.area);
      formData.append('phone', formState.phone);
      formData.append('description', formState.description);
      formData.append('open_time', formState.open_time);
      formData.append('close_time', formState.close_time);

      if (shopImageFile) {
        formData.append('shop_image', shopImageFile);
      }
      if (ownerAvatarFile) {
        formData.append('owner_profile_image', ownerAvatarFile);
      }

      if (editingBusinessId !== null) {
        const res = await apiRequest<{ business: Business }>(
          `/api/businesses/${editingBusinessId}`,
          {
            method: 'PUT',
            token,
            body: formData,
          }
        );
        setBusinesses((prev) =>
          prev.map((item) => (item.id === editingBusinessId ? res.business : item))
        );
      } else {
        const res = await apiRequest<{ business: Business }>('/api/businesses', {
          method: 'POST',
          token,
          body: formData,
        });
        setBusinesses((prev) => [res.business, ...prev]);
      }

      setShowForm(false);
      setEditingBusinessId(null);
      setFormState(INITIAL_FORM_STATE);
      setShopImageFile(null);
      setOwnerAvatarFile(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save business details.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteBusiness(id: number) {
    if (!token) return;
    setError(null);
    try {
      await apiRequest(`/api/businesses/${id}`, {
        method: 'DELETE',
        token,
      });
      setBusinesses((prev) => prev.filter((item) => item.id !== id));
      setBookings((prev) => prev.filter((item) => item.business_id !== id));
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete business.');
    }
  }

  async function handleUpdateBookingStatus(bookingId: number, status: BookingStatus) {
    if (!token) return;
    setUpdatingBookingId(bookingId);
    setError(null);
    try {
      const res = await apiRequest<{ booking: Booking }>(`/api/bookings/${bookingId}/status`, {
        method: 'PATCH',
        token,
        body: { status },
      });
      setBookings((prev) =>
        prev.map((item) => (item.id === bookingId ? res.booking : item))
      );
      onStatusUpdated?.(status, res.booking.customer_name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update booking status.');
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
  const openCount = businesses.filter((b) =>
    isBusinessOpenInIst(b.open_time, b.close_time, nowTick)
  ).length;
  const pendingCount = bookings.filter((bk) => bk.status === 'Pending').length;
  const completedCount = bookings.filter((bk) => bk.status === 'Completed').length;

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Business Owner Dashboard
          </h1>
          <p className="text-sm text-slate-600">
            Manage your shops, upload shop and owner photos, update IST hours, and track customer
            requests.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="inline-flex items-center gap-1.5 text-xs font-mono tabular-nums text-slate-600">
            <Clock className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            <span>{istClock}</span>
          </div>

          <button
            type="button"
            onClick={openAddForm}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg shadow-sm transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Register / Add Shop</span>
          </button>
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
            {/* Image Uploads Row: Shop Picture + Owner Profile Picture with Live Preview */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-4 bg-slate-50 border border-slate-200 rounded-xl">
              {/* Shop Picture Upload */}
              <div className="space-y-2.5">
                <label
                  htmlFor="shop-image-input"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Shop Picture (Card Banner)
                </label>
                <div className="flex items-center gap-4">
                  <div className="w-28 h-20 rounded-lg overflow-hidden border border-slate-200 bg-white shrink-0">
                    <img
                      src={shopImagePreview}
                      alt="Shop preview"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="space-y-1.5">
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
                      accept="image/*"
                      onChange={handleShopImageChange}
                      className="sr-only"
                    />
                    <p className="text-xs text-slate-500">
                      {shopImageFile ? shopImageFile.name : 'JPG, PNG, or WebP (max 5 MB)'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Owner Profile Picture Upload */}
              <div className="space-y-2.5">
                <label
                  htmlFor="owner-avatar-input"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Owner Profile Picture
                </label>
                <div className="flex items-center gap-4">
                  <div className="w-20 h-20 rounded-full overflow-hidden border border-slate-200 bg-white shrink-0">
                    <img
                      src={ownerAvatarPreview}
                      alt="Owner avatar preview"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="owner-avatar-input"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg cursor-pointer transition-colors"
                    >
                      <UserCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{ownerAvatarFile ? 'Change Profile Photo' : 'Upload Profile Photo'}</span>
                    </label>
                    <input
                      id="owner-avatar-input"
                      type="file"
                      accept="image/*"
                      onChange={handleOwnerAvatarChange}
                      className="sr-only"
                    />
                    <p className="text-xs text-slate-500">
                      {ownerAvatarFile ? ownerAvatarFile.name : 'Optional circular owner avatar'}
                    </p>
                  </div>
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
                  onChange={(e) => setFormState((s) => ({ ...s, category: e.target.value }))}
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

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setEditingBusinessId(null);
                }}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors"
              >
                {saving
                  ? 'Saving...'
                  : editingBusinessId !== null
                    ? 'Save Changes & Hours'
                    : 'Publish Shop'}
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
              const isOpen = isBusinessOpenInIst(business.open_time, business.close_time, nowTick);
              const hoursLabel = formatOperatingHours(business.open_time, business.close_time);
              const isConfirmingDelete = confirmDeleteId === business.id;

              return (
                <article
                  key={business.id}
                  className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <div className="h-36 bg-slate-100 border-b border-slate-100 overflow-hidden">
                      <img
                        src={business.shop_image || DEFAULT_SHOP_IMAGE}
                        alt={`${business.name} banner`}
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
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img
                            src={business.owner_profile_image || DEFAULT_OWNER_AVATAR}
                            alt={business.owner_name || 'Owner'}
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              if (!e.currentTarget.src.endsWith(DEFAULT_OWNER_AVATAR)) {
                                e.currentTarget.src = DEFAULT_OWNER_AVATAR;
                              }
                            }}
                            className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                          />
                          <h3 className="text-base font-bold text-slate-900 truncate">
                            {business.name}
                          </h3>
                        </div>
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

      {/* Customer Requests Section */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900">Customer Requests</h2>

        {bookings.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-1">
            <p className="text-sm font-semibold text-slate-900">No incoming requests yet</p>
            <p className="text-xs text-slate-600">
              When customers book a slot with any of your businesses, their requests will appear
              here.
            </p>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm divide-y divide-slate-200">
            {bookings.map((booking) => (
              <div
                key={booking.id}
                className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-sm font-bold text-slate-900">
                      {booking.customer_name}
                    </span>
                    <span className="text-xs font-mono tabular-nums text-slate-600">
                      {booking.phone}
                    </span>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold border ${
                        booking.status === 'Completed'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : booking.status === 'Accepted'
                            ? 'bg-blue-50 text-blue-700 border-blue-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {booking.status}
                    </span>
                  </div>

                  <p className="text-xs text-slate-500">
                    For <span className="font-medium text-slate-700">{booking.business_name}</span>{' '}
                    <span aria-hidden="true">·</span> Preferred slot:{' '}
                    <span className="font-medium text-slate-700">{booking.preferred_date}</span>
                  </p>

                  <p className="text-sm text-slate-700">{booking.message}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {booking.status === 'Pending' && (
                    <button
                      type="button"
                      disabled={updatingBookingId === booking.id}
                      onClick={() => handleUpdateBookingStatus(booking.id, 'Accepted')}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Accept Request
                    </button>
                  )}

                  {booking.status === 'Accepted' && (
                    <button
                      type="button"
                      disabled={updatingBookingId === booking.id}
                      onClick={() => handleUpdateBookingStatus(booking.id, 'Completed')}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Mark Completed
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
