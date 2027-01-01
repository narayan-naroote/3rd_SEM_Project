import { useState, type FormEvent } from 'react';
import { Star, X } from 'lucide-react';
import { apiRequest } from '../utils/api';
import { saveReviewToStorage } from '../utils/reviewStorage';
import type { Booking, Review, ShopId } from '../types/marketplace';

interface CustomerReviewModalProps {
  booking: Booking;
  token: string;
  onClose: () => void;
  onSubmitted: (
    review: Review,
    businessId: ShopId,
    averageRating: number | null,
    reviewCount: number
  ) => void;
}

/**
 * Modal enabling a customer to submit a 1–5 star rating and short comment
 * for a completed service booking.
 */
export function CustomerReviewModal({
  booking,
  token,
  onClose,
  onSubmitted,
}: CustomerReviewModalProps) {
  const [rating, setRating] = useState<number>(5);
  const [hovered, setHovered] = useState<number>(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!comment.trim()) {
      setError('Please write a short comment about your experience.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{
        review: Review;
        average_rating: number | null;
        review_count: number;
      }>(`/api/businesses/${encodeURIComponent(String(booking.business_id))}/reviews`, {
        method: 'POST',
        token,
        body: { rating, comment: comment.trim() },
      });

      saveReviewToStorage(res.review);
      onSubmitted(res.review, booking.business_id, res.average_rating, res.review_count);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit your review right now.');
    } finally {
      setSubmitting(false);
    }
  }

  const displayRating = hovered || rating;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rate-review-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-md overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div className="space-y-0.5">
            <h3 id="rate-review-title" className="text-base font-bold text-slate-900">
              Rate &amp; Review Service
            </h3>
            <p className="text-xs text-slate-600">{booking.business_name}</p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close review modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          {error && (
            <div
              role="alert"
              className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg"
            >
              {error}
            </div>
          )}

          <div className="space-y-2 text-center">
            <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
              Your Rating
            </p>
            <div className="flex items-center justify-center gap-1.5" role="group" aria-label="Star rating">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setRating(value)}
                  onMouseEnter={() => setHovered(value)}
                  onMouseLeave={() => setHovered(0)}
                  aria-label={`Rate ${value} star${value === 1 ? '' : 's'}`}
                  aria-pressed={rating === value}
                  className="p-1 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <Star
                    className={`w-8 h-8 transition-colors ${
                      value <= displayRating
                        ? 'fill-amber-400 text-amber-500'
                        : 'text-slate-300 hover:text-amber-300'
                    }`}
                  />
                </button>
              ))}
            </div>
            <p className="text-xs font-medium text-slate-700">
              {rating === 5
                ? 'Excellent service'
                : rating === 4
                  ? 'Very good'
                  : rating === 3
                    ? 'Good experience'
                    : rating === 2
                      ? 'Could be better'
                      : 'Poor experience'}
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="customer-review-comment" className="block text-sm font-medium text-slate-700">
              Review Comment
            </label>
            <textarea
              id="customer-review-comment"
              rows={3}
              required
              maxLength={400}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Share how punctual, helpful, and reliable the service was..."
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <p className="text-[11px] text-slate-400 text-right tabular-nums">
              {comment.length}/400
            </p>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors"
            >
              {submitting ? 'Submitting...' : 'Submit Review'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
