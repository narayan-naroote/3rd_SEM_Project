import type { Review, ShopId } from '../types/marketplace';

/**
 * Consistent localStorage key used to persist customer reviews alongside shops and bookings.
 */
export const LOCAL_MARKETPLACE_REVIEWS_KEY = 'local_marketplace_reviews';

/**
 * Loads all persisted reviews from localStorage.
 */
export function loadAllReviewsFromStorage(): Review[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(LOCAL_MARKETPLACE_REVIEWS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Review[]) : [];
  } catch (err) {
    console.warn('[Storage] Failed to parse local_marketplace_reviews:', err);
    return [];
  }
}

/**
 * Loads persisted reviews belonging to a specific shop (comparing IDs via String()).
 */
export function loadReviewsForShop(businessId: ShopId): Review[] {
  const target = String(businessId);
  return loadAllReviewsFromStorage().filter((review) => String(review.business_id) === target);
}

/**
 * Saves a review into localStorage under 'local_marketplace_reviews', deduplicating by string ID.
 */
export function saveReviewToStorage(review: Review): Review[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return [review];
  }

  const existing = loadAllReviewsFromStorage();
  const next = [review, ...existing.filter((item) => String(item.id) !== String(review.id))];
  window.localStorage.setItem(LOCAL_MARKETPLACE_REVIEWS_KEY, JSON.stringify(next));
  return next;
}

/**
 * Merges server reviews with locally persisted reviews for a shop, newest first.
 */
export function mergeReviews(serverReviews: Review[], localReviews: Review[]): Review[] {
  const byId = new Map<string, Review>();
  for (const local of localReviews) {
    byId.set(String(local.id), local);
  }
  for (const server of serverReviews) {
    byId.set(String(server.id), server);
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

/**
 * Recalculates average star rating (rounded to 1 decimal) and total review count from a review list.
 */
export function calculateShopRating(reviews: Review[]): {
  average_rating: number | null;
  review_count: number;
} {
  if (reviews.length === 0) {
    return { average_rating: null, review_count: 0 };
  }
  const total = reviews.reduce((sum, item) => sum + Number(item.rating || 0), 0);
  const average = Math.round((total / reviews.length) * 10) / 10;
  return {
    average_rating: average,
    review_count: reviews.length,
  };
}
