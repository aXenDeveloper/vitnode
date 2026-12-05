/**
 * Hides or shows a picture's button on the page, straight on the DOM: only
 * while the picture is drawn elsewhere - mid-morph, or dragged away in the
 * viewer with the backdrop fading - so the page never shows it twice. The
 * rest of the time every picture stays on the page behind the viewer.
 */
export const setLightboxThumbHidden = (
  thumb: HTMLImageElement | null | undefined,
  hidden: boolean,
): void => {
  const button = thumb?.closest<HTMLElement>('[data-slot="lightbox-image"]');
  if (button) button.style.visibility = hidden ? "hidden" : "";
};
