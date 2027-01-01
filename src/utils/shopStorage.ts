import {
  SEED_MEDIA_BY_SHOP_NAME,
  getCategoryBackupSvg,
  pickFallbackOwnerAvatar,
  pickFallbackShopImage,
} from '../data/mediaCatalog';
import { SEED_DEMO_HOURS_BY_SHOP_NAME } from '../data/seedDemoHours';
import {
  DEFAULT_OWNER_AVATAR,
  type Business,
  type ShopId,
} from '../types/marketplace';

/**
 * Consistent localStorage key used to persist all shops across tab/browser restarts.
 */
export const LOCAL_MARKETPLACE_SHOPS_KEY = 'local_marketplace_shops';

/**
 * Always compares shop/entity IDs as strings so numeric SQLite IDs (e.g. 16)
 * and string local IDs (e.g. "1766325412891" or UUIDs) always match reliably.
 */
export function idsMatch(a: ShopId | null | undefined, b: ShopId | null | undefined): boolean {
  if (a === null || a === undefined || b === null || b === undefined) return false;
  return String(a) === String(b);
}

/**
 * Generates a unique, consistent string ID for newly registered shops saved locally.
 */
export function createShopId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return String(Date.now());
}

/**
 * Single source of truth shop lookup across live React state and localStorage['local_marketplace_shops'].
 * Never reads from static/hardcoded seed arrays and always compares IDs via String().
 */
export function getShopById(
  id: ShopId | null | undefined,
  liveShops?: Business[]
): Business | undefined {
  if (id === null || id === undefined) return undefined;
  const target = String(id);

  if (liveShops && liveShops.length > 0) {
    const matchInState = liveShops.find((shop) => String(shop.id) === target);
    if (matchInState) return matchInState;
  }

  const stored = loadShopsFromStorage();
  if (stored && stored.length > 0) {
    return stored.find((shop) => String(shop.id) === target);
  }

  return undefined;
}

/**
 * Upgrades any previously cached shops in localStorage that still reference the old repeated
 * default owner avatar or SVG/duplicated placeholder shop photos, while preserving all
 * user-registered shops and custom uploaded images.
 */
export function migrateLegacyStoredShops(shops: Business[]): {
  shops: Business[];
  changed: boolean;
} {
  let changed = false;
  const usedShopImages: string[] = [];
  const usedOwnerAvatars: string[] = [];

  const updated = shops.map((shop, idx) => {
    const seedMedia = SEED_MEDIA_BY_SHOP_NAME[shop.name];
    const seedHours = SEED_DEMO_HOURS_BY_SHOP_NAME[shop.name];
    let nextShopImage = shop.shop_image;
    let nextOwnerAvatar = shop.owner_profile_image;
    let nextOwnerName = shop.owner_name;
    let nextOpenTime = shop.open_time;
    let nextCloseTime = shop.close_time;

    // Preserve custom user uploads (Base64 data URLs or /uploads/ files)
    const isCustomShopImage =
      nextShopImage?.startsWith('data:') || nextShopImage?.startsWith('/uploads/');
    const isCustomOwnerAvatar =
      nextOwnerAvatar?.startsWith('data:') || nextOwnerAvatar?.startsWith('/uploads/');

    if (seedMedia) {
      if (
        !isCustomShopImage &&
        (!nextShopImage ||
          nextShopImage.startsWith('/defaults/') ||
          (shop.name === 'BuildRight Hardware' &&
            nextShopImage === '/src/assets/images/shop_electrical_hardware_1797527270376.jpg'))
      ) {
        nextShopImage = seedMedia.shopImage;
        changed = true;
      }

      if (
        !isCustomOwnerAvatar &&
        (!nextOwnerAvatar ||
          (shop.name !== 'Shree Ganesh Electricals' && nextOwnerAvatar === DEFAULT_OWNER_AVATAR))
      ) {
        nextOwnerAvatar = seedMedia.ownerAvatar;
        changed = true;
      }

      if (!nextOwnerName || (shop.name !== 'Shree Ganesh Electricals' && nextOwnerName === 'Rajesh Kulkarni')) {
        nextOwnerName = seedMedia.ownerDisplayName;
        changed = true;
      }
    } else {
      if (!isCustomShopImage && (!nextShopImage || nextShopImage === '/defaults/shop-default.svg')) {
        nextShopImage = pickFallbackShopImage(shop.category, usedShopImages);
        changed = true;
      }
      if (!isCustomOwnerAvatar && (!nextOwnerAvatar || nextOwnerAvatar === DEFAULT_OWNER_AVATAR)) {
        nextOwnerAvatar = pickFallbackOwnerAvatar(usedOwnerAvatars, idx);
        changed = true;
      }
    }

    let nextWeeklyHours = shop.weekly_hours;
    if (seedHours) {
      const missingHours = !nextOpenTime || !nextCloseTime;
      const matchesLegacyDefault =
        nextOpenTime === seedHours.legacyOpenTime &&
        nextCloseTime === seedHours.legacyCloseTime &&
        (seedHours.open_time !== seedHours.legacyOpenTime ||
          seedHours.close_time !== seedHours.legacyCloseTime);

      if (missingHours || matchesLegacyDefault) {
        nextOpenTime = seedHours.open_time;
        nextCloseTime = seedHours.close_time;
        changed = true;
      }

      if (!nextWeeklyHours) {
        nextWeeklyHours = seedHours.weekly_hours;
        changed = true;
      }
    }

    usedShopImages.push(nextShopImage);
    usedOwnerAvatars.push(nextOwnerAvatar);

    // Ensure no legacy hardcoded `status` property survives in cached localStorage records
    const { status: _legacyStatus, ...cleanShop } = shop as Business & { status?: unknown };
    if (_legacyStatus !== undefined) {
      changed = true;
    }

    return {
      ...cleanShop,
      open_time: nextOpenTime,
      close_time: nextCloseTime,
      weekly_hours: nextWeeklyHours ?? null,
      shop_image: nextShopImage,
      owner_profile_image: nextOwnerAvatar,
      owner_name: nextOwnerName,
    };
  });

  return { shops: updated, changed };
}

/**
 * Loads the persisted array of shops from localStorage.
 * Returns null if localStorage has never been initialized (so caller can seed defaults).
 */
export function loadShopsFromStorage(): Business[] | null {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(LOCAL_MARKETPLACE_SHOPS_KEY);
    if (raw === null) {
      return null;
    }

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return null;
    }

    return parsed as Business[];
  } catch (err) {
    console.warn('[Storage] Failed to parse local_marketplace_shops:', err);
    return null;
  }
}

/**
 * Persists the complete shops array to localStorage under 'local_marketplace_shops'.
 * Safely handles QuotaExceededError by falling back to stripping oversized Base64 images
 * so shop records themselves are never lost.
 */
export function saveShopsToStorage(shops: Business[]): boolean {
  if (typeof window === 'undefined' || !window.localStorage) {
    return false;
  }

  try {
    window.localStorage.setItem(LOCAL_MARKETPLACE_SHOPS_KEY, JSON.stringify(shops));
    return true;
  } catch (err) {
    console.warn('[Storage] Quota exceeded or failed saving full shop list, compacting images:', err);

    try {
      const usedAvatars: string[] = [];
      const compacted = shops.map((shop, idx) => {
        const nextShopImg =
          shop.shop_image && shop.shop_image.startsWith('data:') && shop.shop_image.length > 40_000
            ? getCategoryBackupSvg(shop.category)
            : shop.shop_image || getCategoryBackupSvg(shop.category);
        const nextOwnerImg =
          shop.owner_profile_image &&
          shop.owner_profile_image.startsWith('data:') &&
          shop.owner_profile_image.length > 20_000
            ? pickFallbackOwnerAvatar(usedAvatars, idx)
            : shop.owner_profile_image || pickFallbackOwnerAvatar(usedAvatars, idx);
        usedAvatars.push(nextOwnerImg);
        return {
          ...shop,
          shop_image: nextShopImg,
          owner_profile_image: nextOwnerImg,
        };
      });
      window.localStorage.setItem(LOCAL_MARKETPLACE_SHOPS_KEY, JSON.stringify(compacted));
      return true;
    } catch (retryErr) {
      console.error('[Storage] Unable to save shops to localStorage even after compacting:', retryErr);
      return false;
    }
  }
}

/**
 * Compresses an uploaded image File into a compact JPEG Base64 data URL so it can be
 * persisted safely inside localStorage without throwing QuotaExceededError.
 */
export function compressImageToDataUrl(
  file: File,
  maxWidth = 640,
  quality = 0.7
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image file.'));
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) {
        reject(new Error('Empty image data.'));
        return;
      }

      const img = new Image();
      img.onerror = () => resolve(rawDataUrl);
      img.onload = () => {
        try {
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const targetWidth = Math.max(1, Math.round(img.width * scale));
          const targetHeight = Math.max(1, Math.round(img.height * scale));

          const canvas = document.createElement('canvas');
          canvas.width = targetWidth;
          canvas.height = targetHeight;

          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }

          ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
          const compressed = canvas.toDataURL('image/jpeg', quality);
          resolve(compressed);
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

const MAX_OPTIMIZED_SHOP_BYTES = 2 * 1024 * 1024;
const SKIP_REENCODE_BYTES = 180 * 1024;

/**
 * Resizes and compresses a shop image File into a compact WebP (or JPEG fallback) File
 * before uploading, keeping strong visual quality while staying well under 2 MB.
 * Uses an object URL instead of FileReader Base64 to avoid extra memory/CPU spikes.
 */
export async function compressImageToFile(
  file: File,
  options: {
    maxWidth?: number;
    maxHeight?: number;
    quality?: number;
    maxBytes?: number;
  } = {}
): Promise<File> {
  const maxWidth = options.maxWidth ?? 1024;
  const maxHeight = options.maxHeight ?? 1024;
  const baseQuality = options.quality ?? 0.8;
  const maxBytes = options.maxBytes ?? MAX_OPTIMIZED_SHOP_BYTES;

  // Fast path: already small JPEG/WebP within byte budget
  if (
    file.size <= SKIP_REENCODE_BYTES &&
    (file.type === 'image/webp' || file.type === 'image/jpeg')
  ) {
    return file;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image file.'));
      el.src = objectUrl;
    });

    const widthScale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
    const heightScale = img.naturalHeight > maxHeight ? maxHeight / img.naturalHeight : 1;
    const scale = Math.min(widthScale, heightScale, 1);
    const targetWidth = Math.max(1, Math.round(img.naturalWidth * scale));
    const targetHeight = Math.max(1, Math.round(img.naturalHeight * scale));

    // If image already fits within target dimensions and is small, skip re-encoding
    if (scale === 1 && file.size <= SKIP_REENCODE_BYTES) {
      return file;
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const encode = (mime: string, q: number): Promise<Blob | null> =>
      new Promise((resolve) => canvas.toBlob(resolve, mime, q));

    // Try WebP first (smallest at equivalent quality), fall back to JPEG if unsupported
    const candidates: Array<{ mime: string; ext: string }> = [
      { mime: 'image/webp', ext: '.webp' },
      { mime: 'image/jpeg', ext: '.jpg' },
    ];
    const qualitySteps = [baseQuality, Math.max(0.55, baseQuality - 0.14), 0.55];

    let bestBlob: Blob | null = null;
    let bestExt = '.jpg';

    for (const candidate of candidates) {
      for (const q of qualitySteps) {
        const blob = await encode(candidate.mime, q);
        if (!blob || blob.size === 0 || (candidate.mime === 'image/webp' && blob.type !== 'image/webp')) {
          break;
        }
        bestBlob = blob;
        bestExt = candidate.ext;
        if (blob.size <= maxBytes) break;
      }
      if (bestBlob && bestBlob.size <= maxBytes) break;
    }

    if (!bestBlob) return file;
    // Keep original if it was already smaller AND within maxBytes
    if (bestBlob.size >= file.size && file.size <= maxBytes) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'shop-photo';
    return new File([bestBlob], `${baseName}${bestExt}`, {
      type: bestBlob.type || (bestExt === '.webp' ? 'image/webp' : 'image/jpeg'),
      lastModified: Date.now(),
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Filters a shop list client-side matching search text, category, and live IST Open status.
 */
export function filterShopsClient(
  shops: Business[],
  options: {
    search?: string;
    category?: string;
    openNowOnly?: boolean;
    now?: Date;
    isOpenFn: (
      openTime: string,
      closeTime: string,
      now?: Date,
      weeklyHours?: Business['weekly_hours']
    ) => boolean;
  }
): Business[] {
  const query = (options.search || '').trim().toLowerCase();
  const category = (options.category || 'All').trim();
  const now = options.now ?? new Date();

  return shops.filter((shop) => {
    if (category && category !== 'All' && shop.category !== category) {
      return false;
    }

    if (query.length > 0) {
      const haystacks = [shop.name, shop.category, shop.area, shop.description, shop.owner_name || ''];
      if (!haystacks.some((text) => text.toLowerCase().includes(query))) {
        return false;
      }
    }

    if (
      options.openNowOnly &&
      !options.isOpenFn(shop.open_time, shop.close_time, now, shop.weekly_hours)
    ) {
      return false;
    }

    return true;
  });
}
