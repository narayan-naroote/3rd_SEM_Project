import { useEffect, useState } from 'react';
import { getOwnerInitials } from '../data/mediaCatalog';

interface OwnerAvatarProps {
  src?: string | null;
  name?: string;
  sizeClass?: string;
  className?: string;
}

const AVATAR_BG_PALETTE = [
  'bg-blue-100 text-blue-800 border-blue-200',
  'bg-emerald-100 text-emerald-800 border-emerald-200',
  'bg-amber-100 text-amber-800 border-amber-200',
  'bg-violet-100 text-violet-800 border-violet-200',
  'bg-rose-100 text-rose-800 border-rose-200',
  'bg-teal-100 text-teal-800 border-teal-200',
] as const;

function getPaletteClass(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_BG_PALETTE[hash % AVATAR_BG_PALETTE.length];
}

/**
 * Circular Owner Profile Avatar component.
 * - Uses object-cover + object-top (object-position: top center) so faces are never awkwardly cropped
 * - On image error (or missing src), cleanly renders a styled initials avatar (e.g. "RK") instead of a broken image icon
 */
export function OwnerAvatar({
  src,
  name = 'Business Owner',
  sizeClass = 'w-7 h-7',
  className = '',
}: OwnerAvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const initials = getOwnerInitials(name);

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={name}
        title={name}
        className={`${sizeClass} rounded-full border flex items-center justify-center font-bold text-[10px] tracking-tight shrink-0 select-none ${getPaletteClass(
          name
        )} ${className}`}
      >
        {initials}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} rounded-full object-cover object-top border border-slate-200 shrink-0 bg-slate-100 ${className}`}
    />
  );
}
