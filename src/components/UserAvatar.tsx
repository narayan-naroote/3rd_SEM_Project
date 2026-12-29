import { useEffect, useState } from 'react';
import {
  getDefaultAvatarForRole,
  resolveUserAvatar,
  type AuthUser,
} from '../types/marketplace';

interface UserAvatarProps {
  user?: Pick<AuthUser, 'name' | 'role' | 'profile_image'> | null;
  src?: string | null;
  name?: string;
  role?: 'customer' | 'owner';
  sizeClass?: string;
  className?: string;
}

/**
 * Circular avatar component guaranteed never to render a broken image or empty circle.
 * Falls back cleanly to the role-specific default SVG avatar (/defaults/avatar-customer.svg
 * or /defaults/avatar-owner.svg).
 */
export function UserAvatar({
  user,
  src,
  name,
  role,
  sizeClass = 'w-10 h-10',
  className = '',
}: UserAvatarProps) {
  const effectiveRole = user?.role ?? role ?? 'customer';
  const effectiveName = user?.name ?? name ?? (effectiveRole === 'owner' ? 'Business Owner' : 'Customer');
  const defaultSrc = getDefaultAvatarForRole(effectiveRole);
  const resolvedSrc = src !== undefined ? src || defaultSrc : resolveUserAvatar(user);

  const [imgSrc, setImgSrc] = useState<string>(resolvedSrc);

  useEffect(() => {
    setImgSrc(resolvedSrc);
  }, [resolvedSrc]);

  return (
    <img
      src={imgSrc}
      alt={effectiveName}
      referrerPolicy="no-referrer"
      onError={() => {
        if (imgSrc !== defaultSrc) {
          setImgSrc(defaultSrc);
        }
      }}
      className={`${sizeClass} rounded-full object-cover object-top border border-slate-200 shrink-0 bg-slate-100 ${className}`}
    />
  );
}
