/** The `view-transition-name` the picture morphs under; see `view-transitions.css`. */
export const LIGHTBOX_VIEW_TRANSITION_NAME = "vitnode-lightbox";

/** One picture of a {@link LightboxGroup}, as the viewer shows it. */
export interface LightboxItem {
  alt: string;
  /** Width over height, when known before the picture loads. */
  aspectRatio: null | number;
  id: string;
  /** The largest the viewer will show it: its own pixel size, when known. */
  natural: null | { height: number; width: number };
  /** A ThumbHash for a blurred preview until the picture arrives. */
  placeholder: null | string;
  /** The largest file. */
  src: string;
  /** Every size of the picture, when the upload made smaller copies. */
  srcSet: null | string;
  /** The picture on the page, which the viewer grows from and returns to. */
  thumb: () => HTMLImageElement | null;
}
