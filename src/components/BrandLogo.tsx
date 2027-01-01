import { useId } from 'react';

interface BrandLogoMarkProps {
  className?: string;
  title?: string;
}

/**
 * Crisp SVG brand mark for LOCORA: a location map pin creatively combined
 * with a neighborhood storefront icon in the navbar's blue/slate/white theme.
 */
export function BrandLogoMark({
  className = 'w-9 h-9',
  title = 'LOCORA',
}: BrandLogoMarkProps) {
  const uid = useId().replace(/:/g, '');
  const pinGradId = `locora-pin-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      role="img"
      aria-label={title}
      className={className}
    >
      <defs>
        <linearGradient id={pinGradId} x1="14" y1="6" x2="50" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#1E40AF" />
        </linearGradient>
      </defs>

      {/* Subtle anchor shadow below pin tip */}
      <ellipse cx="32" cy="57.5" rx="10.5" ry="3" fill="#1D4ED8" fillOpacity="0.22" />

      {/* Sculpted location map pin */}
      <path
        d="M32 5C19.297 5 9 15.14 9 27.648C9 42.345 27.772 54.687 30.892 56.634C31.572 57.058 32.428 57.058 33.108 56.634C36.228 54.687 55 42.345 55 27.648C55 15.14 44.703 5 32 5Z"
        fill={`url(#${pinGradId})`}
      />

      {/* Crisp white inner disc framing the storefront */}
      <circle cx="32" cy="27.5" r="14.8" fill="#FFFFFF" />

      {/* Storefront building body */}
      <rect x="22.5" y="26.5" width="19" height="10.5" rx="1.5" fill="#1E3A8A" />

      {/* Welcoming doorway */}
      <path
        d="M29.2 37V31.5C29.2 30.672 29.872 30 30.7 30H33.3C34.128 30 34.8 30.672 34.8 31.5V37H29.2Z"
        fill="#FFFFFF"
      />

      {/* Shop windows */}
      <rect x="24.5" y="29.6" width="3.1" height="3.1" rx="0.6" fill="#BFDBFE" />
      <rect x="36.4" y="29.6" width="3.1" height="3.1" rx="0.6" fill="#BFDBFE" />

      {/* Storefront base ledge */}
      <rect x="21" y="36.4" width="22" height="1.8" rx="0.9" fill="#1D4ED8" />

      {/* Striped shop awning */}
      <path
        d="M21 25.8L23.4 20.6C23.69 19.97 24.32 19.57 25.01 19.57H38.99C39.68 19.57 40.31 19.97 40.6 20.6L43 25.8H21Z"
        fill="#2563EB"
      />
      <path d="M26.5 19.57L25.4 25.8H28.8L29.4 19.57H26.5Z" fill="#FFFFFF" fillOpacity="0.92" />
      <path d="M34.6 19.57L35.2 25.8H38.6L37.5 19.57H34.6Z" fill="#FFFFFF" fillOpacity="0.92" />

      {/* Scalloped awning front edge */}
      <path
        d="M21 25.8C21 27.15 22.25 28.2 23.75 28.2C25.25 28.2 26.5 27.15 26.5 25.8C26.5 27.15 27.72 28.2 29.25 28.2C30.78 28.2 32 27.15 32 25.8C32 27.15 33.22 28.2 34.75 28.2C36.28 28.2 37.5 27.15 37.5 25.8C37.5 27.15 38.75 28.2 40.25 28.2C41.75 28.2 43 27.15 43 25.8H21Z"
        fill="#1D4ED8"
      />
      <path d="M26.5 25.8C26.5 27.15 27.72 28.2 29.25 28.2C30.78 28.2 32 27.15 32 25.8H26.5Z" fill="#FFFFFF" />
      <path d="M37.5 25.8C37.5 27.15 38.75 28.2 40.25 28.2C41.75 28.2 43 27.15 43 25.8H37.5Z" fill="#FFFFFF" />
    </svg>
  );
}

interface BrandLogoProps {
  /** 'full' shows icon + LOCORA, 'icon' shows mark only. */
  variant?: 'full' | 'icon' | 'responsive';
  size?: 'sm' | 'md' | 'lg';
  layout?: 'horizontal' | 'stacked';
  showTagline?: boolean;
  className?: string;
}

/**
 * Unified LOCORA brand identity styled in the exact navbar blue-700 / slate-900 palette
 * so the logo and name sit seamlessly inside the existing sticky navigation bar.
 */
export function BrandLogo({
  variant = 'full',
  size = 'md',
  layout = 'horizontal',
  showTagline = false,
  className = '',
}: BrandLogoProps) {
  const iconSizes = {
    sm: 'w-7 h-7',
    md: 'w-9 h-9',
    lg: layout === 'stacked' ? 'w-12 h-12' : 'w-10 h-10',
  };

  const titleSizes = {
    sm: 'text-sm',
    md: 'text-lg sm:text-xl',
    lg: 'text-2xl',
  };

  const isStacked = layout === 'stacked';

  return (
    <span
      className={`inline-flex ${
        isStacked ? 'flex-col items-center gap-2 text-center' : 'items-center gap-2 text-left'
      } shrink-0 select-none ${className}`}
    >
      <BrandLogoMark className={`${iconSizes[size]} shrink-0`} />

      {variant !== 'icon' && (
        <span className={`flex flex-col leading-none ${isStacked ? 'items-center' : 'items-start'}`}>
          <span
            className={`font-extrabold tracking-[0.06em] text-slate-900 ${titleSizes[size]} whitespace-nowrap`}
          >
            LOCORA
          </span>
          {showTagline && (
            <span className="mt-1 text-xs font-medium text-slate-500">
              Local Business Marketplace
            </span>
          )}
        </span>
      )}
    </span>
  );
}
