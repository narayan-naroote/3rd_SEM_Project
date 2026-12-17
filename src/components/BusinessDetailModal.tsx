import { useEffect, useState, type FormEvent } from 'react';
import { Clock, MapPin, Phone, Star, X } from 'lucide-react';
import { apiRequest } from '../utils/api';
import { formatOperatingHours, isBusinessOpenInIst } from '../utils/timeIst';
import {
  DEFAULT_OWNER_AVATAR,
  DEFAULT_SHOP_IMAGE,
  type AuthUser,
  type Booking,
  type Business,
  type Review,
} from '../types/marketplace';

interface BusinessDetailModalProps {
  business: Business;
  user: AuthUser | null;
  token: string | null;
  onClose: () => void;
  onRequireCustomerAuth: () => void;
  onBookingCreated: (booking: Booking) => void;
  onReviewAdded: (averageRating: number | null, reviewCount: number) => void;
}

/**
 * Modal displaying shop banner, owner avatar, full business details,
 * "Request Service / Book Slot" form, and Customer Reviews.
 */
export function BusinessDetailModal({
  business,
  user,
  token,
  onClose,
  onRequireCustomerAuth,
  onBookingCreated,
  onReviewAdded,
}: BusinessDetailModalProps) {
  const [liveBusiness, setLiveBusiness] = useState<Business>(business);
  const [nowTick, setNowTick] = useState(() => new Date());

  // Booking form state
  const [customerName, setCustomerName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState('');
  const [preferredDate, setPreferredDate] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Reviews state
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(true);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  // Refresh IST status every 60 seconds while modal is open
  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Fetch latest business details and reviews from backend
  useEffect(() => {
    let active = true;
    setLoadingReviews(true);

    Promise.all([
      apiRequest<{ business: Business }>(`/api/businesses/${business.id}`),
      apiRequest<{ reviews: Review[] }>(`/api/businesses/${business.id}/reviews`),
    ])
      .then(([bizRes, revRes]) => {
        if (!active) return;
        setLiveBusiness(bizRes.business);
        setReviews(revRes.reviews);
      })
      .catch(() => {
        if (active) setReviews([]);
      })
      .finally(() => {
        if (active) setLoadingReviews(false);
      });

    return () => {
      active = false;
    };
  }, [business.id]);

  const isOpen = isBusinessOpenInIst(liveBusiness.open_time, liveBusiness.close_time, nowTick);
  const hoursLabel = formatOperatingHours(liveBusiness.open_time, liveBusiness.close_time);

  async function handleBookingSubmit(event: FormEvent) {
    event.preventDefault();
    if (!token || !user || user.role !== 'customer') {
      onRequireCustomerAuth();
      return;
    }

    setError(null);
    setSuccessMessage(null);
    setSubmitting(true);

    try {
      const res = await apiRequest<{ booking: Booking }>('/api/bookings', {
        method: 'POST',
        token,
        body: {
          business_id: liveBusiness.id,
          customer_name: customerName,
          phone,
          preferred_date: preferredDate,
          message,
        },
      });
      onBookingCreated(res.booking);
      setSuccessMessage('Your service request has been sent. You can track it in My Requests.');
      setPhone('');
      setPreferredDate('');
      setMessage('');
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

    setReviewError(null);
    setSubmittingReview(true);

    try {
      const res = await apiRequest<{
        review: Review;
        average_rating: number | null;
        review_count: number;
      }>(`/api/businesses/${liveBusiness.id}/reviews`, {
        method: 'POST',
        token,
        body: {
          rating: reviewRating,
          comment: reviewComment,
        },
      });
      setReviews((prev) => [res.review, ...prev]);
      setLiveBusiness((prev) => ({
        ...prev,
        average_rating: res.average_rating,
        review_count: res.review_count,
      }));
      setReviewComment('');
      setReviewRating(5);
      onReviewAdded(res.average_rating, res.review_count);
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
          <img
            src={liveBusiness.shop_image || DEFAULT_SHOP_IMAGE}
            alt={`${liveBusiness.name} shop banner`}
            referrerPolicy="no-referrer"
            onError={(e) => {
              if (!e.currentTarget.src.endsWith(DEFAULT_SHOP_IMAGE)) {
                e.currentTarget.src = DEFAULT_SHOP_IMAGE;
              }
            }}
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
                className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold border ${
                  isOpen
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-red-50 text-red-700 border-red-200'
                }`}
              >
                {isOpen ? 'Open now' : 'Closed now'}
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
            <img
              src={liveBusiness.owner_profile_image || DEFAULT_OWNER_AVATAR}
              alt={liveBusiness.owner_name || 'Shop Owner'}
              referrerPolicy="no-referrer"
              onError={(e) => {
                if (!e.currentTarget.src.endsWith(DEFAULT_OWNER_AVATAR)) {
                  e.currentTarget.src = DEFAULT_OWNER_AVATAR;
                }
              }}
              className="w-10 h-10 rounded-full object-cover border border-slate-200"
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
                  <span>Operating Hours</span>
                </div>
                <p className="text-slate-900 tabular-nums text-xs sm:text-sm font-medium">
                  {hoursLabel}
                </p>
              </div>
            </div>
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
                {successMessage && (
                  <div
                    role="status"
                    className="p-3 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg"
                  >
                    {successMessage}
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
