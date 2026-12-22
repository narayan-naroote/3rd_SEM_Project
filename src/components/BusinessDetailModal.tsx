import { useEffect, useState, type FormEvent } from 'react';
import { Clock, MapPin, Phone, Star, X } from 'lucide-react';
import { apiRequest } from '../utils/api';
import {
  formatRequestId,
  saveBookingToStorage,
  type RequestReceiptData,
} from '../utils/bookingStorage';
import {
  calculateShopRating,
  loadReviewsForShop,
  mergeReviews,
  saveReviewToStorage,
} from '../utils/reviewStorage';
import { createShopId, getShopById, idsMatch } from '../utils/shopStorage';
import { formatIstReceiptTimestamp, getShopStatusSummary } from '../utils/timeIst';
import {
  type AuthUser,
  type Booking,
  type Business,
  type EmailDeliveryResult,
  type Review,
} from '../types/marketplace';
import { OwnerAvatar } from './OwnerAvatar';
import { ShopImage } from './ShopImage';

interface BusinessDetailModalProps {
  business: Business;
  allShops?: Business[];
  user: AuthUser | null;
  token: string | null;
  nowTick?: Date;
  onClose: () => void;
  onRequireCustomerAuth: () => void;
  onBookingCreated: (
    booking: Booking,
    receipt: RequestReceiptData,
    emailStatus?: EmailDeliveryResult
  ) => void;
  onReviewAdded: (averageRating: number | null, reviewCount: number) => void;
}

/**
 * Modal displaying shop banner, owner avatar, full business details,
 * "Request Service / Book Slot" form, and Customer Reviews.
 */
export function BusinessDetailModal({
  business,
  allShops,
  user,
  token,
  nowTick: externalNowTick,
  onClose,
  onRequireCustomerAuth,
  onBookingCreated,
  onReviewAdded,
}: BusinessDetailModalProps) {
  const [liveBusiness, setLiveBusiness] = useState<Business>(
    () => getShopById(business.id, allShops) ?? business
  );
  const [internalTick, setInternalTick] = useState(() => new Date());
  const effectiveNow = externalNowTick ?? internalTick;

  // Booking form state
  const [customerName, setCustomerName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState('');
  const [preferredDate, setPreferredDate] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reviews state
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(true);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  // Fallback 60-second timer if modal is rendered without an external tick
  useEffect(() => {
    if (externalNowTick) return;
    const timer = window.setInterval(() => setInternalTick(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, [externalNowTick]);

  // Load latest shop details from single source of truth + merge server & localStorage reviews
  useEffect(() => {
    let active = true;
    const resolvedShop = getShopById(business.id, allShops) ?? business;
    const localReviews = loadReviewsForShop(resolvedShop.id);
    setLiveBusiness(resolvedShop);
    setReviews(localReviews);
    setLoadingReviews(true);

    const encodedId = encodeURIComponent(String(resolvedShop.id));

    Promise.allSettled([
      apiRequest<{ business: Business }>(`/api/businesses/${encodedId}`),
      apiRequest<{ reviews: Review[] }>(`/api/businesses/${encodedId}/reviews`),
    ])
      .then(([bizResult, revResult]) => {
        if (!active) return;

        const serverReviews =
          revResult.status === 'fulfilled' ? revResult.value.reviews : [];
        const mergedReviews = mergeReviews(serverReviews, localReviews);
        const computedStats = calculateShopRating(mergedReviews);

        setReviews(mergedReviews);

        if (bizResult.status === 'fulfilled' && idsMatch(bizResult.value.business.id, resolvedShop.id)) {
          setLiveBusiness({
            ...bizResult.value.business,
            average_rating:
              mergedReviews.length > 0
                ? computedStats.average_rating
                : bizResult.value.business.average_rating,
            review_count:
              mergedReviews.length > 0
                ? computedStats.review_count
                : bizResult.value.business.review_count,
          });
        } else {
          setLiveBusiness({
            ...resolvedShop,
            average_rating:
              mergedReviews.length > 0 ? computedStats.average_rating : resolvedShop.average_rating,
            review_count:
              mergedReviews.length > 0 ? computedStats.review_count : resolvedShop.review_count,
          });
        }
      })
      .finally(() => {
        if (active) setLoadingReviews(false);
      });

    return () => {
      active = false;
    };
  }, [business, allShops]);

  const [showWeeklyHours, setShowWeeklyHours] = useState(false);

  const statusSummary = getShopStatusSummary(
    liveBusiness.open_time,
    liveBusiness.close_time,
    effectiveNow,
    liveBusiness.weekly_hours
  );
  const { isOpen, hoursLabel } = statusSummary;

  async function handleBookingSubmit(event: FormEvent) {
    event.preventDefault();
    if (!token || !user || user.role !== 'customer') {
      onRequireCustomerAuth();
      return;
    }

    const trimmedName = customerName.trim();
    const trimmedPhone = phone.trim();
    const trimmedDate = preferredDate.trim();
    const trimmedMessage = message.trim();

    if (!trimmedName || !trimmedPhone || !trimmedDate || !trimmedMessage) {
      setError('Please complete all service request fields.');
      return;
    }

    // Single source of truth lookup across live state + localStorage (String() ID match)
    const matchedShop = getShopById(liveBusiness.id, allShops) ?? getShopById(business.id, allShops);
    if (!matchedShop) {
      setError('Selected business does not exist.');
      return;
    }

    setError(null);
    setSubmitting(true);

    try {
      let savedBooking: Booking;
      let emailStatus: EmailDeliveryResult | undefined;

      try {
        const res = await apiRequest<{ booking: Booking; emailStatus?: EmailDeliveryResult }>(
          '/api/bookings',
          {
            method: 'POST',
            token,
            body: {
              business_id: matchedShop.id,
              customer_name: trimmedName,
              phone: trimmedPhone,
              preferred_date: trimmedDate,
              message: trimmedMessage,
            },
          }
        );
        emailStatus = res.emailStatus;
        savedBooking = {
          ...res.booking,
          business_id: res.booking.business_id ?? matchedShop.id,
          business_name: res.booking.business_name || matchedShop.name,
          business_category: res.booking.business_category || matchedShop.category,
          business_area: res.booking.business_area || matchedShop.area,
          business_phone: res.booking.business_phone || matchedShop.phone,
        };
      } catch (apiErr) {
        const errMsg = apiErr instanceof Error ? apiErr.message : '';
        const isMissingOnServer =
          /does not exist|not found|valid business id|invalid business id|failed to fetch|network/i.test(
            errMsg
          );

        // If this shop exists in localStorage/live state (e.g. registered locally or after DB reset),
        // persist the request directly in localStorage instead of failing with "Selected business does not exist."
        if (isMissingOnServer) {
          savedBooking = {
            id: createShopId(),
            business_id: String(matchedShop.id),
            business_name: matchedShop.name,
            business_category: matchedShop.category,
            business_area: matchedShop.area,
            business_phone: matchedShop.phone,
            customer_id: user.id,
            customer_name: trimmedName,
            phone: trimmedPhone,
            preferred_date: trimmedDate,
            message: trimmedMessage,
            status: 'Pending',
            created_at: new Date().toISOString(),
          };
        } else {
          throw apiErr;
        }
      }

      // Persist request to localStorage alongside shops BEFORE triggering the success overlay
      saveBookingToStorage(savedBooking);

      const receipt: RequestReceiptData = {
        requestId: formatRequestId(savedBooking.id),
        shopName: matchedShop.name,
        ownerName: matchedShop.owner_name || 'Local Business Owner',
        serviceRequested: trimmedMessage
          ? `${matchedShop.category} · ${trimmedMessage}`
          : matchedShop.category,
        preferredSlot: trimmedDate || undefined,
        submittedAtIst: formatIstReceiptTimestamp(savedBooking.created_at || new Date()),
      };

      // Reset/clear all request form fields automatically after successful save
      setCustomerName(user.name);
      setPhone('');
      setPreferredDate('');
      setMessage('');

      // Trigger the full-screen PhonePe/Google Pay-style confirmation overlay
      onBookingCreated(savedBooking, receipt, emailStatus);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit booking request.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReviewSubmit(event: FormEvent) {
    event.preventDefault();
    if (!token || !user || user.role !== 'customer') {
      onRequireCustomerAuth();
      return;
    }

    const trimmedComment = reviewComment.trim();
    if (!trimmedComment) {
      setReviewError('Please write a short review comment.');
      return;
    }

    // Single source of truth lookup across live state + localStorage (String() ID match)
    const matchedShop = getShopById(liveBusiness.id, allShops) ?? getShopById(business.id, allShops);
    if (!matchedShop) {
      setReviewError('Selected business does not exist.');
      return;
    }

    setReviewError(null);
    setSubmittingReview(true);

    try {
      let createdReview: Review;
      let nextMergedReviews: Review[];
      let averageRating: number | null;
      let reviewCount: number;

      try {
        const res = await apiRequest<{
          review: Review;
          average_rating: number | null;
          review_count: number;
        }>(`/api/businesses/${encodeURIComponent(String(matchedShop.id))}/reviews`, {
          method: 'POST',
          token,
          body: {
            rating: reviewRating,
            comment: trimmedComment,
          },
        });
        createdReview = res.review;
        saveReviewToStorage(createdReview);
        nextMergedReviews = mergeReviews([createdReview], reviews);
        const stats = calculateShopRating(nextMergedReviews);
        averageRating = stats.average_rating ?? res.average_rating;
        reviewCount = Math.max(stats.review_count, res.review_count);
      } catch (apiErr) {
        const errMsg = apiErr instanceof Error ? apiErr.message : '';
        const isMissingOnServer =
          /does not exist|not found|valid business id|invalid business id|failed to fetch|network/i.test(
            errMsg
          );

        if (!isMissingOnServer) {
          throw apiErr;
        }

        // Persist review in localStorage for locally registered shops and recalculate rating immediately
        createdReview = {
          id: createShopId(),
          business_id: String(matchedShop.id),
          customer_id: user.id,
          customer_name: user.name,
          rating: reviewRating,
          comment: trimmedComment,
          created_at: new Date().toISOString(),
        };
        saveReviewToStorage(createdReview);
        nextMergedReviews = mergeReviews([createdReview], reviews);
        const stats = calculateShopRating(nextMergedReviews);
        averageRating = stats.average_rating;
        reviewCount = stats.review_count;
      }

      setReviews(nextMergedReviews);
      setLiveBusiness((prev) => ({
        ...prev,
        average_rating: averageRating,
        review_count: reviewCount,
      }));
      setReviewComment('');
      setReviewRating(5);
      onReviewAdded(averageRating, reviewCount);
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Could not submit review.');
    } finally {
      setSubmittingReview(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-business-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-lg w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        {/* Shop Banner Image */}
        <div className="relative h-52 sm:h-60 bg-slate-100 border-b border-slate-200 overflow-hidden">
          <ShopImage
            src={liveBusiness.shop_image}
            category={liveBusiness.category}
            alt={`${liveBusiness.name} shop banner`}
            className="w-full h-full object-cover"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close business details"
            className="absolute top-3 right-3 p-2 bg-white/95 text-slate-700 hover:text-slate-900 rounded-lg shadow-sm transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 border-b border-slate-200">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-3">
              <h2 id="modal-business-title" className="text-xl font-bold text-slate-900">
                {liveBusiness.name}
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-bold tracking-wide border whitespace-nowrap ${
                  isOpen
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-red-50 text-red-700 border-red-200'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${isOpen ? 'bg-emerald-600' : 'bg-red-600'}`}
                  aria-hidden="true"
                />
                {statusSummary.badgeLabel}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
              <span>{liveBusiness.category}</span>
              <span aria-hidden="true">·</span>
              <span>{liveBusiness.area}</span>
              {liveBusiness.review_count > 0 && liveBusiness.average_rating !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-800 tabular-nums">
                    <Star className="w-4 h-4 fill-amber-400 text-amber-500" aria-hidden="true" />
                    {liveBusiness.average_rating.toFixed(1)} ({liveBusiness.review_count}{' '}
                    {liveBusiness.review_count === 1 ? 'review' : 'reviews'})
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Owner Profile Picture & Name */}
          <div className="flex items-center gap-2.5 shrink-0">
            <OwnerAvatar
              src={liveBusiness.owner_profile_image}
              name={liveBusiness.owner_name || 'Business Owner'}
              sizeClass="w-10 h-10"
            />
            <div className="text-xs">
              <p className="text-slate-500">Managed by</p>
              <p className="font-semibold text-slate-900">
                {liveBusiness.owner_name || 'Business Owner'}
              </p>
            </div>
          </div>
        </div>

        {/* Business Details */}
        <div className="p-6 space-y-8">
          <div className="space-y-4">
            <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
              {liveBusiness.description}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-4 border-y border-slate-200 text-sm">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-slate-500 text-xs font-medium">
                  <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Location</span>
                </div>
                <p className="text-slate-900 font-medium">{liveBusiness.area}</p>
              </div>

              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-slate-500 text-xs font-medium">
                  <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Contact Phone</span>
                </div>
                <p className="text-slate-900 font-mono tabular-nums text-xs sm:text-sm">
                  {liveBusiness.phone}
                </p>
              </div>

              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-slate-500 text-xs font-medium">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Today ({statusSummary.todayDayLabel})</span>
                </div>
                <p className="text-slate-900 tabular-nums text-xs sm:text-sm font-medium">
                  {hoursLabel}
                </p>
                <p
                  className={`text-xs font-medium ${
                    isOpen ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {statusSummary.statusDetail}
                </p>
                <button
                  type="button"
                  onClick={() => setShowWeeklyHours((prev) => !prev)}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  {showWeeklyHours ? 'Hide weekly hours' : 'View weekly hours'}
                </button>
              </div>
            </div>

            {showWeeklyHours && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2">
                <p className="text-xs font-semibold text-slate-700">
                  Weekly Operating Hours (IST)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
                  {statusSummary.weeklySchedule.map((row) => (
                    <div
                      key={row.dayKey}
                      className={`flex items-center justify-between py-1 px-2 rounded ${
                        row.isToday ? 'bg-blue-50 font-semibold text-blue-900' : 'text-slate-700'
                      }`}
                    >
                      <span>
                        {row.dayLabel}
                        {row.isToday ? ' (Today)' : ''}
                      </span>
                      <span
                        className={`tabular-nums ${
                          row.closed ? 'text-red-700 font-medium' : ''
                        }`}
                      >
                        {row.hoursText}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Request Service / Book Slot Section */}
          <div className="space-y-4">
            <h3 className="text-base font-bold text-slate-900">Request Service / Book Slot</h3>

            {!user || user.role !== 'customer' ? (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-slate-900">
                    {user?.role === 'owner'
                      ? 'Signed in as a Business Owner'
                      : 'Sign in as a Customer to book a slot'}
                  </p>
                  <p className="text-xs text-slate-600">
                    Service requests are linked to a Customer account so you can track approval
                    status.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onRequireCustomerAuth}
                  className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Sign In as Customer
                </button>
              </div>
            ) : (
              <form onSubmit={handleBookingSubmit} className="space-y-4">
                {error && (
                  <div
                    role="alert"
                    className="p-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg"
                  >
                    {error}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="booking-name"
                      className="block text-sm font-medium text-slate-700"
                    >
                      Your Name
                    </label>
                    <input
                      id="booking-name"
                      type="text"
                      required
                      maxLength={100}
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Full name"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="booking-phone"
                      className="block text-sm font-medium text-slate-700"
                    >
                      Phone Number
                    </label>
                    <input
                      id="booking-phone"
                      type="tel"
                      required
                      maxLength={30}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98XXX XXXXX"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="booking-datetime"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Preferred Date &amp; Time
                  </label>
                  <input
                    id="booking-datetime"
                    type="text"
                    required
                    maxLength={100}
                    value={preferredDate}
                    onChange={(e) => setPreferredDate(e.target.value)}
                    placeholder="e.g. Tomorrow at 11:00 AM IST"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="booking-message"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Short Message
                  </label>
                  <textarea
                    id="booking-message"
                    rows={3}
                    required
                    maxLength={600}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Briefly describe what service or slot you need..."
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors"
                  >
                    {submitting ? 'Sending...' : 'Submit Request'}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Customer Reviews Section */}
          <div className="pt-6 border-t border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Customer Reviews{' '}
                <span className="text-sm font-normal text-slate-500 tabular-nums">
                  ({reviews.length})
                </span>
              </h3>
            </div>

            {user?.role === 'customer' && (
              <form
                onSubmit={handleReviewSubmit}
                className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">Rate this shop</span>
                  <div className="flex items-center gap-1" role="group" aria-label="Star rating">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setReviewRating(star)}
                        aria-label={`${star} star${star === 1 ? '' : 's'}`}
                        className="p-1 rounded hover:bg-slate-200/70 transition-colors"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            star <= reviewRating
                              ? 'fill-amber-400 text-amber-500'
                              : 'text-slate-300'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>

                {reviewError && (
                  <p role="alert" className="text-xs text-red-700">
                    {reviewError}
                  </p>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    required
                    maxLength={400}
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder="Share your experience with this service..."
                    className="flex-1 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="submit"
                    disabled={submittingReview}
                    className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    {submittingReview ? 'Posting...' : 'Post Review'}
                  </button>
                </div>
              </form>
            )}

            {loadingReviews ? (
              <p className="text-sm text-slate-500">Loading reviews...</p>
            ) : reviews.length === 0 ? (
              <p className="text-sm text-slate-500">No customer reviews yet.</p>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {reviews.map((review) => (
                  <div key={review.id} className="p-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {review.customer_name}
                      </span>
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-800 tabular-nums">
                          <Star
                            className="w-3.5 h-3.5 fill-amber-400 text-amber-500"
                            aria-hidden="true"
                          />
                          {review.rating}.0
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {new Date(review.created_at).toLocaleDateString('en-IN')}
                        </span>
                      </div>
                    </div>
                    <p className="text-sm text-slate-600 leading-relaxed">{review.comment}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
