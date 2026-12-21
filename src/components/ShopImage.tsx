import { useEffect, useState } from 'react';
import { getCategoryBackupSvg } from '../data/mediaCatalog';

interface ShopImageProps {
  src?: string | null;
  category: string;
  alt: string;
  className?: string;
}

/**
 * Shop storefront photo component with automatic category-matched SVG backup fallback on error.
 */
export function ShopImage({ src, category, alt, className = 'w-full h-full object-cover' }: ShopImageProps) {
  const categoryBackup = getCategoryBackupSvg(category);
  const [currentSrc, setCurrentSrc] = useState<string>(src || categoryBackup);

  useEffect(() => {
    setCurrentSrc(src || categoryBackup);
  }, [src, categoryBackup]);

  return (
    <img
      src={currentSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => {
        if (currentSrc !== categoryBackup) {
          setCurrentSrc(categoryBackup);
        } else if (currentSrc !== '/defaults/shop-default.svg') {
          setCurrentSrc('/defaults/shop-default.svg');
        }
      }}
      className={className}
    />
  );
}
