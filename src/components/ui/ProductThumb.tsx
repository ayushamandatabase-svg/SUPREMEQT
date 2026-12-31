import { useState } from 'react';
import { Package } from 'lucide-react';
import type { ProductImage } from '../../types';

export function ProductThumb({
  imageId,
  imageUrl,
  imagesById,
  alt,
  className = 'w-16 h-16',
  iconClassName = 'w-6 h-6',
}: {
  imageId?: string;
  imageUrl?: string;
  imagesById: Record<string, ProductImage>;
  alt: string;
  className?: string;
  iconClassName?: string;
}) {
  const [failed, setFailed] = useState(false);
  const src = (imageId && imagesById[imageId]?.dataUrl) || imageUrl || '';

  if (!src || failed) {
    return (
      <div
        className={`${className} rounded-xl bg-gradient-to-br from-[#F4EFEF] to-[#EBE3E5] border border-[#E5DFE0] flex items-center justify-center text-[#7C7073] shrink-0`}
        aria-label={alt}
      >
        <Package className={iconClassName} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} rounded-xl object-cover bg-white border border-[#E5DFE0] shrink-0`}
    />
  );
}
