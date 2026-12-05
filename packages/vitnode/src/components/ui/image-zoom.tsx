import { LightboxImage } from "./lightbox";

/**
 * An image that opens full screen when clicked, growing from its place on the
 * page. Pinch, double-tap or scroll to zoom, drag to pan, and tap it, drag it
 * away, press `Escape` or use × to close. `zoomSrc` is an optional larger file for
 * the full-screen view; `alt` is required. For several pictures to swipe
 * between, use `LightboxGroup` from `@vitnode/core/components/ui/lightbox`.
 */
function ImageZoom({
  alt,
  className,
  height,
  imageClassName,
  loading,
  src,
  width,
  zoomSrc,
}: {
  alt: string;
  className?: string;
  // Intrinsic size of `src`; reserves the box before the image loads (no CLS).
  height?: number;
  imageClassName?: string;
  loading?: "eager" | "lazy";
  src: string;
  width?: number;
  zoomSrc?: string;
}) {
  return (
    <LightboxImage
      alt={alt}
      className={className}
      height={height}
      imageClassName={imageClassName}
      loading={loading}
      src={src}
      width={width}
      zoomSrc={zoomSrc}
    />
  );
}

export { ImageZoom };
