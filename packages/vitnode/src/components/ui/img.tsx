import type { ImageVariant } from "@vitnode/api/lib/shared/images";

import {
  imagePlaceholderColor,
  imagePlaceholderDataUrl,
  imageSrcSet,
} from "@vitnode/api/lib/shared/images";
import React from "react";

export interface ImgProps extends Omit<
  React.ComponentProps<"img">,
  "alt" | "placeholder" | "src"
> {
  /** Describes the image. Pass `""` only for a decorative one. */
  alt: string;
  /**
   * A ThumbHash (base64) of the image, as an upload with `storage.image`
   * records it. Server-rendered as its average colour, then decoded into a
   * blurred preview until the image arrives.
   */
  placeholder?: null | string;
  /**
   * Above-the-fold image the page is about (a cover, the first photo): loads
   * eagerly with high fetch priority. Everything else loads lazily.
   */
  priority?: boolean;
  /** How wide the image is shown, for picking from `variants`, e.g. `"(min-width: 48rem) 40rem, 100vw"`. */
  sizes?: string;
  src: string;
  /**
   * Smaller copies of `src`, as the API returns them for uploaded images. With
   * `width` set to the original's width, `src` joins them as the largest.
   */
  variants?: readonly ImageVariant[];
}

/** The average colour, then the blur over it, under the caller's own style. */
const placeholderStyle = (
  color: null | string,
  blur: null | string,
  style: React.CSSProperties | undefined,
): React.CSSProperties | undefined => {
  if (!color && !blur) return style;

  return {
    backgroundColor: color ?? undefined,
    ...(blur
      ? {
          backgroundImage: `url(${blur})`,
          backgroundPosition: "center",
          backgroundSize: "cover",
        }
      : {}),
    ...style,
  };
};

/**
 * An `<img>` that loads the right size and never shifts the layout: pass the
 * intrinsic `width` and `height`, the `variants` and `sizes` of an uploaded
 * image, and its `placeholder` for a blurred preview while it loads. Lazy and
 * async-decoded unless `priority`. Universal - renders on the server.
 *
 * @example
 * <Img
 *   alt={image.alt}
 *   height={image.height}
 *   placeholder={image.placeholder}
 *   sizes="(min-width: 48rem) 40rem, 100vw"
 *   src={image.src}
 *   variants={image.variants}
 *   width={image.width}
 * />
 */
export const Img = ({
  alt,
  loading,
  onLoad,
  placeholder,
  priority = false,
  ref,
  sizes,
  src,
  srcSet,
  style,
  variants,
  width,
  ...props
}: ImgProps) => {
  const [state, setState] = React.useState<"blurred" | "loaded" | "pending">(
    "pending",
  );
  const color = React.useMemo(
    () => imagePlaceholderColor(placeholder),
    [placeholder],
  );
  const blur = React.useMemo(
    () => (state === "blurred" ? imagePlaceholderDataUrl(placeholder) : null),
    [placeholder, state],
  );
  const candidates =
    srcSet ??
    (variants && variants.length > 0
      ? imageSrcSet(variants, {
          src,
          width: typeof width === "number" ? width : null,
        })
      : null);

  // The blur is decoded only in the browser (a few KB per image is too much to
  // ship in HTML), and only for an image still on its way when it mounts.
  const setRef = (node: HTMLImageElement | null) => {
    if (node && placeholder && state === "pending") {
      // An image loaded before hydration never fires `onLoad`.
      setState(node.complete && node.naturalWidth > 0 ? "loaded" : "blurred");
    }
    if (typeof ref === "function") return ref(node);
    if (ref) ref.current = node;
  };

  return (
    <img
      {...props}
      alt={alt}
      decoding="async"
      fetchPriority={priority ? "high" : undefined}
      loading={loading ?? (priority ? "eager" : "lazy")}
      onLoad={event => {
        if (placeholder) setState("loaded");
        onLoad?.(event);
      }}
      ref={setRef}
      sizes={candidates ? sizes : undefined}
      src={src}
      srcSet={candidates ?? undefined}
      style={state === "loaded" ? style : placeholderStyle(color, blur, style)}
      width={width}
    />
  );
};
